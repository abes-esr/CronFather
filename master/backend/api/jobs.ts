// Libs
import {nextCronDate} from "@/crontab";
import {db} from "@/database/database";


// Data
export async function getJobs(filter?: {agentId?: number; applicationId?: number}): Promise<JobListItem[]> {
    const agentFilter = filter?.agentId == null ? db`` : db`AND jobs.agent_id = ${filter.agentId}`;
    const applicationFilter = filter?.applicationId == null ? db`` : db`AND jobs.application_id = ${filter.applicationId}`;
    const rows = await db<Omit<JobListItem, "next_execution">[]>`
        SELECT
            jobs.id,
            jobs.tag_name,
            jobs.display_name,
            jobs.description,
            jobs.crontab,
            jobs.logfile,
            jobs.errorfile,
            jobs.container_name,
            jobs.application_id,
            jobs.agent_id,
            applications.name AS application_name,
            applications.color AS application_color,
            (
                SELECT MAX(executions.start_timestamp)
                FROM executions
                WHERE executions.job_id = jobs.id
            ) AS last_execution
        FROM jobs
        LEFT JOIN applications ON applications.id = jobs.application_id
        WHERE TRUE ${agentFilter} ${applicationFilter}
        ORDER BY jobs.tag_name ASC;
    `;
    return rows.map(job => ({
        ...job,
        next_execution: nextExecutionDate(job.crontab),
    }));
}

export function getJobsByAgentId(agentId: number): Promise<JobListItem[]> {
    return getJobs({agentId});
}

export function getJobsByApplicationId(applicationId: number): Promise<JobListItem[]> {
    return getJobs({applicationId});
}

function nextExecutionDate(crontab: string): Date | null {
    try {
        return nextCronDate(crontab);
    } catch {
        return null;
    }
}

export async function getJob(id: number): Promise<Job | null> {
    const [job] = await db<Job[]>`SELECT * FROM jobs WHERE id = ${id};`;
    return job ?? null;
}

export async function getJobDetails(id: number): Promise<JobDetails | null> {
    const [row] = await db<Omit<JobDetails, "next_execution">[]>`
        SELECT
            jobs.id,
            jobs.tag_name,
            jobs.display_name,
            jobs.description,
            jobs.crontab,
            jobs.logfile,
            jobs.errorfile,
            jobs.container_name,
            jobs.application_id,
            jobs.agent_id,
            applications.name AS application_name,
            applications.color AS application_color,
            agents.name AS agent_name,
            (
                SELECT MAX(executions.start_timestamp)
                FROM executions
                WHERE executions.job_id = jobs.id
            ) AS last_execution
        FROM jobs
        LEFT JOIN applications ON applications.id = jobs.application_id
        LEFT JOIN agents ON agents.id = jobs.agent_id
        WHERE jobs.id = ${id};
    `;
    if (!row) {
        return null;
    }
    return {
        ...row,
        next_execution: nextExecutionDate(row.crontab),
    };
}

export async function getJobByTagName(tagName: string): Promise<Job | null> {
    const [job] = await db<Job[]>`SELECT * FROM jobs WHERE tag_name = ${tagName};`;
    return job ?? null;
}

export function jobTagSlug(tagName: string): string {
    const trimmed = tagName.replace(/^\/+/, "");
    const withoutSh = trimmed.toLowerCase().endsWith(".sh")
        ? trimmed.slice(0, -3)
        : trimmed;
    return withoutSh.replaceAll("/", "_");
}

export async function getJobBySupervisionSlug(agentId: number, slug: string): Promise<Job | null> {
    const jobs = await db<Job[]>`
        SELECT * FROM jobs WHERE agent_id = ${agentId};
    `;
    return jobs.find(job => jobTagSlug(job.tag_name) === slug) ?? null;
}

export async function upsertJob(input: JobInput): Promise<{job: Job; created: boolean}> {
    const existing = await getJobByTagName(input.tag_name);
    if (existing) {
        if (existing.agent_id !== input.agent_id) {
            throw new Error("Forbidden");
        }
        const job = await updateJob(existing.id, input);
        if (!job) {
            throw new Error("Job not created");
        }
        return {job, created: false};
    }

    const job = await createJob(input);
    return {job, created: true};
}

export async function registerJob(input: JobRegisterInput): Promise<{job: Job; created: boolean}> {
    const existing = await getJobByTagName(input.tag_name);
    if (existing) {
        if (existing.agent_id !== input.agent_id) {
            throw new Error("Forbidden");
        }
        const job = await updateJobFromAgent(existing.id, input);
        if (!job) {
            throw new Error("Job not created");
        }
        return {job, created: false};
    }

    const job = await createJob({
        tag_name: input.tag_name,
        display_name: input.display_name || input.tag_name,
        description: input.description,
        crontab: input.crontab,
        logfile: input.logfile,
        errorfile: input.errorfile,
        container_name: input.container_name,
        application_id: null,
        agent_id: input.agent_id,
    });
    return {job, created: true};
}

export async function createJob(input: JobInput): Promise<Job> {
    await assertApplication(input.application_id);

    try {
        const [job] = await db<Job[]>`
            INSERT INTO jobs (
                tag_name, display_name, description, crontab,
                logfile, errorfile, container_name, application_id, agent_id
            )
            VALUES (
                ${input.tag_name}, ${input.display_name}, ${input.description}, ${input.crontab},
                ${input.logfile}, ${input.errorfile}, ${input.container_name},
                ${input.application_id}, ${input.agent_id}
            )
            RETURNING *;
        `;
        if (!job) {
            throw new Error("Job not created");
        }
        return job;
    } catch (error) {
        if (error instanceof Error && error.message.includes("unique_tag")) {
            throw new Error("Tag already exists");
        }
        throw error;
    }
}

export async function updateJob(id: number, input: JobInput): Promise<Job | null> {
    try {
        const [job] = await db<Job[]>`
            UPDATE jobs
            SET
                tag_name = ${input.tag_name},
                display_name = ${input.display_name},
                description = ${input.description},
                crontab = ${input.crontab},
                logfile = ${input.logfile},
                errorfile = ${input.errorfile},
                container_name = ${input.container_name}
            WHERE id = ${id}
            RETURNING *;
        `;
        return job ?? null;
    } catch (error) {
        if (error instanceof Error && error.message.includes("unique_tag")) {
            throw new Error("Tag already exists");
        }
        throw error;
    }
}

export async function updateJobFromAgent(id: number, input: JobRegisterInput): Promise<Job | null> {
    const [job] = await db<Job[]>`
        UPDATE jobs
        SET
            crontab = ${input.crontab},
            logfile = ${input.logfile},
            errorfile = ${input.errorfile},
            container_name = ${input.container_name}
        WHERE id = ${id}
        RETURNING *;
    `;
    return job ?? null;
}

export async function updateJobSettings(id: number, input: JobSettingsInput): Promise<Job | null> {
    await assertApplication(input.application_id);

    const [job] = await db<Job[]>`
        UPDATE jobs
        SET
            display_name = ${input.display_name},
            description = ${input.description},
            application_id = ${input.application_id}
        WHERE id = ${id}
        RETURNING *;
    `;
    return job ?? null;
}

export async function deleteJob(id: number): Promise<Job | null> {
    const [job] = await db<Job[]>`
        DELETE FROM jobs
        WHERE id = ${id}
        RETURNING *;
    `;
    return job ?? null;
}

export function parseJobPayload(body: unknown): Omit<JobInput, "agent_id"> | string {
    if (!body || typeof body !== "object") {
        return "Invalid body";
    }
    const payload = body as Record<string, unknown>;
    const tag_name = readRequiredString(payload.tag_name);
    const display_name = readRequiredString(payload.display_name);
    const crontab = readRequiredString(payload.crontab);
    const application_id = readOptionalApplicationId(payload.application_id);
    if (application_id === "invalid") {
        return "Invalid application_id";
    }

    if (!tag_name) {
        return "Invalid tag_name";
    }
    if (!display_name) {
        return "Invalid display_name";
    }
    if (!crontab) {
        return "Invalid crontab";
    }

    return {
        tag_name,
        display_name,
        description: readOptionalString(payload.description),
        crontab,
        logfile: readOptionalString(payload.logfile),
        errorfile: readOptionalString(payload.errorfile),
        container_name: readOptionalString(payload.container_name),
        application_id,
    };
}

export function parseJobRegisterPayload(body: unknown): Omit<JobRegisterInput, "agent_id"> | string {
    if (!body || typeof body !== "object") {
        return "Invalid body";
    }
    const payload = body as Record<string, unknown>;
    const tag_name = readRequiredString(payload.tag_name);
    const crontab = readRequiredString(payload.crontab);
    if (!tag_name) {
        return "Invalid tag_name";
    }
    if (!crontab) {
        return "Invalid crontab";
    }

    const displayName = readRequiredString(payload.display_name);
    return {
        tag_name,
        crontab,
        logfile: readOptionalString(payload.logfile),
        errorfile: readOptionalString(payload.errorfile),
        container_name: readOptionalString(payload.container_name),
        description: readOptionalString(payload.description),
        ...(displayName ? {display_name: displayName} : {}),
    };
}

export function parseJobSettingsPayload(body: unknown): JobSettingsInput | string {
    if (!body || typeof body !== "object") {
        return "Invalid body";
    }
    const payload = body as Record<string, unknown>;
    const display_name = readRequiredString(payload.display_name);
    const application_id = readOptionalApplicationId(payload.application_id);
    if (application_id === "invalid") {
        return "Invalid application_id";
    }
    if (!display_name) {
        return "Invalid display_name";
    }

    return {
        display_name,
        description: readOptionalString(payload.description),
        application_id,
    };
}


// Utils
function readRequiredString(value: unknown): string {
    if (typeof value !== "string") {
        return "";
    }
    return value.trim();
}

function readOptionalString(value: unknown): string | null {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value !== "string") {
        return null;
    }
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}

function readOptionalApplicationId(value: unknown): number | null | "invalid" {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    const applicationId = Number(value);
    if (!Number.isInteger(applicationId) || applicationId < 1) {
        return "invalid";
    }
    return applicationId;
}

async function assertApplication(applicationId: number | null) {
    if (applicationId === null) {
        return;
    }
    const [application] = await db`SELECT id FROM applications WHERE id = ${applicationId};`;
    if (!application) {
        throw new Error("Application not found");
    }
}


// Types
export interface Job {
    id: number;
    tag_name: string;
    display_name: string;
    description: string | null;
    crontab: string;
    logfile: string | null;
    errorfile: string | null;
    container_name: string | null;
    application_id: number | null;
    agent_id: number;
};

export interface JobListItem extends Job {
    application_name: string | null;
    application_color: string | null;
    last_execution: Date | null;
    next_execution: Date | null;
};

export interface JobDetails extends JobListItem {
    agent_name: string | null;
};

export function isAllowedJobFilePath(path: string): boolean {
    const value = path.trim();
    if (!value || value.includes("\0")) {
        return false;
    }
    if (value.startsWith("./") || value.startsWith("../")) {
        return false;
    }
    if (value.split(/[\\/]/).some(part => part === "." || part === "..")) {
        return false;
    }
    const lower = value.toLowerCase();
    return lower.endsWith(".log") || lower.endsWith(".sup") || lower.endsWith(".error");
}

export function resolveJobFilePath(
    job: Job,
    kind?: string | null,
    path?: string | null,
): string | null {
    const logfile = job.logfile?.trim() || null;
    const errorfile = job.errorfile?.trim() || null;
    const allowed = [logfile, errorfile].filter((value): value is string => Boolean(value));

    const requested = path?.trim() ?? "";
    if (requested) {
        return allowed.includes(requested) && isAllowedJobFilePath(requested) ? requested : null;
    }

    let resolved: string | null = null;
    switch (kind?.trim()) {
        case "logfile":
            resolved = logfile;
            break;
        case "errorfile":
            resolved = errorfile;
            break;
        default:
            return null;
    }
    return resolved && isAllowedJobFilePath(resolved) ? resolved : null;
}

export type JobSettingsInput = {
    display_name: string;
    description: string | null;
    application_id: number | null;
};

export type JobInput = {
    tag_name: string;
    display_name: string;
    description: string | null;
    crontab: string;
    logfile: string | null;
    errorfile: string | null;
    container_name: string | null;
    application_id: number | null;
    agent_id: number;
};

export type JobRegisterInput = {
    tag_name: string;
    crontab: string;
    logfile: string | null;
    errorfile: string | null;
    container_name: string | null;
    description: string | null;
    display_name?: string;
    agent_id: number;
};
