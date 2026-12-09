import {resolve} from "node:path";
import {db} from "@/database/database";
import {migrate} from "@/database/versionManager";

const sqlDir = resolve(import.meta.dir, "../sql");
const clearFile = Bun.file(`${sqlDir}/clearTestDatabase.sql`);
const testDataFile = Bun.file(`${sqlDir}/testData.sql`);

let dbLock: Promise<void> = Promise.resolve();

function withDbLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = dbLock.then(fn, fn);
    dbLock = run.then(() => undefined, () => undefined);
    return run;
}

async function clearDatabase() {
    if (await clearFile.exists()) {
        await db.begin(async tx => {
            await tx.unsafe(await clearFile.text());
        });
    }
}

/** Drop schema, migrate, and load tests/sql/testData.sql */
export async function setupTestDatabase() {
    return withDbLock(async () => {
        await clearDatabase();
        await migrate();

        if (await testDataFile.exists()) {
            await db.begin(async tx => {
                await tx.unsafe(await testDataFile.text());
            });
        }
    });
}

/** Drop schema and migrate — leaves an empty database. */
export async function teardownTestDatabase() {
    return withDbLock(async () => {
        await clearDatabase();
        await migrate();
    });
}
