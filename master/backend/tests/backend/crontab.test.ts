// Libs
import {describe, expect, test} from "bun:test";
import {nextCronDate} from "@/crontab";


describe("nextCronDate", () => {
    const utc = {tz: "UTC"};
    const from = new Date("2026-12-14T14:00:00.000Z");

    test("Returns the next hourly boundary after from", () => {
        expect(nextCronDate("0 * * * *", from, utc)?.toISOString()).toBe("2026-12-14T15:00:00.000Z");
    });

    test("Skips a from that already sits on a fire time", () => {
        const onHour = new Date("2026-12-14T15:00:00.000Z");
        expect(nextCronDate("0 * * * *", onHour, utc)?.toISOString()).toBe("2026-12-14T16:00:00.000Z");
    });

    test("Handles step minutes", () => {
        expect(nextCronDate("*/15 * * * *", from, utc)?.toISOString()).toBe("2026-12-14T14:15:00.000Z");
    });

    test("Handles weekday ranges", () => {
        const saturday = new Date("2026-12-12T00:00:00.000Z");
        expect(nextCronDate("0 2 * * 1-5", saturday, utc)?.toISOString()).toBe("2026-12-14T02:00:00.000Z");
    });

    test("Handles @daily nicknames", () => {
        expect(nextCronDate("@daily", from, utc)?.toISOString()).toBe("2026-12-15T00:00:00.000Z");
    });

    test("Trims the expression", () => {
        expect(nextCronDate("  0 * * * *  ", from, utc)?.toISOString()).toBe("2026-12-14T15:00:00.000Z");
    });

    test("Returns null when no occurrence exists", () => {
        expect(nextCronDate("0 0 30 2 *", from, utc)).toBeNull();
    });

    test("Rejects an empty expression", () => {
        expect(() => nextCronDate("  ", from, utc)).toThrow("Invalid crontab");
    });

    test("Rejects an invalid expression", () => {
        expect(() => nextCronDate("not a cron", from, utc)).toThrow("Invalid crontab");
    });
});
