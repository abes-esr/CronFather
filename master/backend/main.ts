// Libs
import {getAgentFromRequest, initCache} from "./cache";
import {migrate} from "./database/versionManager";
import packageFile from "./package.json";

// API
import {createApplication, deleteApplication, getApplication, getApplicationDetails, getApplications, updateApplication} from "./api/applications";
import {deleteJob, getJob, getJobDetails, getJobs, getJobsByAgentId, getJobsByApplicationId, parseJobPayload, parseJobRegisterPayload, parseJobSettingsPayload, registerJob, resolveJobFilePath, updateJob, updateJobSettings, upsertJob} from "./api/jobs";
import {createAgent, deleteAgent, getAgentDetails, getAgents, registerAgent, updateAgent} from "./api/agents";
import {addCorsToRoutes, CORS_HEADERS, withCors} from "./api/cors";
import {fetchAgentJobs, isSocketIoPath, pingAgentHost, requestAgentFile, startRealtime, stopRealtime} from "./realtime";
import {servePublicFile} from "./static";
import {
    assertJobOwnedByAgent,
    createExecution,
    deleteExecution,
    getExecution,
    getErrorExecutions,
    getExecutions,
    getExecutionsByApplicationId,
    getExecutionsByJobId,
    parseExecutionCreatePayload,
    parseExecutionUpdatePayload,
    updateExecution,
} from "./api/executions";

// Apply migrations
await migrate();


// Handlers
async function handleJobUpdate(req: Request & {params: {id: string}}) {
    const agent = getAgentFromRequest(req);
    if (!agent) {
        return new Response("Unauthorized", {status: 401});
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return new Response("Invalid id", {status: 400});
    }

    const existing = await getJob(id);
    if (!existing) {
        return new Response("Job not found", {status: 404});
    }
    if (existing.agent_id !== agent.id) {
        return new Response("Forbidden", {status: 403});
    }

    const parsed = parseJobPayload(await req.json());
    if (typeof parsed === "string") {
        return new Response(parsed, {status: 400});
    }

    try {
        const job = await updateJob(id, {...parsed, agent_id: agent.id});
        if (!job) {
            return new Response("Job not found", {status: 404});
        }
        return Response.json(job, {status: 200});
    } catch (error) {
        if (error instanceof Error && error.message === "Application not found") {
            return new Response("Application not found", {status: 400});
        }
        if (error instanceof Error && error.message === "Tag already exists") {
            return new Response("Tag already exists", {status: 409});
        }
        throw error;
    }
}

async function handleJobSettingsUpdate(req: Request & {params: {id: string}}) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return new Response("Invalid id", {status: 400});
    }

    const parsed = parseJobSettingsPayload(await req.json());
    if (typeof parsed === "string") {
        return new Response(parsed, {status: 400});
    }

    try {
        const job = await updateJobSettings(id, parsed);
        if (!job) {
            return new Response("Job not found", {status: 404});
        }
        return Response.json(job, {status: 200});
    } catch (error) {
        if (error instanceof Error && error.message === "Application not found") {
            return new Response("Application not found", {status: 400});
        }
        throw error;
    }
}

async function handleExecutionUpdate(req: Request & {params: {id: string}}) {
    const agent = getAgentFromRequest(req);
    if (!agent) {
        return new Response("Unauthorized", {status: 401});
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) {
        return new Response("Invalid id", {status: 400});
    }

    const existing = await getExecution(id);
    if (!existing) {
        return new Response("Execution not found", {status: 404});
    }

    try {
        await assertJobOwnedByAgent(Number(existing.job_id), agent.id);
    } catch (error) {
        if (error instanceof Error && error.message === "Forbidden") {
            return new Response("Forbidden", {status: 403});
        }
        if (error instanceof Error && error.message === "Job not found") {
            return new Response("Forbidden", {status: 403});
        }
        throw error;
    }

    const parsed = parseExecutionUpdatePayload(await req.json());
    if (typeof parsed === "string") {
        return new Response(parsed, {status: 400});
    }

    const execution = await updateExecution(id, parsed);
    if (!execution) {
        return new Response("Execution not found", {status: 404});
    }
    return Response.json(execution, {status: 200});
}


// WebServer
let server: ReturnType<typeof Bun.serve> | null = null;
export async function startServer() {
    if (!server) {
        await initCache();
        const engine = startRealtime();
        const engineHandler = engine.handler();

        server = Bun.serve({
            port: Bun.env.APP_PORT ?? 3000,
            idleTimeout: engineHandler.idleTimeout,
            maxRequestBodySize: engineHandler.maxRequestBodySize,
            websocket: engineHandler.websocket,
            routes: addCorsToRoutes({
                // General
                "/status": new Response("Ok"),
                "/version" : new Response(packageFile.version),

                // Applications
                "/api/v1/applications": {
                    GET: async () => {
                        const apps = await getApplications();
                        return Response.json(apps, {status: 200});
                    },
                    POST: async req => {
                        const body = await req.json() as {name?: unknown; color?: unknown};
                        const name = typeof body.name === "string" ? body.name.trim() : "";
                        if (!name) {
                            return new Response("Invalid name", {status: 400});
                        }
                        const color = typeof body.color === "string" ? body.color : null;
                        const app = await createApplication(name, color);
                        return Response.json(app, {status: 201});
                    }
                },
                "/api/v1/applications/:id/jobs": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const application = await getApplicationDetails(id);
                        if (!application) {
                            return new Response("Application not found", {status: 404});
                        }
                        const jobs = await getJobsByApplicationId(id);
                        return Response.json(jobs, {status: 200});
                    }
                },
                "/api/v1/applications/:id": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const application = await getApplicationDetails(id);
                        if (!application) {
                            return new Response("Application not found", {status: 404});
                        }
                        return Response.json(application, {status: 200});
                    },
                    PATCH: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const body = await req.json() as {name?: unknown; color?: unknown};
                        const name = typeof body.name === "string" ? body.name.trim() : "";
                        if (!name) {
                            return new Response("Invalid name", {status: 400});
                        }
                        const color = typeof body.color === "string" ? body.color : null;
                        const app = await updateApplication(id, name, color);
                        if (!app) {
                            return new Response("Application not found", {status: 404});
                        }
                        return Response.json(app, {status: 200});
                    },
                    DELETE: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        try {
                            const app = await deleteApplication(id);
                            if (!app) {
                                return new Response("Application not found", {status: 404});
                            }
                            return Response.json(app, {status: 200});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Application has jobs") {
                                return new Response("Application has jobs", {status: 409});
                            }
                            throw error;
                        }
                    }
                },
                "/api/v1/applications/:id/executions": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const application = await getApplication(id);
                        if (!application) {
                            return new Response("Application not found", {status: 404});
                        }
                        const executions = await getExecutionsByApplicationId(id);
                        return Response.json(executions, {status: 200});
                    }
                },

                // Agents
                "/api/v1/agents": {
                    GET: async () => {
                        const agents = await getAgents();
                        return Response.json(agents, {status: 200});
                    },
                    POST: async req => {
                        const body = await req.json() as {name?: unknown; host?: unknown};
                        const name = typeof body.name === "string" ? body.name.trim() : "";
                        const host = typeof body.host === "string" ? body.host.trim() : "";
                        if (!name) {
                            return new Response("Invalid name", {status: 400});
                        }
                        if (!host) {
                            return new Response("Invalid host", {status: 400});
                        }
                        try {
                            const agent = await createAgent(name, host);
                            return Response.json(agent, {status: 201});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Host already exists") {
                                return new Response("Host already exists", {status: 409});
                            }
                            throw error;
                        }
                    }
                },
                "/api/v1/agents/register": {
                    POST: async req => {
                        const body = await req.json() as {name?: unknown; host?: unknown};
                        const name = typeof body.name === "string" ? body.name.trim() : "";
                        const host = typeof body.host === "string" ? body.host.trim() : "";
                        if (!name) {
                            return new Response("Invalid name", {status: 400});
                        }
                        if (!host) {
                            return new Response("Invalid host", {status: 400});
                        }
                        const {agent, created} = await registerAgent(name, host);
                        return Response.json(agent, {status: created ? 201 : 200});
                    }
                },
                "/api/v1/agents/:id/ping": {
                    POST: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const agent = await getAgentDetails(id);
                        if (!agent) {
                            return new Response("Agent not found", {status: 404});
                        }
                        const result = await pingAgentHost(agent.host);
                        return Response.json(result, {status: 200});
                    }
                },
                "/api/v1/agents/:id/fetch-jobs": {
                    POST: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const agent = await getAgentDetails(id);
                        if (!agent) {
                            return new Response("Agent not found", {status: 404});
                        }
                        const result = await fetchAgentJobs(agent.host);
                        return Response.json(result, {status: 200});
                    }
                },
                "/api/v1/agents/:id/jobs": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const agent = await getAgentDetails(id);
                        if (!agent) {
                            return new Response("Agent not found", {status: 404});
                        }
                        const jobs = await getJobsByAgentId(id);
                        return Response.json(jobs, {status: 200});
                    }
                },
                "/api/v1/agents/:id": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const agent = await getAgentDetails(id);
                        if (!agent) {
                            return new Response("Agent not found", {status: 404});
                        }
                        return Response.json(agent, {status: 200});
                    },
                    PATCH: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const body = await req.json() as {name?: unknown; host?: unknown};
                        const name = typeof body.name === "string" ? body.name.trim() : "";
                        const host = typeof body.host === "string" ? body.host.trim() : "";
                        if (!name) {
                            return new Response("Invalid name", {status: 400});
                        }
                        if (!host) {
                            return new Response("Invalid host", {status: 400});
                        }
                        try {
                            const agent = await updateAgent(id, name, host);
                            if (!agent) {
                                return new Response("Agent not found", {status: 404});
                            }
                            return Response.json(agent, {status: 200});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Host already exists") {
                                return new Response("Host already exists", {status: 409});
                            }
                            throw error;
                        }
                    },
                    DELETE: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        try {
                            const agent = await deleteAgent(id);
                            if (!agent) {
                                return new Response("Agent not found", {status: 404});
                            }
                            return Response.json(agent, {status: 200});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Agent has jobs") {
                                return new Response("Agent has jobs", {status: 409});
                            }
                            throw error;
                        }
                    }
                },

                // Jobs
                "/api/v1/jobs": {
                    GET: async () => {
                        const jobs = await getJobs();
                        return Response.json(jobs, {status: 200});
                    },
                    POST: async req => {
                        const agent = getAgentFromRequest(req);
                        if (!agent) {
                            return new Response("Unauthorized", {status: 401});
                        }
                        const parsed = parseJobPayload(await req.json());
                        if (typeof parsed === "string") {
                            return new Response(parsed, {status: 400});
                        }
                        try {
                            const {job, created} = await upsertJob({...parsed, agent_id: agent.id});
                            return Response.json(job, {status: created ? 201 : 200});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Application not found") {
                                return new Response("Application not found", {status: 400});
                            }
                            if (error instanceof Error && error.message === "Forbidden") {
                                return new Response("Forbidden", {status: 403});
                            }
                            throw error;
                        }
                    }
                },
                "/api/v1/jobs/register": {
                    POST: async req => {
                        const agent = getAgentFromRequest(req);
                        if (!agent) {
                            return new Response("Unauthorized", {status: 401});
                        }
                        const parsed = parseJobRegisterPayload(await req.json());
                        if (typeof parsed === "string") {
                            return new Response(parsed, {status: 400});
                        }
                        try {
                            const {job, created} = await registerJob({...parsed, agent_id: agent.id});
                            return Response.json(job, {status: created ? 201 : 200});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Forbidden") {
                                return new Response("Forbidden", {status: 403});
                            }
                            throw error;
                        }
                    }
                },
                "/api/v1/jobs/:id": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const job = await getJobDetails(id);
                        if (!job) {
                            return new Response("Job not found", {status: 404});
                        }
                        return Response.json(job, {status: 200});
                    },
                    PUT: async req => {
                        return handleJobUpdate(req);
                    },
                    PATCH: async req => {
                        return handleJobUpdate(req);
                    },
                    DELETE: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const job = await deleteJob(id);
                        if (!job) {
                            return new Response("Job not found", {status: 404});
                        }
                        return Response.json(job, {status: 200});
                    }
                },
                "/api/v1/jobs/:id/file": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const job = await getJob(id);
                        if (!job) {
                            return new Response("Job not found", {status: 404});
                        }
                        const url = new URL(req.url);
                        const kind = url.searchParams.get("kind");
                        const requestedPath = url.searchParams.get("path");
                        if (!kind && !requestedPath) {
                            return new Response("Invalid file", {status: 400});
                        }
                        const path = resolveJobFilePath(job, kind, requestedPath);
                        if (!path) {
                            return new Response(
                                requestedPath ? "File not allowed" : "File not set",
                                {status: 400},
                            );
                        }
                        const agent = await getAgentDetails(job.agent_id);
                        if (!agent) {
                            return Response.json(
                                {ok: false, path, error: "Agent introuvable"},
                                {status: 200},
                            );
                        }
                        const result = await requestAgentFile(agent.host, path, {
                            container: job.container_name,
                        });
                        return Response.json(result, {status: 200});
                    }
                },
                "/api/v1/jobs/:id/settings": {
                    PATCH: async req => {
                        return handleJobSettingsUpdate(req);
                    }
                },
                "/api/v1/jobs/:id/executions": {
                    GET: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const job = await getJob(id);
                        if (!job) {
                            return new Response("Job not found", {status: 404});
                        }
                        const executions = await getExecutionsByJobId(id);
                        return Response.json(executions, {status: 200});
                    }
                },

                // Executions
                "/api/v1/executions/errors": {
                    GET: async () => {
                        const executions = await getErrorExecutions();
                        return Response.json(executions, {status: 200});
                    }
                },
                "/api/v1/executions": {
                    GET: async () => {
                        const executions = await getExecutions();
                        return Response.json(executions, {status: 200});
                    },
                    POST: async req => {
                        const agent = getAgentFromRequest(req);
                        if (!agent) {
                            return new Response("Unauthorized", {status: 401});
                        }
                        const parsed = parseExecutionCreatePayload(await req.json());
                        if (typeof parsed === "string") {
                            return new Response(parsed, {status: 400});
                        }
                        try {
                            const execution = await createExecution({...parsed, agent_id: agent.id});
                            return Response.json(execution, {status: 201});
                        } catch (error) {
                            if (error instanceof Error && error.message === "Job not found") {
                                return new Response("Job not found", {status: 400});
                            }
                            if (error instanceof Error && error.message === "Forbidden") {
                                return new Response("Forbidden", {status: 403});
                            }
                            throw error;
                        }
                    }
                },
                "/api/v1/executions/:id": {
                    PUT: async req => {
                        return handleExecutionUpdate(req);
                    },
                    PATCH: async req => {
                        return handleExecutionUpdate(req);
                    },
                    DELETE: async req => {
                        const id = Number(req.params.id);
                        if (!Number.isInteger(id) || id < 1) {
                            return new Response("Invalid id", {status: 400});
                        }
                        const execution = await deleteExecution(id);
                        if (!execution) {
                            return new Response("Execution not found", {status: 404});
                        }
                        return Response.json(execution, {status: 200});
                    }
                }
            }),
            fetch: async (req, bunServer) => {
                const pathname = new URL(req.url).pathname;
                if (isSocketIoPath(pathname)) {
                    return engine.handleRequest(req, bunServer);
                }
                if (req.method === "OPTIONS") {
                    return new Response(null, {status: 204, headers: CORS_HEADERS});
                }
                if (
                    (req.method === "GET" || req.method === "HEAD")
                    && !pathname.startsWith("/api/")
                ) {
                    const served = await servePublicFile(req);
                    if (served) {
                        return served;
                    }
                }
                return withCors(new Response("No route found", {status: 404}));
            },
            error: e => {
                return withCors(new Response("Error while processing request : " + e.message, {status: 500}));
            }
        });

        console.info("CronFather - Master - Backend ready on port " + server.port);
    }

    return server;
}


export function getHttpServer() {
    return server;
}
export function stopServer() {
    if (server) {
        stopRealtime();
        server.stop(true);
        server = null;
        console.info("Server stopped");
    }
}


// Start server
if (Bun.env.NODE_ENV !== "test") {
    await startServer();
}
