// Libs
import {afterEach, beforeEach, describe, expect, spyOn, test} from "bun:test";
import {sendMessage} from "@/slack";


const originalToken = process.env.SLACK_BOT_TOKEN;
const originalChannel = process.env.SLACK_CHANNEL;


describe("sendMessage", () => {
    let fetchSpy: ReturnType<typeof spyOn>;

    beforeEach(() => {
        fetchSpy = spyOn(globalThis, "fetch");
        process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
        process.env.SLACK_CHANNEL = "C123456";
    });

    afterEach(() => {
        fetchSpy.mockRestore();
        process.env.SLACK_BOT_TOKEN = originalToken;
        process.env.SLACK_CHANNEL = originalChannel;
    });

    test("Skips sending when Slack is not configured", async () => {
        process.env.SLACK_BOT_TOKEN = "";
        process.env.SLACK_CHANNEL = "";

        await sendMessage("hello");

        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test("Skips sending when the channel is missing", async () => {
        process.env.SLACK_CHANNEL = "";

        await sendMessage("hello");

        expect(fetchSpy).not.toHaveBeenCalled();
    });

    test("Posts a message to Slack", async () => {
        fetchSpy.mockResolvedValue(jsonResponse({ok: true}));

        await sendMessage("hello");

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
        expect(url).toBe("https://slack.com/api/chat.postMessage");
        expect(init.method).toBe("POST");
        expect(init.headers).toEqual({
            Authorization: "Bearer xoxb-test-token",
            "Content-Type": "application/json",
        });
        expect(JSON.parse(String(init.body))).toEqual({
            channel: "C123456",
            text: "hello",
        });
    });

    test("Uses an explicit channel and optional blocks", async () => {
        fetchSpy.mockResolvedValue(jsonResponse({ok: true}));
        const blocks = [{type: "section", text: {type: "mrkdwn", text: "hello"}}];

        await sendMessage("hello", {channel: "C999", blocks});

        const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
        expect(JSON.parse(String(init.body))).toEqual({
            channel: "C999",
            text: "hello",
            blocks,
        });
    });

    test("Throws when Slack returns an API error", async () => {
        fetchSpy.mockResolvedValue(jsonResponse({ok: false, error: "channel_not_found"}));

        await expect(sendMessage("hello")).rejects.toThrow("Slack sendMessage failed: channel_not_found");
        expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    test("Throws when Slack auth fails", async () => {
        fetchSpy.mockResolvedValue(jsonResponse({ok: false, error: "invalid_auth"}));

        await expect(sendMessage("hello")).rejects.toThrow("Slack sendMessage failed: invalid_auth");
    });
});


function jsonResponse(body: unknown) {
    return new Response(JSON.stringify(body), {
        status: 200,
        headers: {"Content-Type": "application/json"},
    });
}
