export function nextCronDate(
    expression: string,
    from?: Date | number,
    options?: {tz?: string},
): Date | null {
    const crontab = expression.trim();
    if (!crontab) {
        throw new Error("Invalid crontab");
    }

    try {
        return Bun.cron.parse(crontab, from, options);
    } catch {
        throw new Error("Invalid crontab");
    }
}
