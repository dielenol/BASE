import { chmod, lstat, mkdir, open, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { BrowserContextOptions, FullConfig } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { Client } from "pg";

const testEmail = "ci@life-os.local";
const testSecret = "ci-only-not-a-production-secret-please-change";
const cookieName = "authjs.session-token";
const sessionMaxAge = 3600;
const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
type StorageState = Exclude<BrowserContextOptions["storageState"], string | undefined>;

function fail(message: string): never {
  throw new Error(`Production E2E auth: ${message}`);
}

export function productionStorageStatePath(scope?: string): string {
  const name = scope ?? "all";
  if (!["learning", "app", "all"].includes(name)) fail("invalid E2E scope.");
  return join(repositoryRoot, ".next-e2e", "auth", `${name}.json`);
}

function localUrl(value: string | undefined, label: string): URL {
  let url: URL;
  try {
    url = new URL(value ?? "");
  } catch {
    fail(`${label} must be a valid local URL.`);
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    fail(`${label} must use a loopback host.`);
  }
  return url;
}

export function validateProductionAuthEnvironment(
  env: Partial<NodeJS.ProcessEnv>,
  baseURL: string | undefined,
) {
  if (env.E2E_SERVER_MODE !== "production") fail("production server mode is required.");
  if (env.AUTH_SECRET !== testSecret) fail("the fixed synthetic CI secret is required.");
  if (env.AUTH_DEV_EMAIL !== testEmail || env.ALLOWED_GOOGLE_EMAIL !== testEmail) {
    fail("both allowed email settings must use the synthetic CI account.");
  }
  const connectionString = env.TEST_DATABASE_URL ?? env.DATABASE_URL;
  const database = localUrl(connectionString, "Test database");
  if (!["postgres:", "postgresql:"].includes(database.protocol)
    || !/^\/[A-Za-z0-9_]+_(?:test|e2e)$/.test(database.pathname)
    || database.search || database.hash) {
    fail("a local PostgreSQL _test or _e2e database without URL overrides is required.");
  }
  const app = localUrl(env.APP_URL, "APP_URL");
  const browser = localUrl(baseURL, "Playwright baseURL");
  for (const url of [app, browser]) {
    if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash) {
      fail("APP_URL and Playwright baseURL must be plain local HTTP URLs.");
    }
  }
  if (app.origin !== browser.origin) fail("APP_URL and Playwright baseURL origins must match.");
  return { connectionString: connectionString!, origin: app.origin, secret: testSecret };
}

export async function createProductionStorageState(
  settings: ReturnType<typeof validateProductionAuthEnvironment>,
  user: { id: string; email: string },
): Promise<StorageState> {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(user.id) || user.email !== testEmail) {
    fail("the seeded synthetic CI user is required.");
  }
  const value = await encode({
    secret: settings.secret,
    salt: cookieName,
    token: { sub: user.id, email: user.email },
    maxAge: sessionMaxAge,
  });
  return {
    cookies: [{
      name: cookieName,
      value,
      domain: new URL(settings.origin).hostname,
      path: "/",
      expires: Math.floor(Date.now() / 1000) + sessionMaxAge,
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    }],
    origins: [],
  };
}

export async function persistProductionStorageState(path: string, state: StorageState) {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (!(await lstat(directory)).isDirectory()) fail("auth state directory must not be a symlink.");
  await chmod(directory, 0o700);
  // Never overwrite a previous/concurrent run's authentication state.
  const file = await open(path, "wx", 0o600);
  const owned = await file.stat();
  try {
    await file.writeFile(JSON.stringify(state), "utf8");
  } catch (error) {
    await unlink(path);
    throw error;
  } finally {
    await file.close();
  }
  return async () => {
    const current = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (current?.dev === owned.dev && current.ino === owned.ino) await unlink(path);
  };
}

export default async function setupProductionAuth(config: FullConfig) {
  const settings = validateProductionAuthEnvironment(process.env, config.projects[0]?.use.baseURL);
  const statePath = productionStorageStatePath(process.env.E2E_SCOPE);
  const client = new Client({
    connectionString: settings.connectionString,
    connectionTimeoutMillis: 5_000,
    query_timeout: 5_000,
  });
  let rows: { id: string; email: string }[];
  try {
    try {
      await client.connect();
      const result = await client.query<{ id: string; email: string }>(
        "select id, email from users where email = $1 limit 2",
        [testEmail],
      );
      rows = result.rows;
    } finally {
      await client.end();
    }
  } catch {
    fail("unable to read the seeded test user; check the local test database.");
  }
  if (rows.length !== 1) fail("seed the synthetic CI user before running browser tests.");
  return persistProductionStorageState(statePath, await createProductionStorageState(settings, rows[0]));
}
