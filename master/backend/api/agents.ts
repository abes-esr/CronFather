// Libs
import {randomBytes} from "node:crypto";
import {removeCachedAgent, setCachedAgent} from "@/cache";
import {db} from "@/database/database";

// Conf
const HASH_TOKEN_BYTES = 32;
export const HASH_TOKEN_LENGTH = HASH_TOKEN_BYTES * 2;

// Hash
export function generateHashToken(): string {
    return randomBytes(HASH_TOKEN_BYTES).toString("hex");
}


// Data
export async function getAgents(): Promise<AgentListItem[]> {
    const rows = await db<AgentListItem[]>`
        SELECT
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.hash_token,
            agents.scope,
            COUNT(jobs.id)::int AS job_count
        FROM agents
        LEFT JOIN jobs ON jobs.agent_id = agents.id
        GROUP BY
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.hash_token,
            agents.scope
        ORDER BY agents.name ASC;
    `;
    return rows.map(row => ({...row, job_count: Number(row.job_count)}));
}

export async function getAgentDetails(id: number): Promise<AgentListItem | null> {
    const [row] = await db<AgentListItem[]>`
        SELECT
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.hash_token,
            agents.scope,
            COUNT(jobs.id)::int AS job_count
        FROM agents
        LEFT JOIN jobs ON jobs.agent_id = agents.id
        WHERE agents.id = ${id}
        GROUP BY
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.hash_token,
            agents.scope;
    `;
    if (!row) {
        return null;
    }
    return {...row, job_count: Number(row.job_count)};
}

export async function createAgent(name: string, host: string, scope: string): Promise<Agent> {
    const hashToken = generateHashToken();
    try {
        const [agent] = await db<Agent[]>`
            INSERT INTO agents (name, host, hash_token, scope)
            VALUES (${name}, ${host}, ${hashToken}, ${scope})
            RETURNING *;
        `;
        if (!agent) {
            throw new Error("Agent not created");
        }

        setCachedAgent(agent);

        return agent;
    } catch (error) {
        if (error instanceof Error && error.message.includes("unique_host")) {
            throw new Error("Host already exists");
        }
        throw error;
    }
}

export async function updateAgent(id: number, name: string, host: string, scope: string): Promise<Agent | null> {
    try {
        const [agent] = await db<Agent[]>`
            UPDATE agents
            SET name = ${name}, host = ${host}, scope = ${scope}
            WHERE id = ${id}
            RETURNING *;
        `;

        if (agent) {
            setCachedAgent(agent);
        }

        return agent ?? null;
    } catch (error) {
        if (error instanceof Error && error.message.includes("unique_host")) {
            throw new Error("Host already exists");
        }
        throw error;
    }
}

export async function deleteAgent(id: number): Promise<Agent | null> {
    const [existing] = await db<Agent[]>`
        SELECT * FROM agents WHERE id = ${id};
    `;
    if (!existing) {
        return null;
    }

    const [job] = await db`SELECT id FROM jobs WHERE agent_id = ${id} LIMIT 1`;
    if (job) {
        throw new Error("Agent has jobs");
    }

    await db`DELETE FROM agents WHERE id = ${id};`;
    removeCachedAgent(existing.hash_token);
    
    return existing;
}


// Types
export interface Agent {
    id: number;
    name: string;
    host: string;
    last_update: Date | null;
    hash_token: string;
    scope: string;
};

export interface AgentListItem extends Agent {
    job_count: number;
};
