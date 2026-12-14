// Libs
import {acquireTestServer, assertTestServerHealthy, releaseTestServer, TEST_API_URL} from "../scripts/testServer";
import {setupTestDatabase, teardownTestDatabase} from "../scripts/testDatabase";
import {afterAll, beforeAll, describe, expect, test} from "bun:test";
import {AGENTS, initCache} from "@/cache";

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


    describe("/v1/applications", () => {
        describe("GET /v1/applications", () => {
            test("Returns seeded applications ordered by name", async () => {
                const res = await fetch(`${API_URL}/v1/applications`);
                expect(res.status).toBe(200);

                const apps = await res.json();
                expect(apps).toEqual([
                    {id: 1, name: "Alpha", color: "#ff0000"},
                    {id: 2, name: "Beta", color: "#00ff00"},
                    {id: 3, name: "Gamma", color: null},
                ]);
            });
        });

        describe("POST /v1/applications", () => {
            test("Creates an application", async () => {
                const res = await fetch(`${API_URL}/v1/applications`, {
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

                const list = await fetch(`${API_URL}/v1/applications`);
                const apps = await list.json() as {name: string}[];
                expect(apps.map(item => item.name)).toContain("Delta");
            });

            test("Creates an application without color", async () => {
                const res = await fetch(`${API_URL}/v1/applications`, {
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
                const res = await fetch(`${API_URL}/v1/applications`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "   "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid name");
            });
        });

        describe("PATCH /v1/applications/:id", () => {
            test("Updates an application", async () => {
                const res = await fetch(`${API_URL}/v1/applications/1`, {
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
                const res = await fetch(`${API_URL}/v1/applications/abc`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/v1/applications/999999`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope"}),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });

            test("Rejects an empty name", async () => {
                const res = await fetch(`${API_URL}/v1/applications/1`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: ""}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid name");
            });
        });

        describe("DELETE /v1/applications/:id", () => {
            test("Refuses to delete an application that has jobs", async () => {
                const res = await fetch(`${API_URL}/v1/applications/3`, {method: "DELETE"});
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Application has jobs");
            });

            test("Deletes an application without jobs", async () => {
                const res = await fetch(`${API_URL}/v1/applications/2`, {method: "DELETE"});
                expect(res.status).toBe(200);
                expect(await res.json()).toEqual({
                    id: 2,
                    name: "Beta",
                    color: "#00ff00",
                });

                const list = await fetch(`${API_URL}/v1/applications`);
                const apps = await list.json() as {id: number}[];
                expect(apps.map(item => item.id)).not.toContain(2);
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/v1/applications/abc`, {method: "DELETE"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing application", async () => {
                const res = await fetch(`${API_URL}/v1/applications/999999`, {method: "DELETE"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Application not found");
            });
        });
    });


    describe("/v1/agents", () => {
        describe("GET /v1/agents", () => {
            test("Returns seeded agents ordered by name", async () => {
                const res = await fetch(`${API_URL}/v1/agents`);
                expect(res.status).toBe(200);

                const agents = await res.json();
                expect(agents).toEqual([
                    {id: 1, name: "Agent 1", host: "agent-1.local", last_update: null, hash_token: "testhash"},
                    {id: 2, name: "Agent 2", host: "agent-2.local", last_update: null, hash_token: "testhash2"},
                ]);
                expect(AGENTS.testhash?.id).toBe(1);
                expect(AGENTS.testhash2?.id).toBe(2);
            });
        });

        describe("POST /v1/agents", () => {
            test("Creates an agent with a generated hash_token", async () => {
                const res = await fetch(`${API_URL}/v1/agents`, {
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
                    hash_token: string;
                };
                expect(agent).toEqual({
                    id: expect.any(Number),
                    name: "Agent 3",
                    host: "agent-3.local",
                    last_update: null,
                    hash_token: expect.stringMatching(/^[0-9a-f]{64}$/),
                });
                expect(agent.hash_token).not.toMatch(
                    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
                );

                const list = await fetch(`${API_URL}/v1/agents`);
                const agents = await list.json() as {name: string}[];
                expect(agents.map(item => item.name)).toContain("Agent 3");
                expect(AGENTS[agent.hash_token]?.name).toBe("Agent 3");
            });

            test("Rejects an empty name", async () => {
                const res = await fetch(`${API_URL}/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "   ", host: "agent-empty.local"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid name");
            });

            test("Rejects an empty host", async () => {
                const res = await fetch(`${API_URL}/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Agent Empty Host", host: "  "}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid host");
            });

            test("Rejects a duplicate host", async () => {
                const res = await fetch(`${API_URL}/v1/agents`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Clone", host: "agent-1.local"}),
                });
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Host already exists");
            });
        });

        describe("PATCH /v1/agents/:id", () => {
            test("Updates an agent without changing hash_token", async () => {
                const before = await fetch(`${API_URL}/v1/agents`);
                const agents = await before.json() as {id: number; hash_token: string}[];
                const original = agents.find(item => item.id === 2);
                expect(original).toBeDefined();

                const res = await fetch(`${API_URL}/v1/agents/2`, {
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
                    hash_token: original!.hash_token,
                });
                expect(AGENTS[original!.hash_token]?.name).toBe("Agent 2 Updated");
                expect(AGENTS[original!.hash_token]?.host).toBe("agent-2-updated.local");
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/v1/agents/abc`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope", host: "nope.local"}),
                });
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/v1/agents/999999`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Nope", host: "nope.local"}),
                });
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });

            test("Rejects a duplicate host", async () => {
                const res = await fetch(`${API_URL}/v1/agents/2`, {
                    method: "PATCH",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({name: "Agent 2", host: "agent-1.local"}),
                });
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Host already exists");
            });
        });

        describe("DELETE /v1/agents/:id", () => {
            test("Refuses to delete an agent that has jobs", async () => {
                const res = await fetch(`${API_URL}/v1/agents/1`, {method: "DELETE"});
                expect(res.status).toBe(409);
                expect(await res.text()).toBe("Agent has jobs");
                expect(AGENTS.testhash?.id).toBe(1);
            });

            test("Deletes an agent without jobs", async () => {
                const res = await fetch(`${API_URL}/v1/agents/2`, {method: "DELETE"});
                expect(res.status).toBe(200);

                const agent = await res.json() as {id: number; name: string};
                expect(agent.id).toBe(2);
                expect(agent.name).toBe("Agent 2 Updated");

                const list = await fetch(`${API_URL}/v1/agents`);
                const agents = await list.json() as {id: number}[];
                expect(agents.map(item => item.id)).not.toContain(2);
                expect(AGENTS.testhash2).toBeUndefined();
            });

            test("Rejects an invalid id", async () => {
                const res = await fetch(`${API_URL}/v1/agents/abc`, {method: "DELETE"});
                expect(res.status).toBe(400);
                expect(await res.text()).toBe("Invalid id");
            });

            test("Rejects a missing agent", async () => {
                const res = await fetch(`${API_URL}/v1/agents/999999`, {method: "DELETE"});
                expect(res.status).toBe(404);
                expect(await res.text()).toBe("Agent not found");
            });
        });
    });
});
