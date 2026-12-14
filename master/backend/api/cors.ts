export const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

export function withCors(res: Response) {
    for (const [key, value] of Object.entries(CORS_HEADERS)) {
        res.headers.set(key, value);
    }
    return res;
}

type RouteHandler = (req: Request & {params: {id: string}}) => Response | Promise<Response>;
type RouteValue = Response | Partial<Record<string, RouteHandler>>;

export function addCorsToRoutes(routes: Record<string, RouteValue>) {
    const out: Record<string, RouteValue> = {};
    for (const [path, value] of Object.entries(routes)) {
        if (value instanceof Response) {
            out[path] = withCors(value);
            continue;
        }
        const methods: Record<string, RouteHandler> = {
            OPTIONS: () => new Response(null, {status: 204, headers: CORS_HEADERS}),
        };
        for (const [method, handler] of Object.entries(value)) {
            if (!handler) {
                continue;
            }
            methods[method] = async req => withCors(await handler(req));
        }
        out[path] = methods;
    }
    return out;
}
