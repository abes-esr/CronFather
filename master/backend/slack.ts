// CONF
const SLACK_POST_MESSAGE_URL = "https://slack.com/api/chat.postMessage";


// Send channel message
export async function sendMessage(
    text: string,
    options?: {channel?: string; blocks?: unknown[]},
): Promise<void> {
    const token = (Bun.env.SLACK_BOT_TOKEN ?? "").trim();
    const channel = (options?.channel ?? Bun.env.SLACK_CHANNEL ?? "").trim();
    if (!token || !channel) {
        console.info("Slack not configured, skip sendMessage");
        return;
    }

    const payload: Record<string, unknown> = {channel, text};
    if (options?.blocks) {
        payload.blocks = options.blocks;
    }

    const res = await fetch(SLACK_POST_MESSAGE_URL, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
    });

    const body = await readSlackBody(res);
    if (res.ok && body.ok) {
        return;
    }

    const error = body.error ?? `HTTP ${res.status}`;
    if (error === "invalid_auth" || error === "token_revoked") {
        console.error("Slack auth failed:", error);
    }
    throw new Error("Slack sendMessage failed: " + error);
}


async function readSlackBody(res: Response): Promise<{ok?: boolean; error?: string}> {
    try {
        return await res.json() as {ok?: boolean; error?: string};
    } catch {
        return {};
    }
}
