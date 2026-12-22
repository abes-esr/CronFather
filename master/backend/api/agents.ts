// Libs
import {removeCachedAgent, setCachedAgent} from "@/cache";
import {db} from "@/database/database";


// Data
export async function getAgents(): Promise<AgentListItem[]> {
    const rows = await db<AgentListItem[]>`
        SELECT
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.last_response,
            COUNT(jobs.id)::int AS job_count
        FROM agents
        LEFT JOIN jobs ON jobs.agent_id = agents.id
        GROUP BY
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.last_response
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
            agents.last_response,
            COUNT(jobs.id)::int AS job_count
        FROM agents
        LEFT JOIN jobs ON jobs.agent_id = agents.id
        WHERE agents.id = ${id}
        GROUP BY
            agents.id,
            agents.name,
            agents.host,
            agents.last_update,
            agents.last_response;
    `;
    if (!row) {
        return null;
    }
    return {...row, job_count: Number(row.job_count)};
}

export async function createAgent(name: string, host: string): Promise<Agent> {
    try {
        const [agent] = await db<Agent[]>`
            INSERT INTO agents (name, host)
            VALUES (${name}, ${host})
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

export async function registerAgent(name: string, host: string): Promise<{agent: Agent; created: boolean}> {
    const [existing] = await db<Agent[]>`
        SELECT * FROM agents WHERE host = ${host};
    `;
    if (existing) {
        const [agent] = await db<Agent[]>`
            UPDATE agents
            SET name = ${name}, last_update = NOW()
            WHERE host = ${host}
            RETURNING *;
        `;
        if (!agent) {
            throw new Error("Agent not created");
        }
        setCachedAgent(agent);
        return {agent, created: false};
    }

    const [agent] = await db<Agent[]>`
        INSERT INTO agents (name, host, last_update)
        VALUES (${name}, ${host}, NOW())
        RETURNING *;
    `;
    if (!agent) {
        throw new Error("Agent not created");
    }
    setCachedAgent(agent);
    return {agent, created: true};
}

export async function updateAgent(id: number, name: string, host: string): Promise<Agent | null> {
    try {
        const [agent] = await db<Agent[]>`
            UPDATE agents
            SET name = ${name}, host = ${host}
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
    removeCachedAgent(existing.host);
    
    return existing;
}

export async function recordAgentResponse(host: string): Promise<Agent | null> {
    const [agent] = await db<Agent[]>`
        UPDATE agents
        SET last_response = NOW()
        WHERE host = ${host}
        RETURNING *;
    `;
    if (agent) {
        setCachedAgent(agent);
    }
    return agent ?? null;
}


// Types
export interface Agent {
    id: number;
    name: string;
    host: string;
    last_update: Date | null;
    last_response: Date | null;
};

export interface AgentListItem extends Agent {
    job_count: number;
};
