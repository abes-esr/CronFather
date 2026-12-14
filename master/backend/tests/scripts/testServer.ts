// Libs
import {startServer, stopServer} from "@/main";

export const TEST_APP_PORT = Number(Bun.env.APP_PORT) || 5170;
export const TEST_API_URL = `http://localhost:${TEST_APP_PORT}`;

const STOP_SETTLE_MS = Bun.env.CI ? 800 : 300;

let ready = false;
let startedHere = false;
let refCount = 0;
let ensurePromise: Promise<void> | null = null;

async function pingServer(): Promise<boolean> {
    try {
        const res = await fetch(`${TEST_API_URL}/status`, {
            signal: AbortSignal.timeout(2000),
        });
        return res.ok;
    } catch {
        return false;
    }
}

async function waitForHttpReady() {
    for (let attempt = 0; attempt < 150; attempt++) {
        if (await pingServer()) return;
        await Bun.sleep(100);
    }

    throw new Error(`Test server not ready at ${TEST_API_URL}`);
}

async function doEnsure() {
    if (ready && await pingServer()) return;

    if (ready) {
        ready = false;
        if (startedHere) {
            stopServer();
            startedHere = false;
            await Bun.sleep(STOP_SETTLE_MS);
        }
    }

    try {
        await startServer();
        startedHere = true;
    } catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== "EADDRINUSE") throw err;
        startedHere = false;
    }

    await waitForHttpReady();
    ready = true;
}

export async function acquireTestServer() {
    refCount++;

    if (!ensurePromise) {
        ensurePromise = doEnsure();
    }
    try {
        await ensurePromise;
    } catch (err) {
        ensurePromise = null;
        refCount--;
        throw err;
    }
}

export async function releaseTestServer() {
    refCount = Math.max(0, refCount - 1);
    if (refCount > 0) return;

    if (startedHere) {
        stopServer();
        startedHere = false;
        await Bun.sleep(STOP_SETTLE_MS);
    }

    ready = false;
    ensurePromise = null;
}

export async function assertTestServerHealthy() {
    if (!(await pingServer())) {
        ready = false;
        ensurePromise = null;
        await acquireTestServer();
    }
}
