// Libs
import {migrate} from "./database/versionManager";

// Apply migrations
await migrate();


// WebServer
const server = Bun.serve({
    port: Bun.env.APP_PORT ?? 3000,
    routes: {
        "/api/status": new Response("Ok"),
    },
    error: e => {

    }
});


// Log
console.info("CronFather - Master - Backend ready on port " + server.port);
