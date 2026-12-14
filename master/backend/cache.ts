// Libs
import {db} from "@/database/database";
import type {Agent} from "@/api/agents";


// CACHE OBJECTS
export const AGENTS: Record<string, Agent> = {};


// Init
export async function initCache() {
    for (const token of Object.keys(AGENTS)) {
        delete AGENTS[token];
    }

    const agents = await db<Agent[]>`SELECT * FROM agents`;
    for (const agent of agents) {
        AGENTS[agent.hash_token] = agent;
    }
}


// Agents functions
export function setCachedAgent(agent: Agent) {
    AGENTS[agent.hash_token] = agent;
}

export function removeCachedAgent(hashToken: string) {
    delete AGENTS[hashToken];
}

export function getAgentFromRequest(req: Request): Agent | undefined {
    const authorization = req.headers.get("authorization") ?? "";
    const token = authorization.toLowerCase().startsWith("bearer ")
        ? authorization.slice(7).trim()
        : (req.headers.get("x-hash-token") ?? "").trim();
    if (!token) {
        return undefined;
    }
    return AGENTS[token];
}
