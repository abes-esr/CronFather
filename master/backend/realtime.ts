import {Server as Engine} from "@socket.io/bun-engine";
import {Server, type Socket} from "socket.io";
import {recordAgentResponse} from "@/api/agents";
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

export function pingConnectedAgents() {
    io?.emit("ping");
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
