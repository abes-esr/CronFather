// Libs
import {migrate} from "./database/versionManager";
import packageFile from "./package.json";

// API
import {createApplication, deleteApplication, getApplications, updateApplication} from "./api/applications";

// Apply migrations
await migrate();


// WebServer
let server: Bun.Server<undefined> | null = null;

export function startServer() {
    if (!server) {
        server = Bun.serve({
            port: Bun.env.APP_PORT ?? 3000,
            routes: {
                // General
                "/status": new Response("Ok"),
                "/version" : new Response(packageFile.version),

                // Applications
                "/v1/applications": {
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
                "/v1/applications/:id": {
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
                }
            },
            fetch: req => {
                return new Response("No route found", {status: 404});
            },
            error: e => {
                return new Response("Error while processing request : " + e.message, {status: 500});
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
        server.stop();
        server = null;
        console.info("Server stopped");
    }
}


// Start server
if (Bun.env.NODE_ENV !== "test") {
    startServer();
}
