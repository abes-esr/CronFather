import {afterEach, describe, expect, test} from "bun:test";
import {mkdir, mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {servePublicFile} from "@/static";

const previousPublicDir = Bun.env.PUBLIC_DIR;
let tempDir: string | null = null;

afterEach(async () => {
    if (previousPublicDir === undefined) {
        delete Bun.env.PUBLIC_DIR;
    } else {
        Bun.env.PUBLIC_DIR = previousPublicDir;
    }
    if (tempDir) {
        await rm(tempDir, {recursive: true, force: true});
        tempDir = null;
    }
});

async function withPublicDir(files: Record<string, string>) {
    tempDir = await mkdtemp(join(tmpdir(), "cronfather-public-"));
    for (const [relative, contents] of Object.entries(files)) {
        const path = join(tempDir, relative);
        await mkdir(join(path, ".."), {recursive: true});
        await writeFile(path, contents);
    }
    Bun.env.PUBLIC_DIR = tempDir;
    return tempDir;
}

describe("servePublicFile", () => {
    test("Returns null when no frontend is bundled", async () => {
        tempDir = await mkdtemp(join(tmpdir(), "cronfather-empty-"));
        Bun.env.PUBLIC_DIR = tempDir;
        expect(await servePublicFile(new Request("http://localhost/"))).toBeNull();
        expect(await servePublicFile(new Request("http://localhost/jobs"))).toBeNull();
    });

    test("Serves index.html at /", async () => {
        await withPublicDir({"index.html": "<html>CronFather</html>"});
        const res = await servePublicFile(new Request("http://localhost/"));
        expect(res).not.toBeNull();
        expect(res!.status).toBe(200);
        expect(await res!.text()).toBe("<html>CronFather</html>");
        expect(res!.headers.get("Content-Type")).toContain("text/html");
    });

    test("Serves hashed assets with a long cache", async () => {
        await withPublicDir({
            "index.html": "<html>app</html>",
            "assets/app.js": "console.log(1)",
        });
        const res = await servePublicFile(new Request("http://localhost/assets/app.js"));
        expect(res).not.toBeNull();
        expect(res!.status).toBe(200);
        expect(await res!.text()).toBe("console.log(1)");
        expect(res!.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    });

    test("Falls back to index.html for SPA routes", async () => {
        await withPublicDir({"index.html": "<html>spa</html>"});
        const res = await servePublicFile(new Request("http://localhost/settings/jobs"));
        expect(res).not.toBeNull();
        expect(res!.status).toBe(200);
        expect(await res!.text()).toBe("<html>spa</html>");
        expect(res!.headers.get("Cache-Control")).toBe("no-cache");
    });

    test("Rejects path traversal", async () => {
        await withPublicDir({"index.html": "<html>spa</html>"});
        const res = await servePublicFile(new Request("http://localhost/foo/..%2f..%2fstatic.ts"));
        expect(res).not.toBeNull();
        expect(res!.status).toBe(403);
    });
});
