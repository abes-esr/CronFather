// Libs
import {acquireTestServer, assertTestServerHealthy, releaseTestServer} from "../scripts/testServer";
import {afterAll, beforeAll, describe} from "bun:test";


// API tests
describe("+ API routes tests", () => {
    beforeAll(async () => {
        await acquireTestServer();
        await assertTestServerHealthy();
    });

    afterAll(async () => {
        await releaseTestServer();
    });
});
