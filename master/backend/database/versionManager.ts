// Libs
import {resolve} from "node:path";
import {closeDatabase, db} from "./database";

// Conf
const MIGRATION_FILENAME = /^(\d+)_.+\.sql$/;

// Utils
function parseVersion(name: string) {
  const match = name.match(MIGRATION_FILENAME);
  if (!match?.[1]) {
    throw new Error(
      `Nom de migration invalide: ${name}. Attendu: NNNN_Description.sql`,
    );
  }
  return Number(match[1]);
}


// Apply migration
export async function migrate() {
  await db`
    CREATE TABLE IF NOT EXISTS __migrations (
      version smallint NOT NULL,
      CONSTRAINT __migrations_pkey PRIMARY KEY (version)
    )
  `;

  const directory = resolve(import.meta.dir, "../../migrations");
  const files: string[] = [];
  for await (const file of new Bun.Glob("*.sql").scan({ cwd: directory })) {
    files.push(file);
  }

  const byVersion = new Map<number, string>();
  for (const name of files) {
    const version = parseVersion(name);
    const existing = byVersion.get(version);
    if (existing) {
      throw new Error(
        `Version de migration dupliquée ${version}: ${existing} et ${name}`,
      );
    }
    byVersion.set(version, name);
  }

  const ordered = [...byVersion.entries()].sort(
    ([leftVersion], [rightVersion]) => leftVersion - rightVersion,
  );

  for (const [version, name] of ordered) {
    const [existing] = await db`
      SELECT version FROM __migrations WHERE version = ${version}
    `;
    if (existing) continue;

    const sql = await Bun.file(`${directory}/${name}`).text();
    await db.begin(async (tx) => {
      await tx.unsafe(sql);
      await tx`INSERT INTO __migrations (version) VALUES (${version})`;
    });
    console.info(`Migration appliquée ${name}`);
  }
}


// Run
if (import.meta.main) {
  try {
    await migrate();
  } finally {
    await closeDatabase();
  }
}
