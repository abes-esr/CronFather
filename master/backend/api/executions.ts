// Libs
import {db} from "@/database/database";
import {getJob, getJobBySupervisionSlug} from "@/api/jobs";

// Params
const JOB_STATUSES = ["success", "error", "pending", "blocked", "cancelled", "planned"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const EXECUTIONS_LIST_LIMIT = 200;
export const EXECUTIONS_ERRORS_LIMIT = 100;


// Data
export async function getExecutions(): Promise<ExecutionListItem[]> {
    return await listExecutions(EXECUTIONS_LIST_LIMIT);
}

export async function getErrorExecutions(): Promise<ExecutionListItem[]> {
    return await listExecutions(EXECUTIONS_ERRORS_LIMIT, "error");
}

export async function getExecutionsByJobId(jobId: number): Promise<Execution[]> {
    return await db`
        SELECT * FROM executions
        WHERE job_id = ${jobId}
        ORDER BY start_timestamp DESC, id DESC;
    `;
}

export async function getExecutionsByApplicationId(applicationId: number): Promise<ExecutionWithJob[]> {
    return await db`
        SELECT
            executions.*,
            jobs.tag_name,
            jobs.display_name
        FROM executions
        INNER JOIN jobs ON jobs.id = executions.job_id
        WHERE jobs.application_id = ${applicationId}
        ORDER BY executions.start_timestamp DESC, executions.id DESC
        LIMIT ${EXECUTIONS_LIST_LIMIT};
    `;
}

export async function getExecution(id: number): Promise<Execution | null> {
    const [execution] = await db<Execution[]>`SELECT * FROM executions WHERE id = ${id};`;
    return execution ?? null;
}

export async function createExecution(input: ExecutionInput): Promise<Execution> {
    let jobId = input.job_id;
    if (jobId != null) {
        await assertJobOwnedByAgent(jobId, input.agent_id);
    } else if (input.tag_slug) {
        const job = await getJobBySupervisionSlug(input.agent_id, input.tag_slug);
        if (!job) {
            throw new Error("Job not found");
        }
        jobId = job.id;
    } else {
        throw new Error("Job not found");
    }

    const [execution] = await db<Execution[]>`
        INSERT INTO executions (job_id, start_timestamp, status, pid, last_time_alive, supervision)
        VALUES (
            ${jobId}, ${input.start_timestamp}, ${input.status},
            ${input.pid}, ${input.last_time_alive}, ${input.supervision}
        )
        ON CONFLICT (job_id, start_timestamp)
        DO UPDATE SET
            status = EXCLUDED.status,
            pid = COALESCE(EXCLUDED.pid, executions.pid),
            last_time_alive = COALESCE(EXCLUDED.last_time_alive, executions.last_time_alive),
            supervision = COALESCE(EXCLUDED.supervision, executions.supervision)
        RETURNING *;
    `;
    if (!execution) {
        throw new Error("Execution not created");
    }
    return execution;
}

export async function updateExecution(id: number, input: ExecutionUpdate): Promise<Execution | null> {
    const [execution] = await db<Execution[]>`
        UPDATE executions
        SET
            status = COALESCE(${input.status}, status),
            pid = COALESCE(${input.pid}, pid),
            last_time_alive = COALESCE(${input.last_time_alive}, last_time_alive),
            supervision = COALESCE(${input.supervision}, supervision)
        WHERE id = ${id}
        RETURNING *;
    `;
    return execution ?? null;
}

export async function deleteExecution(id: number): Promise<Execution | null> {
    const [execution] = await db<Execution[]>`
        DELETE FROM executions
        WHERE id = ${id}
        RETURNING *;
    `;
    return execution ?? null;
}

export async function assertJobOwnedByAgent(jobId: number, agentId: number) {
    const job = await getJob(jobId);
    if (!job) {
        throw new Error("Job not found");
    }
    if (job.agent_id !== agentId) {
        throw new Error("Forbidden");
    }
}

export function parseExecutionCreatePayload(body: unknown): Omit<ExecutionInput, "agent_id"> | string {
    if (!body || typeof body !== "object") {
        return "Invalid body";
    }
    const payload = body as Record<string, unknown>;
    const tag_slug = typeof payload.tag_slug === "string" ? payload.tag_slug.trim() : "";
    const hasJobId = payload.job_id !== undefined && payload.job_id !== null && payload.job_id !== "";
    const job_id = hasJobId ? Number(payload.job_id) : null;
    const start_timestamp = readTimestamp(payload.start_timestamp);
    const status = readStatus(payload.status, "pending");
    const pid = readOptionalPid(payload.pid);
    const last_time_alive = payload.last_time_alive === undefined || payload.last_time_alive === null
        ? null
        : readTimestamp(payload.last_time_alive);
    const supervision = readOptionalSupervision(payload.supervision);

    if (!tag_slug && (!Number.isInteger(job_id) || (job_id ?? 0) < 1)) {
        return "Invalid job_id";
    }
    if (hasJobId && (!Number.isInteger(job_id) || (job_id ?? 0) < 1)) {
        return "Invalid job_id";
    }
    if (!start_timestamp) {
        return "Invalid start_timestamp";
    }
    if (!status) {
        return "Invalid status";
    }
    if (pid === "invalid") {
        return "Invalid pid";
    }
    if (payload.last_time_alive !== undefined && payload.last_time_alive !== null && !last_time_alive) {
        return "Invalid last_time_alive";
    }
    if (supervision === "invalid") {
        return "Invalid supervision";
    }

    return {
        job_id,
        tag_slug: tag_slug || null,
        start_timestamp,
        status,
        pid,
        last_time_alive,
        supervision,
    };
}

export function parseExecutionUpdatePayload(body: unknown): ExecutionUpdate | string {
    if (!body || typeof body !== "object") {
        return "Invalid body";
    }
    const payload = body as Record<string, unknown>;
    const status = payload.status === undefined ? null : readStatus(payload.status);
    const pid = payload.pid === undefined ? null : readOptionalPid(payload.pid);
    const last_time_alive = payload.last_time_alive === undefined
        ? null
        : payload.last_time_alive === null
            ? null
            : readTimestamp(payload.last_time_alive);
    const supervision = payload.supervision === undefined
        ? null
        : readOptionalSupervision(payload.supervision);

    if (payload.status !== undefined && !status) {
        return "Invalid status";
    }
    if (pid === "invalid") {
        return "Invalid pid";
    }
    if (payload.last_time_alive !== undefined && payload.last_time_alive !== null && !last_time_alive) {
        return "Invalid last_time_alive";
    }
    if (supervision === "invalid") {
        return "Invalid supervision";
    }
    if (
        status === null
        && pid === null
        && last_time_alive === null
        && payload.last_time_alive === undefined
        && payload.supervision === undefined
    ) {
        return "No fields to update";
    }

    return {
        status,
        pid,
        last_time_alive,
        supervision: payload.supervision === undefined ? null : supervision,
    };
}


// Utils
async function listExecutions(limit: number, status?: JobStatus): Promise<ExecutionListItem[]> {
    const statusFilter = status ? db`AND executions.status = ${status}` : db``;
    return await db`
        SELECT
            executions.id,
            executions.job_id,
            executions.start_timestamp,
            executions.status,
            executions.pid,
            executions.last_time_alive,
            executions.supervision,
            jobs.tag_name,
            jobs.display_name,
            jobs.application_id,
            applications.name AS application_name,
            applications.color AS application_color,
            jobs.agent_id,
            agents.name AS agent_name
        FROM executions
        LEFT JOIN jobs ON jobs.id = executions.job_id
        LEFT JOIN applications ON applications.id = jobs.application_id
        LEFT JOIN agents ON agents.id = jobs.agent_id
        WHERE TRUE ${statusFilter}
        ORDER BY executions.start_timestamp DESC, executions.id DESC
        LIMIT ${limit};
    `;
}

function readTimestamp(value: unknown): Date | null {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value;
    }
    if (typeof value === "string" || typeof value === "number") {
        const date = new Date(value);
        if (!Number.isNaN(date.getTime())) {
            return date;
        }
    }
    return null;
}

function readStatus(value: unknown, fallback?: JobStatus): JobStatus | null {
    if (value === undefined || value === null || value === "") {
        return fallback ?? null;
    }
    if (typeof value !== "string") {
        return null;
    }
    return (JOB_STATUSES as readonly string[]).includes(value) ? value as JobStatus : null;
}

function readOptionalSupervision(value: unknown): string | null | "invalid" {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value !== "string") {
        return "invalid";
    }
    return value;
}

function readOptionalPid(value: unknown): number | null | "invalid" {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    const pid = Number(value);
    if (!Number.isInteger(pid) || pid < 1) {
        return "invalid";
    }
    return pid;
}


// Types
export interface Execution {
    id: number | string;
    job_id: number;
    start_timestamp: Date;
    status: JobStatus;
    pid: number | null;
    last_time_alive: Date | null;
    supervision: string | null;
};

export interface ExecutionWithJob extends Execution {
    tag_name: string;
    display_name: string;
};

export interface ExecutionListItem extends Execution {
    tag_name: string | null;
    display_name: string | null;
    application_id: number | null;
    application_name: string | null;
    application_color: string | null;
    agent_id: number | null;
    agent_name: string | null;
};

export type ExecutionInput = {
    job_id: number | null;
    tag_slug: string | null;
    start_timestamp: Date;
    status: JobStatus;
    pid: number | null;
    last_time_alive: Date | null;
    supervision: string | null;
    agent_id: number;
};

export type ExecutionUpdate = {
    status: JobStatus | null;
    pid: number | null;
    last_time_alive: Date | null;
    supervision: string | null;
};
