import {acquireTestServer, assertTestServerHealthy, releaseTestServer, TEST_API_URL} from "../scripts/testServer";
import {setupTestDatabase, teardownTestDatabase} from "../scripts/testDatabase";
import {afterAll, beforeAll, describe, expect, test} from "bun:test";
import {io as ioc} from "socket.io-client";
import {initCache} from "@/cache";
import {pingConnectedAgents, SOCKET_IO_PATH} from "@/realtime";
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

function connectAgent(host: string) {
    return new Promise<ReturnType<typeof ioc>>((resolve, reject) => {
        const socket = ioc(API_URL, {
            path: SOCKET_IO_PATH,
            auth: {host},
            transports: ["websocket"],
            timeout: 5000,
            reconnection: false,
            autoConnect: false,
        });
        socket.on("ping", () => {
            socket.emit("pong", {host});
        });
        socket.once("connect", () => resolve(socket));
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
});
