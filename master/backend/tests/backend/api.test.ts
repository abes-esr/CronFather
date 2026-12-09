// Libs
import {acquireTestServer, assertTestServerHealthy, releaseTestServer, TEST_API_URL} from "../scripts/testServer";
import {setupTestDatabase, teardownTestDatabase} from "../scripts/testDatabase";
import {afterAll, beforeAll, describe, expect, test} from "bun:test";

// CONF
const API_URL = TEST_API_URL;


// API tests
describe("+ API routes tests", () => {
    beforeAll(async () => {
        await setupTestDatabase();
        await acquireTestServer();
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
});
