// DB Init
if(!Bun.env.DATABASE_URL) {
  console.error("Add a DATABASE_URL variable");
  process.exit(1);
}

export const db = new Bun.SQL(Bun.env.DATABASE_URL, {
  max: 10,
  idleTimeout: 30,
  connectionTimeout: 10,
});


export const closeDatabase = () => db.close();
