import {acquireTestServer, assertTestServerHealthy, releaseTestServer, TEST_API_URL} from "../scripts/testServer";
import {setupTestDatabase, teardownTestDatabase} from "../scripts/testDatabase";
import {afterAll, beforeAll, describe, expect, test} from "bun:test";
import {io as ioc} from "socket.io-client";
import {initCache} from "@/cache";
import {agentRoom, emitToAgent, getIo, pingConnectedAgents, requestAgentFile, SOCKET_IO_PATH} from "@/realtime";
import {recordAgentResponse} from "@/api/agents";


const API_URL = TEST_API_URL;

async function waitFor(check: () => Promise<boolean>, timeoutMs = 4000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (await check()) {
            return;
        }
        await Bun.sleep(50);
    }
    throw new Error("Timed out waiting for condition");
}

function connectAgent(
    host: string,
    options?: {
        onReadFile?: (payload: {path: string; container?: string}) => {ok: boolean; content?: string; error?: string};
    },
) {
    return new Promise<ReturnType<typeof ioc>>((resolve, reject) => {
        const socket = ioc(API_URL, {
            path: SOCKET_IO_PATH,
            auth: {host},
            transports: ["websocket"],
            timeout: 5000,
            reconnection: false,
            autoConnect: false,
        });
        socket.on("ping", (...args: unknown[]) => {
            socket.emit("pong", {host});
            const ack = args.find(arg => typeof arg === "function") as ((value: unknown) => void) | undefined;
            ack?.({host});
        });
        socket.on("fetch_jobs", (...args: unknown[]) => {
            const ack = args.find(arg => typeof arg === "function") as ((value: unknown) => void) | undefined;
            ack?.({ok: true});
        });
        if (options?.onReadFile) {
            socket.on("read_file", (payload: {path: string; container?: string}, ack?: (result: unknown) => void) => {
                const result = options.onReadFile!(payload);
                ack?.({
                    ok: result.ok,
                    path: payload.path,
                    content: result.content,
                    error: result.error,
                });
            });
        }
        socket.once("connect", () => {
            socket.emit("subscribe", host);
            resolve(socket);
        });
        socket.once("connect_error", error => {
            socket.close();
            reject(error);
        });
        socket.connect();
    });
}

async function agentLastResponse(id: number) {
    const res = await fetch(`${API_URL}/api/v1/agents/${id}`);
    expect(res.status).toBe(200);
    const agent = await res.json() as {last_response: string | null};
    return agent.last_response;
}


describe("+ Socket.IO agent ping", () => {
    beforeAll(async () => {
        await setupTestDatabase();
        await acquireTestServer();
        await initCache();
        await assertTestServerHealthy();
    });

    afterAll(async () => {
        await releaseTestServer();
        await teardownTestDatabase();
    });

    test("Engine.IO handshake is served on the API port", async () => {
        const res = await fetch(`${API_URL}/socket.io/?EIO=4&transport=polling`);
        expect(res.ok).toBe(true);
        const body = await res.text();
        expect(body).toContain("\"sid\"");
        expect(body).toContain("\"upgrades\"");
    });

    test("recordAgentResponse stores last_response", async () => {
        expect(await agentLastResponse(1)).toBeNull();
        const updated = await recordAgentResponse("agent-1.local");
        expect(updated?.host).toBe("agent-1.local");
        expect(updated?.last_response).toBeInstanceOf(Date);
        expect(await agentLastResponse(1)).toEqual(expect.any(String));
    });

    test("Rejects a websocket from an unknown host", async () => {
        await expect(connectAgent("unknown.local")).rejects.toThrow();
    });

    test("Ping asks connected agents and stores last_response", async () => {
        const created = await fetch(`${API_URL}/api/v1/agents`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({name: "Ping Agent", host: "ping-agent.local"}),
        });
        expect(created.status).toBe(201);
        const agent = await created.json() as {id: number};
        expect(await agentLastResponse(agent.id)).toBeNull();

        const socket = await connectAgent("ping-agent.local");
        pingConnectedAgents();

        await waitFor(async () => (await agentLastResponse(agent.id)) !== null);
        socket.close();
    });

    test("Subscribes each agent to a room named after its host", async () => {
        const socket = await connectAgent("agent-1.local");
        await waitFor(async () => {
            const members = await getIo()?.in(agentRoom("agent-1.local")).fetchSockets();
            return (members?.length ?? 0) >= 1;
        });
        socket.close();
    });

    test("emitToAgent only reaches that host room", async () => {
        const created = await fetch(`${API_URL}/api/v1/agents`, {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({name: "Target Agent", host: "target-agent.local"}),
        });
        expect(created.status).toBe(201);
        const target = await created.json() as {id: number};

        const other = await connectAgent("agent-1.local");
        const socket = await connectAgent("target-agent.local");
        await waitFor(async () => (await agentLastResponse(target.id)) !== null);
        await waitFor(async () => (await agentLastResponse(1)) !== null);

        const targetBefore = await agentLastResponse(target.id);
        const otherBefore = await agentLastResponse(1);
        await Bun.sleep(50);
        emitToAgent("target-agent.local", "ping");

        await waitFor(async () => (await agentLastResponse(target.id)) !== targetBefore);
        expect(await agentLastResponse(1)).toBe(otherBefore);

        other.close();
        socket.close();
    });

    test("Does not emit read_file for a disallowed path", async () => {
        let readPath: string | undefined;
        const socket = await connectAgent("agent-1.local", {
            onReadFile: payload => {
                readPath = payload.path;
                return {ok: true, content: "should-not-read"};
            },
        });

        const result = await requestAgentFile("agent-1.local", "../secret.log");
        expect(result).toEqual({ok: false, path: "../secret.log", error: "Chemin invalide"});
        expect(readPath).toBeUndefined();
        socket.close();
    });

    test("Reads a job file from the targeted agent", async () => {
        const socket = await connectAgent("agent-1.local", {
            onReadFile: payload => {
                if (payload.path === "/tmp/gamma.log") {
                    return {ok: true, content: "alive"};
                }
                return {ok: false, error: "Fichier introuvable"};
            },
        });

        const res = await fetch(`${API_URL}/api/v1/jobs/1/file?kind=logfile`);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            ok: true,
            path: "/tmp/gamma.log",
            content: "alive",
        });
        socket.close();
    });

    test("Reads a docker job file with the container name", async () => {
        const created = await fetch(`${API_URL}/api/v1/jobs/register`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Agent-Host": "agent-1.local",
            },
            body: JSON.stringify({
                tag_name: "cronfather-mock/scripts/job.sh",
                crontab: "* * * * *",
                logfile: "/scripts/job.log",
                container_name: "cronfather-mock",
                display_name: "/scripts/job.sh",
            }),
        });
        expect(created.status).toBe(201);
        const job = await created.json() as {id: number};

        let received: {path?: string; container?: string} = {};
        const socket = await connectAgent("agent-1.local", {
            onReadFile: payload => {
                received = payload;
                return {ok: true, content: "from-container"};
            },
        });

        const res = await fetch(`${API_URL}/api/v1/jobs/${job.id}/file?kind=logfile`);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            ok: true,
            path: "/scripts/job.log",
            content: "from-container",
        });
        expect(received.path).toBe("/scripts/job.log");
        expect(received.container).toBe("cronfather-mock");
        socket.close();
    });

    test("POST /api/v1/agents/:id/ping reaches the agent room", async () => {
        const socket = await connectAgent("agent-1.local");
        const res = await fetch(`${API_URL}/api/v1/agents/1/ping`, {method: "POST"});
        expect(res.status).toBe(200);
        const body = await res.json() as {ok: boolean; last_response?: string | null; error?: string};
        expect(body.ok).toBe(true);
        expect(body.last_response).toEqual(expect.any(String));
        socket.close();
    });

    test("POST /api/v1/agents/:id/fetch-jobs reaches the agent room", async () => {
        const socket = await connectAgent("agent-1.local");
        const res = await fetch(`${API_URL}/api/v1/agents/1/fetch-jobs`, {method: "POST"});
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ok: true});
        socket.close();
    });

    test("Returns the agent error when the file cannot be read", async () => {
        const socket = await connectAgent("agent-1.local", {
            onReadFile: () => ({ok: false, error: "Fichier introuvable"}),
        });

        const res = await fetch(`${API_URL}/api/v1/jobs/1/file?kind=logfile`);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({
            ok: false,
            path: "/tmp/gamma.log",
            error: "Fichier introuvable",
        });
        socket.close();
    });
});
