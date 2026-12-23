// Libs
import {acquireTestServer, assertTestServerHealthy, releaseTestServer, TEST_API_URL} from "../scripts/testServer";
import {setupTestDatabase, teardownTestDatabase} from "../scripts/testDatabase";
import {afterAll, beforeAll, describe, expect, test} from "bun:test";
import {AGENTS, initCache} from "@/cache";
import {isAllowedJobFilePath, jobTagSlug, resolveJobFilePath} from "@/api/jobs";

// CONF
const API_URL = TEST_API_URL;


// API tests
describe("+ API routes tests", () => {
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


    describe("/api/v1/applications", () => {
        describe("GET /api/v1/applications", () => {
            test("Returns seeded applications ordered by name", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications`);
                expect(res.status).toBe(200);

                const apps = await res.json();
                expect(apps).toEqual([
                    {id: 1, name: "Alpha", color: "#ff0000"},
                    {id: 2, name: "Beta", color: "#00ff00"},
                    {id: 3, name: "Gamma", color: null},
                ]);
            });
        });

        describe("GET /api/v1/applications/:id", () => {
            test("Returns the seeded application with job_count", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/3`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 3,
                    name: "Gamma",
                    color: null,
                    job_count: 1,
                });
            });

            test("Returns an application with no jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/1`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 1,
                    name: "Alpha",
                    color: "#ff0000",
                    job_count: 0,
                });
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/abc`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/999999`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });
        });

        describe("GET /api/v1/applications/:id/jobs", () => {
            test("Returns jobs of the application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/3/jobs`);
                expect(res.status).toBe(200);
                const jobs = await res.json() as {tag_name: string; application_id: number}[];
                expect(jobs).toHaveLength(1);
                expect(jobs[0]).toMatchObject({
                    id: 1,
                    tag_name: "gamma-job",
                    display_name: "Gamma job",
                    application_id: 3,
                    application_name: "Gamma",
                });
            });

            test("Returns an empty list when the application has no jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/1/jobs`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual([]);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/abc/jobs`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/999999/jobs`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });
        });

        describe("POST /api/v1/applications", () => {
            test("Creates an application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "  Delta  ", color: "#0000ff"}),
                });
                expect(res.status).toBe(201);

                const app = await res.json();
                expect(app).toEqual({
                    id: expect.any(Number),
                    name: "Delta",
                    color: "#0000ff",
                });

                const list = await fetch(`${API_URL}/api/v1/applications`);
                const apps = await list.json() as {name: string}[];
                expect(apps.map(item => item.name)).toContain("Delta");
            });

            test("Creates an application without color", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Epsilon"}),
                });
                expect(res.status).toBe(201);

                const app = await res.json() as {name: string; color: string | null};
                expect(app.name).toBe("Epsilon");
                expect(app.color).toBeNull();
            });

            test("Rejects an empty name", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "   "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid name");
            });
        });

        describe("GET /api/v1/applications/:id/executions", () => {
            test("Returns latest executions with job names", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/3/executions`);
                expect(res.status).toBe(200);

                const executions = await res.json() as {
                    id: number | string;
                    job_id: number;
                    start_timestamp: string;
                    status: string;
                    pid: number | null;
                    last_time_alive: string | null;
                    tag_name: string;
                    display_name: string;
                }[];
                expect(executions).toHaveLength(1);
                expect(Number(executions[0]!.id)).toBe(1);
                expect(executions[0]).toEqual({
                    id: executions[0]!.id,
                    job_id: 1,
                    start_timestamp: expect.any(String),
                    status: "pending",
                    pid: 1234,
                    last_time_alive: null,
                    supervision: null,
                    tag_name: "gamma-job",
                    display_name: "Gamma job",
                });
                expect(new Date(executions[0]!.start_timestamp).toISOString()).toBe("2026-01-01T10:00:00.000Z");
            });

            test("Returns an empty list when the application has no executions", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/1/executions`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual([]);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/abc/executions`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/999999/executions`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });
        });

        describe("PATCH /api/v1/applications/:id", () => {
            test("Updates an application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/1`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Alpha Updated", color: "#111111"}),
                });
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 1,
                    name: "Alpha Updated",
                    color: "#111111",
                });
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/abc`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/999999`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope"}),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });

            test("Rejects an empty name", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/1`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: ""}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid name");
            });
        });

        describe("DELETE /api/v1/applications/:id", () => {
            test("Refuses to delete an application that has jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/3`, {method: "DELETE"});
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Application has jobs");
            });

            test("Deletes an application without jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/2`, {method: "DELETE"});
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 2,
                    name: "Beta",
                    color: "#00ff00",
                });

                const list = await fetch(`${API_URL}/api/v1/applications`);
                const apps = await list.json() as {id: number}[];
                expect(apps.map(item => item.id)).not.toContain(2);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/abc`, {method: "DELETE"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/api/v1/applications/999999`, {method: "DELETE"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });
        });
    });


    describe("/api/v1/agents", () => {
        describe("GET /api/v1/agents", () => {
            test("Returns seeded agents ordered by name", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents`);
                expect(res.status).toBe(200);

                const agents = await res.json();
                expect(agents).toEqual([
                    {id: 1, name: "Agent 1", host: "agent-1.local", last_update: null, last_response: null, job_count: 1},
                    {id: 2, name: "Agent 2", host: "agent-2.local", last_update: null, last_response: null, job_count: 0},
                ]);
                expect(AGENTS["agent-1.local"]?.id).toBe(1);
                expect(AGENTS["agent-2.local"]?.id).toBe(2);
            });
        });

        describe("GET /api/v1/agents/:id", () => {
            test("Returns the seeded agent with job_count", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/1`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 1,
                    name: "Agent 1",
                    host: "agent-1.local",
                    last_update: null,
                    last_response: null,
                    job_count: 1,
                });
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/abc`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/999999`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });
        });

        describe("POST /api/v1/agents/:id/ping", () => {
            test("Returns offline when the agent is not connected", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/1/ping`, {method: "POST"});
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    ok: false,
                    error: "Agent hors ligne",
                });
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/abc/ping`, {method: "POST"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/999999/ping`, {method: "POST"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });
        });

        describe("POST /api/v1/agents/:id/fetch-jobs", () => {
            test("Returns offline when the agent is not connected", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/1/fetch-jobs`, {method: "POST"});
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    ok: false,
                    error: "Agent hors ligne",
                });
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/abc/fetch-jobs`, {method: "POST"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/999999/fetch-jobs`, {method: "POST"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });
        });

        describe("GET /api/v1/agents/:id/jobs", () => {
            test("Returns jobs owned by the agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/1/jobs`);
                expect(res.status).toBe(200);
                const jobs = await res.json() as {tag_name: string; agent_id: number}[];
                expect(jobs).toHaveLength(1);
                expect(jobs[0]).toMatchObject({
                    id: 1,
                    tag_name: "gamma-job",
                    display_name: "Gamma job",
                    agent_id: 1,
                    application_name: "Gamma",
                });
            });

            test("Returns an empty list when the agent has no jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/2/jobs`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual([]);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/abc/jobs`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/999999/jobs`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });
        });

        describe("POST /api/v1/agents/register", () => {
            test("Creates an agent and sets last_update", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/register`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "  Registered  ", host: "  agent-register.local  "}),
                });
                expect(res.status).toBe(201);

                const agent = await res.json() as {
                    id: number;
                    name: string;
                    host: string;
                    last_update: string | null;
                    last_response: string | null;
                };
                expect(agent).toEqual({
                    id: expect.any(Number),
                    name: "Registered",
                    host: "agent-register.local",
                    last_update: expect.any(String),
                    last_response: null,
                });
                expect(AGENTS["agent-register.local"]?.name).toBe("Registered");
            });

            test("Updates an existing agent by host", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/register`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Registered again", host: "agent-register.local"}),
                });
                expect(res.status).toBe(200);

                const agent = await res.json() as {name: string; last_update: string | null};
                expect(agent.name).toBe("Registered again");
                expect(agent.last_update).toEqual(expect.any(String));
                expect(AGENTS["agent-register.local"]?.name).toBe("Registered again");
            });

            test("Rejects an empty host", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/register`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope", host: "  "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid host");
            });
        });

        describe("POST /api/v1/agents", () => {
            test("Creates an agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "  Agent 3  ", host: "  agent-3.local  "}),
                });
                expect(res.status).toBe(201);

                const agent = await res.json() as {
                    id: number;
                    name: string;
                    host: string;
                    last_update: string | null;
                    last_response: string | null;
                };
                expect(agent).toEqual({
                    id: expect.any(Number),
                    name: "Agent 3",
                    host: "agent-3.local",
                    last_update: null,
                    last_response: null,
                });

                const list = await fetch(`${API_URL}/api/v1/agents`);
                const agents = await list.json() as {name: string}[];
                expect(agents.map(item => item.name)).toContain("Agent 3");
                expect(AGENTS["agent-3.local"]?.name).toBe("Agent 3");
            });

            test("Rejects an empty name", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "   ", host: "agent-empty.local"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid name");
            });

            test("Rejects an empty host", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Agent Empty Host", host: "  "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid host");
            });

            test("Rejects a duplicate host", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Clone", host: "agent-1.local"}),
                });
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Host already exists");
            });
        });

        describe("PATCH /api/v1/agents/:id", () => {
            test("Updates an agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/2`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Agent 2 Updated", host: "agent-2-updated.local"}),
                });
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 2,
                    name: "Agent 2 Updated",
                    host: "agent-2-updated.local",
                    last_update: null,
                    last_response: null,
                });
                expect(AGENTS["agent-2.local"]).toBeUndefined();
                expect(AGENTS["agent-2-updated.local"]?.name).toBe("Agent 2 Updated");
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/abc`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope", host: "nope.local"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/999999`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope", host: "nope.local"}),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });

            test("Rejects a duplicate host", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/2`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Agent 2", host: "agent-1.local"}),
                });
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Host already exists");
            });
        });

        describe("DELETE /api/v1/agents/:id", () => {
            test("Refuses to delete an agent that has jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/1`, {method: "DELETE"});
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Agent has jobs");
                expect(AGENTS["agent-1.local"]?.id).toBe(1);
            });

            test("Deletes an agent without jobs", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/2`, {method: "DELETE"});
                expect(res.status).toBe(200);

                const agent = await res.json() as {id: number; name: string};
                expect(agent.id).toBe(2);
                expect(agent.name).toBe("Agent 2 Updated");

                const list = await fetch(`${API_URL}/api/v1/agents`);
                const agents = await list.json() as {id: number}[];
                expect(agents.map(item => item.id)).not.toContain(2);
                expect(AGENTS["agent-2-updated.local"]).toBeUndefined();
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/abc`, {method: "DELETE"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/agents/999999`, {method: "DELETE"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });
        });
    });


    describe("/api/v1/jobs", () => {
        const ownerHeaders = {
            "Content-Type": "application/json",
            "X-Agent-Host": "agent-1.local",
        };
        const jobBody = {
            tag_name: "alpha-job",
            display_name: "Alpha job",
            description: "Seeded application job",
            crontab: "0 * * * *",
            logfile: "/tmp/alpha.log",
            errorfile: "/tmp/alpha.err",
        };

        describe("GET /api/v1/jobs", () => {
            test("Returns seeded jobs ordered by tag_name", async () => {
                const before = Date.now();
                const res = await fetch(`${API_URL}/api/v1/jobs`);
                expect(res.status).toBe(200);

                const jobs = await res.json() as {
                    last_execution: string | null;
                    next_execution: string | null;
                    [key: string]: unknown;
                }[];
                expect(jobs).toHaveLength(1);
                expect(jobs[0]).toMatchObject({
                    id: 1,
                    tag_name: "gamma-job",
                    display_name: "Gamma job",
                    description: null,
                    crontab: "* * * * *",
                    logfile: "/tmp/gamma.log",
                    errorfile: null,
                    application_id: 3,
                    application_name: "Gamma",
                    application_color: null,
                    agent_id: 1,
                });
                expect(new Date(jobs[0]!.last_execution as string).toISOString()).toBe("2026-01-01T10:00:00.000Z");
                const next = new Date(jobs[0]!.next_execution as string);
                expect(next.getTime()).toBeGreaterThan(before);
                expect(next.getTime()).toBeLessThanOrEqual(before + 60_000);
            });
        });

        describe("GET /api/v1/jobs/:id", () => {
            test("Returns the seeded job with application, agent and next execution", async () => {
                const before = Date.now();
                const res = await fetch(`${API_URL}/api/v1/jobs/1`);
                expect(res.status).toBe(200);

                const job = await res.json() as {
                    last_execution: string | null;
                    next_execution: string | null;
                    [key: string]: unknown;
                };
                expect(job).toMatchObject({
                    id: 1,
                    tag_name: "gamma-job",
                    display_name: "Gamma job",
                    description: null,
                    crontab: "* * * * *",
                    logfile: "/tmp/gamma.log",
                    errorfile: null,
                    application_id: 3,
                    application_name: "Gamma",
                    application_color: null,
                    agent_id: 1,
                    agent_name: "Agent 1",
                });
                expect(new Date(job.last_execution as string).toISOString()).toBe("2026-01-01T10:00:00.000Z");
                const next = new Date(job.next_execution as string);
                expect(next.getTime()).toBeGreaterThan(before);
                expect(next.getTime()).toBeLessThanOrEqual(before + 60_000);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/abc`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/999999`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Job not found");
            });
        });

        describe("GET /api/v1/jobs/:id/file", () => {
            test("Returns offline when the agent is not connected", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/file?kind=logfile`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    ok: false,
                    path: "/tmp/gamma.log",
                    error: "Agent hors ligne",
                });
            });

            test("Accepts a path that belongs to the job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/file?path=${encodeURIComponent("/tmp/gamma.log")}`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    ok: false,
                    path: "/tmp/gamma.log",
                    error: "Agent hors ligne",
                });
            });

            test("Rejects a path that does not belong to the job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/file?path=/etc/passwd`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("File not allowed");
            });

            test("Rejects a relative traversal path", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/file?path=${encodeURIComponent("../tmp/gamma.sup")}`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("File not allowed");
            });

            test("Allows only .log, .sup and .error job files", () => {
                expect(isAllowedJobFilePath("/tmp/gamma.sup")).toBe(true);
                expect(isAllowedJobFilePath("/var/log/job.log")).toBe(true);
                expect(isAllowedJobFilePath("/tmp/job.error")).toBe(true);
                expect(isAllowedJobFilePath("./job.log")).toBe(false);
                expect(isAllowedJobFilePath("../job.log")).toBe(false);
                expect(isAllowedJobFilePath("../job.error")).toBe(false);
                expect(isAllowedJobFilePath("/tmp/../etc/passwd.log")).toBe(false);
                expect(isAllowedJobFilePath("/etc/passwd")).toBe(false);
                const job = {
                    id: 1,
                    tag_name: "x",
                    display_name: "x",
                    description: null,
                    crontab: "* * * * *",
                    logfile: "../secret.log",
                    errorfile: "/tmp/job.error",
                    container_name: null,
                    application_id: null,
                    agent_id: 1,
                };
                expect(resolveJobFilePath(job, "logfile")).toBeNull();
                expect(resolveJobFilePath(job, "errorfile")).toBe("/tmp/job.error");
                expect(resolveJobFilePath(job, "supervision_file")).toBeNull();
            });

            test("jobTagSlug replaces slashes and strips .sh", () => {
                expect(jobTagSlug("/public/CRON/JOB.sh")).toBe("public_CRON_JOB");
                expect(jobTagSlug("public/CRON/JOB.sh")).toBe("public_CRON_JOB");
                expect(jobTagSlug("cronfather-mock")).toBe("cronfather-mock");
                expect(jobTagSlug("cronfather-mock/scripts/job.sh")).toBe("cronfather-mock_scripts_job");
            });

            test("Rejects a kind that is not set on the job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/file?kind=errorfile`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("File not set");
            });

            test("Rejects a missing kind and path", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/file`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid file");
            });
        });

        describe("GET /api/v1/jobs/:id/executions", () => {
            test("Returns seeded executions for the job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/executions`);
                expect(res.status).toBe(200);

                const executions = await res.json() as {
                    id: number | string;
                    job_id: number;
                    start_timestamp: string;
                    status: string;
                    pid: number | null;
                    last_time_alive: string | null;
                }[];
                expect(executions).toHaveLength(1);
                expect(Number(executions[0]!.id)).toBe(1);
                expect(executions[0]!.job_id).toBe(1);
                expect(executions[0]!.status).toBe("pending");
                expect(executions[0]!.pid).toBe(1234);
                expect(new Date(executions[0]!.start_timestamp).toISOString()).toBe("2026-01-01T10:00:00.000Z");
            });
        });

        describe("POST /api/v1/jobs", () => {
            test("Rejects a missing host", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify(jobBody),
                });
                expect(res.status).toBe(401);
                expect(await res.text()).toBe("Unauthorized");
            });

            test("Rejects an unknown host", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "unknown.local",
                    },
                    body: JSON.stringify(jobBody),
                });
                expect(res.status).toBe(401);
            });

            test("Creates a job for the authenticated agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify(jobBody),
                });
                expect(res.status).toBe(201);
                expect(await res.json()).toEqual({
                    id: expect.any(Number),
                    tag_name: "alpha-job",
                    display_name: "Alpha job",
                    description: "Seeded application job",
                    crontab: "0 * * * *",
                    logfile: "/tmp/alpha.log",
                    errorfile: "/tmp/alpha.err",
                    container_name: null,
                    application_id: null,
                    agent_id: 1,
                });
            });

            test("Updates an existing job with the same tag_name", async () => {
                const created = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify(jobBody),
                });
                const original = await created.json() as {id: number};

                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        ...jobBody,
                        display_name: "Alpha job updated",
                        crontab: "15 * * * *",
                    }),
                });
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: original.id,
                    tag_name: "alpha-job",
                    display_name: "Alpha job updated",
                    description: "Seeded application job",
                    crontab: "15 * * * *",
                    logfile: "/tmp/alpha.log",
                    errorfile: "/tmp/alpha.err",
                    container_name: null,
                    application_id: null,
                    agent_id: 1,
                });
            });

            test("Rejects upserting a tag_name owned by another agent", async () => {
                const created = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Job Upsert Intruder", host: "upsert-intruder.local"}),
                });
                await created.json();
                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "upsert-intruder.local",
                    },
                    body: JSON.stringify({
                        tag_name: "gamma-job",
                        display_name: "Hijacked",
                        crontab: "* * * * *",
                        application_id: 3,
                    }),
                });
                expect(res.status).toBe(403);
                expect(await res.text()).toBe("Forbidden");
            });

            test("Rejects an invalid tag_name", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({...jobBody, tag_name: "  "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid tag_name");
            });

            test("Rejects an unknown application_id", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({...jobBody, tag_name: "other-job", application_id: 999999}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Application not found");
            });
        });

        describe("POST /api/v1/jobs/register", () => {
            const registerBody = {
                tag_name: "crontab-sync-job",
                crontab: "0 2 * * *",
                logfile: "/var/log/sync.log",
                errorfile: "/var/log/sync.err",
                description: "docker run --name crontab-sync-job image",
                display_name: "crontab-sync-job",
            };

            test("Rejects a missing host", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify(registerBody),
                });
                expect(res.status).toBe(401);
                expect(await res.text()).toBe("Unauthorized");
            });

            test("Rejects an unknown host", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "unknown.local",
                    },
                    body: JSON.stringify(registerBody),
                });
                expect(res.status).toBe(401);
            });

            test("Creates a job from crontab fields", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify(registerBody),
                });
                expect(res.status).toBe(201);
                expect(await res.json()).toEqual({
                    id: expect.any(Number),
                    tag_name: "crontab-sync-job",
                    display_name: "crontab-sync-job",
                    description: "docker run --name crontab-sync-job image",
                    crontab: "0 2 * * *",
                    logfile: "/var/log/sync.log",
                    errorfile: "/var/log/sync.err",
                    container_name: null,
                    application_id: null,
                    agent_id: 1,
                });
            });

            test("Updates crontab fields without overwriting UI settings", async () => {
                const created = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "crontab-keep-ui",
                        crontab: "0 3 * * *",
                        description: "docker run --name crontab-keep-ui image",
                    }),
                });
                const original = await created.json() as {id: number};
                expect(created.status).toBe(201);

                const settings = await fetch(`${API_URL}/api/v1/jobs/${original.id}/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        display_name: "Nice name",
                        description: "UI description",
                        application_id: 1,
                    }),
                });
                expect(settings.status).toBe(200);

                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "crontab-keep-ui",
                        crontab: "15 3 * * *",
                        logfile: "/var/log/keep.log",
                        errorfile: "/var/log/keep.err",
                        description: "docker run --name crontab-keep-ui image --updated",
                        display_name: "should-not-apply",
                    }),
                });
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: original.id,
                    tag_name: "crontab-keep-ui",
                    display_name: "Nice name",
                    description: "UI description",
                    crontab: "15 3 * * *",
                    logfile: "/var/log/keep.log",
                    errorfile: "/var/log/keep.err",
                    container_name: null,
                    application_id: 1,
                    agent_id: 1,
                });
            });

            test("Registers docker jobs with container_name and script tags", async () => {
                const first = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "cronfather-mock/scripts/job.sh",
                        crontab: "* * * * *",
                        container_name: "cronfather-mock",
                        description: "/scripts/job.sh >> /scripts/job.log",
                        display_name: "/scripts/job.sh",
                    }),
                });
                expect(first.status).toBe(201);
                expect(await first.json()).toMatchObject({
                    tag_name: "cronfather-mock/scripts/job.sh",
                    container_name: "cronfather-mock",
                    display_name: "/scripts/job.sh",
                    agent_id: 1,
                });

                const second = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "cronfather-mock/scripts/other.sh",
                        crontab: "0 * * * *",
                        container_name: "cronfather-mock",
                        description: "/scripts/other.sh",
                        display_name: "/scripts/other.sh",
                    }),
                });
                expect(second.status).toBe(201);
                expect(await second.json()).toMatchObject({
                    tag_name: "cronfather-mock/scripts/other.sh",
                    container_name: "cronfather-mock",
                    agent_id: 1,
                });
            });

            test("Rejects registering a tag_name owned by another agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "upsert-intruder.local",
                    },
                    body: JSON.stringify({
                        tag_name: "gamma-job",
                        crontab: "* * * * *",
                    }),
                });
                expect(res.status).toBe(403);
                expect(await res.text()).toBe("Forbidden");
            });

            test("Rejects an invalid tag_name", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({tag_name: "  ", crontab: "0 * * * *"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid tag_name");
            });

            test("Rejects an invalid crontab", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/register`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({tag_name: "crontab-invalid", crontab: "  "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid crontab");
            });
        });

        describe("PUT /api/v1/jobs/:id", () => {
            test("Updates a job owned by the authenticated agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1`, {
                    method: "PUT",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "gamma-job",
                        display_name: "Gamma job updated",
                        crontab: "5 * * * *",
                    }),
                });
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 1,
                    tag_name: "gamma-job",
                    display_name: "Gamma job updated",
                    description: null,
                    crontab: "5 * * * *",
                    logfile: null,
                    errorfile: null,
                    container_name: null,
                    application_id: 3,
                    agent_id: 1,
                });
            });

            test("Rejects an update from another agent", async () => {
                const created = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Job Intruder", host: "intruder.local"}),
                });
                await created.json();
                const res = await fetch(`${API_URL}/api/v1/jobs/1`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "intruder.local",
                    },
                    body: JSON.stringify({
                        tag_name: "gamma-job",
                        display_name: "Hijacked",
                        crontab: "* * * * *",
                        application_id: 3,
                    }),
                });
                expect(res.status).toBe(403);
                expect(await res.text()).toBe("Forbidden");
            });

            test("Rejects a missing host", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1`, {
                    method: "PUT",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        tag_name: "gamma-job",
                        display_name: "Nope",
                        crontab: "* * * * *",
                        application_id: 3,
                    }),
                });
                expect(res.status).toBe(401);
            });

            test("Rejects a missing job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/999999`, {
                    method: "PUT",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "missing-job",
                        display_name: "Missing",
                        crontab: "* * * * *",
                        application_id: 1,
                    }),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Job not found");
            });
        });

        describe("PATCH /api/v1/jobs/:id", () => {
            test("Updates a job with the same ownership rules as PUT", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1`, {
                    method: "PATCH",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "gamma-job",
                        display_name: "Gamma via patch",
                        crontab: "10 * * * *",
                        application_id: 3,
                    }),
                });
                expect(res.status).toBe(200);
                const job = await res.json() as {display_name: string; agent_id: number};
                expect(job.display_name).toBe("Gamma via patch");
                expect(job.agent_id).toBe(1);
            });
        });

        describe("PATCH /api/v1/jobs/:id/settings", () => {
            test("Updates UI-owned fields without agent auth", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        display_name: "Gamma settings",
                        description: "From UI",
                        application_id: 1,
                    }),
                });
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 1,
                    tag_name: "gamma-job",
                    display_name: "Gamma settings",
                    description: "From UI",
                    crontab: "10 * * * *",
                    logfile: null,
                    errorfile: null,
                    container_name: null,
                    application_id: 1,
                    agent_id: 1,
                });
            });

            test("Clears application_id", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        display_name: "Gamma settings",
                        description: null,
                        application_id: null,
                    }),
                });
                expect(res.status).toBe(200);
                const job = await res.json() as {application_id: number | null; description: string | null};
                expect(job.application_id).toBeNull();
                expect(job.description).toBeNull();
            });

            test("Rejects an empty display_name", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({display_name: "  ", application_id: 1}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid display_name");
            });

            test("Rejects an unknown application_id", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({display_name: "Gamma settings", application_id: 999999}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Application not found");
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/abc/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({display_name: "Nope"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/999999/settings`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({display_name: "Nope"}),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Job not found");
            });
        });

        describe("DELETE /api/v1/jobs/:id", () => {
            test("Deletes a job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/1`, {method: "DELETE"});
                expect(res.status).toBe(200);
                const job = await res.json() as {id: number; tag_name: string};
                expect(job.id).toBe(1);
                expect(job.tag_name).toBe("gamma-job");

                const list = await fetch(`${API_URL}/api/v1/jobs`);
                const jobs = await list.json() as {id: number}[];
                expect(jobs.map(item => item.id)).not.toContain(1);
            });

            test("Rejects a missing job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/999999`, {method: "DELETE"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Job not found");
            });
        });
    });


    describe("/api/v1/executions", () => {
        const ownerHeaders = {
            "Content-Type": "application/json",
            "X-Agent-Host": "agent-1.local",
        };
        const execJobBody = {
            tag_name: "exec-job",
            display_name: "Exec job",
            crontab: "* * * * *",
        };
        let ownedJobId: number;
        let ownedExecutionId: number | string;

        describe("GET /api/v1/executions", () => {
            test("Returns seeded executions ordered by start_timestamp", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`);
                expect(res.status).toBe(200);

                const executions = await res.json() as {
                    id: number | string;
                    job_id: number;
                    start_timestamp: string;
                    status: string;
                    pid: number | null;
                    last_time_alive: string | null;
                    tag_name: string | null;
                    display_name: string | null;
                    application_id: number | null;
                    application_name: string | null;
                    application_color: string | null;
                    agent_id: number | null;
                    agent_name: string | null;
                }[];
                expect(executions).toHaveLength(1);
                expect(Number(executions[0]!.id)).toBe(1);
                expect(executions[0]).toEqual({
                    id: executions[0]!.id,
                    job_id: 1,
                    start_timestamp: expect.any(String),
                    status: "pending",
                    pid: 1234,
                    last_time_alive: null,
                    supervision: null,
                    tag_name: null,
                    display_name: null,
                    application_id: null,
                    application_name: null,
                    application_color: null,
                    agent_id: null,
                    agent_name: null,
                });
                expect(new Date(executions[0]!.start_timestamp).toISOString()).toBe("2026-01-01T10:00:00.000Z");
            });
        });

        describe("GET /api/v1/executions/errors", () => {
            test("Returns an empty list when there are no error executions", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/errors`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual([]);
            });

            test("Returns latest error executions ordered by start_timestamp", async () => {
                const jobRes = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "error-list-job",
                        display_name: "Error list job",
                        crontab: "* * * * *",
                    }),
                });
                expect(jobRes.status).toBe(201);
                const job = await jobRes.json() as {id: number};

                const earlier = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: job.id,
                        start_timestamp: "2026-03-01T10:00:00Z",
                        status: "error",
                    }),
                });
                expect(earlier.status).toBe(201);
                const earlierExecution = await earlier.json() as {id: number | string};

                const later = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: job.id,
                        start_timestamp: "2026-03-02T10:00:00Z",
                        status: "error",
                    }),
                });
                expect(later.status).toBe(201);
                const laterExecution = await later.json() as {id: number | string};

                const success = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: job.id,
                        start_timestamp: "2026-03-03T10:00:00Z",
                        status: "success",
                    }),
                });
                expect(success.status).toBe(201);

                const res = await fetch(`${API_URL}/api/v1/executions/errors`);
                expect(res.status).toBe(200);
                const executions = await res.json() as {
                    id: number | string;
                    job_id: number;
                    status: string;
                    display_name: string | null;
                    agent_name: string | null;
                    start_timestamp: string;
                }[];
                expect(executions.every(item => item.status === "error")).toBe(true);
                expect(executions.map(item => Number(item.id))).toEqual([
                    Number(laterExecution.id),
                    Number(earlierExecution.id),
                ]);
                expect(executions[0]).toMatchObject({
                    job_id: job.id,
                    status: "error",
                    tag_name: "error-list-job",
                    display_name: "Error list job",
                    agent_name: "Agent 1",
                });
            });
        });

        describe("POST /api/v1/executions", () => {
            test("Rejects a missing host", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        job_id: 1,
                        start_timestamp: "2026-02-01T10:00:00Z",
                    }),
                });
                expect(res.status).toBe(401);
                expect(await res.text()).toBe("Unauthorized");
            });

            test("Rejects an unknown host", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "unknown.local",
                    },
                    body: JSON.stringify({
                        job_id: 1,
                        start_timestamp: "2026-02-01T10:00:00Z",
                    }),
                });
                expect(res.status).toBe(401);
            });

            test("Creates an execution for a job owned by the authenticated agent", async () => {
                const jobRes = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify(execJobBody),
                });
                expect(jobRes.status).toBe(201);
                const job = await jobRes.json() as {id: number};
                ownedJobId = job.id;

                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: ownedJobId,
                        start_timestamp: "2026-02-01T10:00:00Z",
                        status: "pending",
                        pid: 4242,
                    }),
                });
                expect(res.status).toBe(201);

                const execution = await res.json() as {
                    id: number | string;
                    job_id: number;
                    start_timestamp: string;
                    status: string;
                    pid: number | null;
                    last_time_alive: string | null;
                    supervision: string | null;
                };
                ownedExecutionId = execution.id;
                expect(Number(execution.id)).toBeGreaterThan(0);
                expect(execution.job_id).toBe(ownedJobId);
                expect(execution.status).toBe("pending");
                expect(execution.pid).toBe(4242);
                expect(execution.last_time_alive).toBeNull();
                expect(execution.supervision).toBeNull();
                expect(new Date(execution.start_timestamp).toISOString()).toBe("2026-02-01T10:00:00.000Z");
            });

            test("Creates an execution from a supervision tag_slug", async () => {
                const jobRes = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "/public/CRON/JOB.sh",
                        display_name: "Public cron job",
                        crontab: "* * * * *",
                    }),
                });
                expect(jobRes.status).toBe(201);
                const job = await jobRes.json() as {id: number};

                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_slug: "public_CRON_JOB",
                        start_timestamp: "2026-12-23T10:06:55.659Z",
                        status: "pending",
                        pid: 26665169,
                        supervision: "2026-12-23T10:06:55.659Z;START;26665169\n",
                    }),
                });
                expect(res.status).toBe(201);
                const execution = await res.json() as {
                    id: number | string;
                    job_id: number;
                    status: string;
                    pid: number | null;
                    supervision: string | null;
                };
                expect(execution.job_id).toBe(job.id);
                expect(execution.status).toBe("pending");
                expect(execution.pid).toBe(26665169);
                expect(execution.supervision).toBe("2026-12-23T10:06:55.659Z;START;26665169\n");
            });

            test("Upserts an execution on the same job_id and start_timestamp", async () => {
                const jobRes = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "exec-upsert-job",
                        display_name: "Exec upsert job",
                        crontab: "* * * * *",
                    }),
                });
                expect(jobRes.status).toBe(201);
                const job = await jobRes.json() as {id: number};

                const first = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: job.id,
                        start_timestamp: "2026-04-01T10:00:00Z",
                        status: "pending",
                        pid: 7,
                        supervision: "start",
                    }),
                });
                expect(first.status).toBe(201);
                const original = await first.json() as {id: number | string; status: string};

                const second = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: job.id,
                        start_timestamp: "2026-04-01T10:00:00Z",
                        status: "success",
                        pid: 7,
                        supervision: "start\nend",
                    }),
                });
                expect(second.status).toBe(201);
                const updated = await second.json() as {
                    id: number | string;
                    status: string;
                    supervision: string | null;
                };
                expect(Number(updated.id)).toBe(Number(original.id));
                expect(updated.status).toBe("success");
                expect(updated.supervision).toBe("start\nend");
            });

            test("Rejects an unknown tag_slug", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_slug: "missing_slug",
                        start_timestamp: "2026-12-23T10:06:55.659Z",
                    }),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Job not found");
            });

            test("Rejects creating an execution for another agent's job", async () => {
                const created = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Exec Intruder", host: "exec-intruder.local"}),
                });
                await created.json();
                const jobRes = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "exec-intruder.local",
                    },
                    body: JSON.stringify({
                        tag_name: "exec-intruder-job",
                        display_name: "Intruder job",
                        crontab: "* * * * *",
                    }),
                });
                const job = await jobRes.json() as {id: number};

                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: job.id,
                        start_timestamp: "2026-02-01T11:00:00Z",
                    }),
                });
                expect(res.status).toBe(403);
                expect(await res.text()).toBe("Forbidden");
            });

            test("Rejects an unknown job_id", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: 999999,
                        start_timestamp: "2026-02-01T10:00:00Z",
                    }),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Job not found");
            });

            test("Rejects an invalid start_timestamp", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: ownedJobId,
                        start_timestamp: "not-a-date",
                    }),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid start_timestamp");
            });

            test("Rejects an invalid status", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: ownedJobId,
                        start_timestamp: "2026-02-01T10:00:00Z",
                        status: "running",
                    }),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid status");
            });
        });

        describe("GET /api/v1/jobs/:id/executions", () => {
            test("Returns executions for a job", async () => {
                const earlier = await fetch(`${API_URL}/api/v1/executions`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        job_id: ownedJobId,
                        start_timestamp: "2026-01-15T10:00:00Z",
                        status: "success",
                    }),
                });
                expect(earlier.status).toBe(201);

                const res = await fetch(`${API_URL}/api/v1/jobs/${ownedJobId}/executions`);
                expect(res.status).toBe(200);

                const executions = await res.json() as {
                    id: number | string;
                    job_id: number;
                    start_timestamp: string;
                    status: string;
                }[];
                expect(executions.length).toBe(2);
                expect(executions.every(item => item.job_id === ownedJobId)).toBe(true);
                expect(executions.map(item => Number(item.id))).toContain(Number(ownedExecutionId));
                expect(new Date(executions[0]!.start_timestamp).getTime()).toBeGreaterThan(
                    new Date(executions[1]!.start_timestamp).getTime(),
                );
            });

            test("Returns an empty list when the job has no executions", async () => {
                const jobRes = await fetch(`${API_URL}/api/v1/jobs`, {
                    method: "POST",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        tag_name: "empty-exec-job",
                        display_name: "Empty exec job",
                        crontab: "* * * * *",
                    }),
                });
                const job = await jobRes.json() as {id: number};

                const res = await fetch(`${API_URL}/api/v1/jobs/${job.id}/executions`);
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual([]);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/abc/executions`);
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing job", async () => {
                const res = await fetch(`${API_URL}/api/v1/jobs/999999/executions`);
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Job not found");
            });
        });

        describe("PUT /api/v1/executions/:id", () => {
            test("Updates an execution whose job belongs to the authenticated agent", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/${ownedExecutionId}`, {
                    method: "PUT",
                    headers: ownerHeaders,
                    body: JSON.stringify({
                        status: "success",
                        pid: 4242,
                        last_time_alive: "2026-02-01T10:05:00Z",
                    }),
                });
                expect(res.status).toBe(200);

                const execution = await res.json() as {
                    id: number | string;
                    status: string;
                    pid: number | null;
                    last_time_alive: string | null;
                };
                expect(Number(execution.id)).toBe(Number(ownedExecutionId));
                expect(execution.status).toBe("success");
                expect(execution.pid).toBe(4242);
                expect(new Date(execution.last_time_alive!).toISOString()).toBe("2026-02-01T10:05:00.000Z");
            });

            test("Rejects an update from another agent", async () => {
                const created = await fetch(`${API_URL}/api/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Exec Update Intruder", host: "exec-update-intruder.local"}),
                });
                await created.json();
                const res = await fetch(`${API_URL}/api/v1/executions/${ownedExecutionId}`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "exec-update-intruder.local",
                    },
                    body: JSON.stringify({status: "error"}),
                });
                expect(res.status).toBe(403);
                expect(await res.text()).toBe("Forbidden");
            });

            test("Rejects a missing host", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/${ownedExecutionId}`, {
                    method: "PUT",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({status: "error"}),
                });
                expect(res.status).toBe(401);
            });

            test("Rejects a missing execution", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/999999`, {
                    method: "PUT",
                    headers: ownerHeaders,
                    body: JSON.stringify({status: "error"}),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Execution not found");
            });
        });

        describe("PATCH /api/v1/executions/:id", () => {
            test("Updates an execution with the same ownership rules as PUT", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/${ownedExecutionId}`, {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Agent-Host": "agent-1.local",
                    },
                    body: JSON.stringify({status: "error"}),
                });
                expect(res.status).toBe(200);
                const execution = await res.json() as {status: string; pid: number | null};
                expect(execution.status).toBe("error");
                expect(execution.pid).toBe(4242);
            });
        });

        describe("DELETE /api/v1/executions/:id", () => {
            test("Deletes an execution", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/${ownedExecutionId}`, {method: "DELETE"});
                expect(res.status).toBe(200);
                const execution = await res.json() as {id: number | string; job_id: number};
                expect(Number(execution.id)).toBe(Number(ownedExecutionId));
                expect(execution.job_id).toBe(ownedJobId);

                const list = await fetch(`${API_URL}/api/v1/executions`);
                const executions = await list.json() as {id: number | string}[];
                expect(executions.map(item => Number(item.id))).not.toContain(Number(ownedExecutionId));
            });

            test("Rejects a missing execution", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/999999`, {method: "DELETE"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Execution not found");
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/api/v1/executions/abc`, {method: "DELETE"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });
        });
    });
});
