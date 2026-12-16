// Libs
import {db} from "@/database/database";
import type {Agent} from "@/api/agents";


// CACHE OBJECTS
export const AGENTS: Record<string, Agent> = {};


// Init
export async function initCache() {
    for (const host of Object.keys(AGENTS)) {
        delete AGENTS[host];
    }

    const agents = await db<Agent[]>`SELECT * FROM agents`;
    for (const agent of agents) {
        AGENTS[agent.host] = agent;
    }
}


// Agents functions
export function setCachedAgent(agent: Agent) {
    for (const [host, cached] of Object.entries(AGENTS)) {
        if (cached.id === agent.id && host !== agent.host) {
            delete AGENTS[host];
        }
    }
    AGENTS[agent.host] = agent;
}

export function removeCachedAgent(host: string) {
    delete AGENTS[host];
}

export function getAgentFromRequest(req: Request): Agent | undefined {
    const host = (req.headers.get("x-agent-host") ?? "").trim();
    if (!host) {
        return undefined;
    }
    return AGENTS[host];
}
