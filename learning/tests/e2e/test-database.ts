import pg from "pg";

export async function resetLearningTestProfile() {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) throw new Error("A dedicated TEST_DATABASE_URL is required");
  const url = new URL(connectionString);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/_(?:test|e2e)$/.test(url.pathname)) throw new Error("Learning E2E cleanup requires a local test database");
  const email = process.env.AUTH_DEV_EMAIL;
  if (!email || process.env.AUTH_DEV_BYPASS !== "true") throw new Error("Explicit E2E identity required");
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query("delete from learning_profiles where id in (select id from users where lower(email)=lower($1))", [email]);
  } finally { await db.end(); }
}
