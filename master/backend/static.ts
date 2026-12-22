import {stat} from "node:fs/promises";
import {join, resolve, sep} from "node:path";

export function publicDir() {
    return Bun.env.PUBLIC_DIR || resolve(import.meta.dir, "public");
}

async function isFile(path: string) {
    try {
        return (await stat(path)).isFile();
    } catch {
        return false;
    }
}

export async function servePublicFile(req: Request): Promise<Response | null> {
    const dir = resolve(publicDir());
    const indexPath = join(dir, "index.html");
    if (!(await isFile(indexPath))) {
        return null;
    }

    let pathname: string;
    try {
        pathname = decodeURIComponent(new URL(req.url).pathname);
    } catch {
        return new Response("Bad Request", {status: 400});
    }

    if (pathname.includes("\0")) {
        return new Response("Bad Request", {status: 400});
    }

    if (pathname.endsWith("/")) {
        pathname += "index.html";
    }

    const filePath = resolve(dir, pathname.replace(/^\/+/, ""));
    if (filePath !== dir && !filePath.startsWith(dir + sep)) {
        return new Response("Forbidden", {status: 403});
    }

    if (await isFile(filePath)) {
        const headers = new Headers();
        if (pathname.startsWith("/assets/")) {
            headers.set("Cache-Control", "public, max-age=31536000, immutable");
        }
        return new Response(Bun.file(filePath), {headers});
    }

    return new Response(Bun.file(indexPath), {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-cache",
        },
    });
}
