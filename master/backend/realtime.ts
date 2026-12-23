import {Server as Engine} from "@socket.io/bun-engine";
import {Server, type Socket} from "socket.io";
import {recordAgentResponse} from "@/api/agents";
import {isAllowedJobFilePath} from "@/api/jobs";
import {AGENTS} from "@/cache";


export const SOCKET_IO_PATH = "/socket.io/";
export const AGENT_PING_CRON = "*/15 * * * *";

let io: Server | null = null;
let engine: Engine | null = null;
let pingJob: {stop: () => unknown} | null = null;


function hostFromSocket(socket: Socket): string {
    const auth = socket.handshake.auth as {host?: unknown};
    if (typeof auth.host === "string" && auth.host.trim()) {
        return auth.host.trim();
    }

    const header = socket.handshake.headers["x-agent-host"];
    const fromHeader = Array.isArray(header) ? header[0] : header;
    if (typeof fromHeader === "string" && fromHeader.trim()) {
        return fromHeader.trim();
    }

    const query = socket.handshake.query.host;
    const fromQuery = Array.isArray(query) ? query[0] : query;
    return typeof fromQuery === "string" ? fromQuery.trim() : "";
}

export function isSocketIoPath(pathname: string) {
    return pathname === "/socket.io" || pathname === "/socket.io/" || pathname.startsWith("/socket.io/");
}

export function getIo() {
    return io;
}

export function agentRoom(host: string) {
    return host;
}

export function emitToAgent(host: string, event: string, ...args: unknown[]) {
    io?.to(agentRoom(host)).emit(event, ...args);
}

export const AGENT_FILE_TAIL_LINES = 200;
export const AGENT_FILE_TIMEOUT_MS = 10_000;

export type AgentFileResult =
    | {ok: true; path: string; content: string}
    | {ok: false; path: string; error: string};

function parseFileResult(path: string, raw: unknown): AgentFileResult {
    if (!raw || typeof raw !== "object") {
        return {ok: false, path, error: "Réponse invalide"};
    }
    const value = raw as {ok?: unknown; content?: unknown; error?: unknown; path?: unknown};
    const resultPath = typeof value.path === "string" && value.path ? value.path : path;
    if (value.ok === true && typeof value.content === "string") {
        return {ok: true, path: resultPath, content: value.content};
    }
    const error = typeof value.error === "string" && value.error.trim()
        ? value.error
        : "Lecture impossible";
    return {ok: false, path: resultPath, error};
}

export async function requestAgentFile(
    host: string,
    path: string,
    extra?: {lines?: number; container?: string | null},
): Promise<AgentFileResult> {
    const lines = extra?.lines ?? AGENT_FILE_TAIL_LINES;
    const container = extra?.container?.trim() || undefined;
    if (!isAllowedJobFilePath(path)) {
        return {ok: false, path, error: "Chemin invalide"};
    }
    if (!io) {
        return {ok: false, path, error: "Agent hors ligne"};
    }

    const sockets = await io.in(agentRoom(host)).fetchSockets();
    if (sockets.length === 0) {
        return {ok: false, path, error: "Agent hors ligne"};
    }

    const payload = container
        ? {path, lines, container}
        : {path, lines};

    return await new Promise(resolve => {
        io!.timeout(AGENT_FILE_TIMEOUT_MS).to(agentRoom(host)).emit(
            "read_file",
            payload,
            (error: Error | null, responses?: unknown[]) => {
                if (error || !responses?.length) {
                    resolve({
                        ok: false,
                        path,
                        error: error ? "L'agent ne répond pas" : "Agent hors ligne",
                    });
                    return;
                }
                resolve(parseFileResult(path, responses[0]));
            },
        );
    });
}

export const AGENT_PING_TIMEOUT_MS = 5_000;

export type AgentPingResult =
    | {ok: true; last_response: Date | null}
    | {ok: false; error: string};

export const AGENT_FETCH_JOBS_TIMEOUT_MS = 30_000;

export type AgentFetchJobsResult =
    | {ok: true}
    | {ok: false; error: string};

function parseFetchJobsResult(raw: unknown): AgentFetchJobsResult {
    if (!raw || typeof raw !== "object") {
        return {ok: false, error: "Réponse invalide"};
    }
    const value = raw as {ok?: unknown; error?: unknown};
    if (value.ok === true) {
        return {ok: true};
    }
    const error = typeof value.error === "string" && value.error.trim()
        ? value.error
        : "Fetch impossible";
    return {ok: false, error};
}

export async function fetchAgentJobs(host: string): Promise<AgentFetchJobsResult> {
    if (!io) {
        return {ok: false, error: "Agent hors ligne"};
    }

    const sockets = await io.in(agentRoom(host)).fetchSockets();
    if (sockets.length === 0) {
        return {ok: false, error: "Agent hors ligne"};
    }

    const result = await new Promise<AgentFetchJobsResult>(resolve => {
        io!.timeout(AGENT_FETCH_JOBS_TIMEOUT_MS).to(agentRoom(host)).emit(
            "fetch_jobs",
            (error: Error | null, responses?: unknown[]) => {
                if (error || !responses?.length) {
                    resolve({
                        ok: false,
                        error: error ? "L'agent ne répond pas" : "Agent hors ligne",
                    });
                    return;
                }
                resolve(parseFetchJobsResult(responses[0]));
            },
        );
    });
    if (result.ok) {
        await recordAgentResponse(host);
    }
    return result;
}

export async function pingAgentHost(host: string): Promise<AgentPingResult> {
    if (!io) {
        return {ok: false, error: "Agent hors ligne"};
    }

    const sockets = await io.in(agentRoom(host)).fetchSockets();
    if (sockets.length === 0) {
        return {ok: false, error: "Agent hors ligne"};
    }

    const acked = await new Promise<boolean>(resolve => {
        io!.timeout(AGENT_PING_TIMEOUT_MS).to(agentRoom(host)).emit(
            "ping",
            (error: Error | null, responses?: unknown[]) => {
                resolve(!error && Boolean(responses?.length));
            },
        );
    });
    if (!acked) {
        return {ok: false, error: "L'agent ne répond pas"};
    }

    const agent = await recordAgentResponse(host);
    return {ok: true, last_response: agent?.last_response ?? null};
}

export function pingConnectedAgents() {
    io?.emit("ping");
}

function joinAgentRoom(socket: Socket, host: string) {
    void socket.join(agentRoom(host));
}

export function startRealtime() {
    stopRealtime();

    io = new Server({
        path: SOCKET_IO_PATH,
        cors: {origin: "*"},
        serveClient: false,
    });
    engine = new Engine({
        path: SOCKET_IO_PATH,
        cors: {origin: "*"},
    });
    io.bind(engine);

    io.use((socket, next) => {
        const host = hostFromSocket(socket);
        const agent = AGENTS[host];
        if (!agent) {
            next(new Error("Unauthorized"));
            return;
        }
        socket.data.host = host;
        socket.data.agentId = agent.id;
        next();
    });

    io.on("connection", socket => {
        const host = String(socket.data.host ?? "");
        joinAgentRoom(socket, host);

        socket.on("subscribe", (requested?: unknown) => {
            const room = typeof requested === "string" ? requested.trim() : host;
            if (room !== host) {
                return;
            }
            joinAgentRoom(socket, host);
        });
        socket.on("pong", () => {
            void recordAgentResponse(host);
        });
        socket.emit("ping");
    });

    if (Bun.env.NODE_ENV !== "test") {
        pingJob = Bun.cron(AGENT_PING_CRON, () => {
            pingConnectedAgents();
        });
    }

    return engine;
}

export function stopRealtime() {
    pingJob?.stop();
    pingJob = null;
    io?.disconnectSockets(true);
    io = null;
    engine?.close();
    engine = null;
}
