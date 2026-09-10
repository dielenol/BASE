import { mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

import type { FullConfig } from "@playwright/test";
import { decode } from "next-auth/jwt";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import setupProductionAuth, {
  createProductionStorageState,
  persistProductionStorageState,
  productionStorageStatePath,
  validateProductionAuthEnvironment,
} from "../../tests/e2e/setup-auth";

const database = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), end: vi.fn() }));
vi.mock("pg", () => ({
  Client: class {
    connect = database.connect;
    query = database.query;
    end = database.end;
  },
}));

const baseURL = "http://127.0.0.1:43118";
const validEnvironment = {
  E2E_SERVER_MODE: "production",
  AUTH_SECRET: "ci-only-not-a-production-secret-please-change",
  AUTH_DEV_EMAIL: "ci@life-os.local",
  ALLOWED_GOOGLE_EMAIL: "ci@life-os.local",
  TEST_DATABASE_URL: "postgresql://fixture:fixture@127.0.0.1:5432/life_os_e2e",
  APP_URL: baseURL,
};
const seededUser = { id: "cfa9c618-b122-4ecb-b18a-c39ff6b7aafe", email: "ci@life-os.local" };
const config = { projects: [{ use: { baseURL } }] } as FullConfig;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-10T08:00:00Z"));
  database.connect.mockResolvedValue(undefined);
  database.end.mockResolvedValue(undefined);
  for (const [key, value] of Object.entries(validEnvironment)) vi.stubEnv(key, value);
  vi.stubEnv("E2E_SCOPE", "app");
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

test("scope-specific state files stay outside uploaded browser artifacts", () => {
  for (const [scope, name] of [[undefined, "all"], ["all", "all"], ["learning", "learning"], ["app", "app"]] as const) {
    const path = productionStorageStatePath(scope);
    expect(isAbsolute(path)).toBe(true);
    expect(path.endsWith(`/.next-e2e/auth/${name}.json`)).toBe(true);
    expect(path).not.toContain("test-results");
  }
  expect(() => productionStorageStatePath("../../outside")).toThrow("invalid E2E scope");
  expect(database.connect).not.toHaveBeenCalled();
});

test.each([
  { E2E_SERVER_MODE: "development" },
  { AUTH_SECRET: "different-synthetic-secret" },
  { AUTH_DEV_EMAIL: "owner@example.com" },
  { ALLOWED_GOOGLE_EMAIL: "owner@example.com" },
  { TEST_DATABASE_URL: "postgresql://fixture:fixture@remote.example/life_os_e2e" },
  { TEST_DATABASE_URL: "postgresql://fixture:fixture@127.0.0.1/life_os" },
  { TEST_DATABASE_URL: "postgresql://fixture:fixture@127.0.0.1/life_os_e2e?host=remote.example" },
  { TEST_DATABASE_URL: "http://127.0.0.1/life_os_e2e" },
  { APP_URL: "https://127.0.0.1:43118" },
  { APP_URL: "http://real-service.example" },
  { APP_URL: "http://127.0.0.1.remote.example" },
  { APP_URL: "http://fixture:fixture@127.0.0.1:43118" },
  { APP_URL: "http://127.0.0.1:43119" },
])("rejects unsafe production fixture configuration without contacting a database: %j", (overrides) => {
  expect(() => validateProductionAuthEnvironment({ ...validEnvironment, ...overrides }, baseURL))
    .toThrow("Production E2E auth:");
  expect(database.connect).not.toHaveBeenCalled();
});

test.each([undefined, "https://127.0.0.1:43118", "http://remote.example", "http://localhost:43118"])(
  "rejects absent, remote, secure, or different-origin browser baseURL: %s",
  (url) => {
    expect(() => validateProductionAuthEnvironment(validEnvironment, url)).toThrow("Production E2E auth:");
  },
);

test("creates a one-hour Auth.js JWT session for the seeded identity with local HTTP cookie flags", async () => {
  const settings = validateProductionAuthEnvironment(validEnvironment, baseURL);
  const state = await createProductionStorageState(settings, seededUser);
  expect(state.cookies.length).toBe(1);
  const cookie = state.cookies[0];
  expect(cookie.name).toBe("authjs.session-token");
  expect(cookie.domain).toBe("127.0.0.1");
  expect(cookie.path).toBe("/");
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.secure).toBe(false);
  expect(cookie.sameSite).toBe("Lax");
  expect(cookie.expires - Math.floor(Date.now() / 1000)).toBeGreaterThanOrEqual(3599);
  expect(cookie.expires - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(3600);
  const token = await decode({ token: cookie.value, secret: settings.secret, salt: cookie.name });
  expect(token?.sub).toBe(seededUser.id);
  expect(token?.email).toBe(seededUser.email);
  expect((token?.exp ?? 0) - (token?.iat ?? 0)).toBe(3600);
  expect(token?.access_token).toBeUndefined();
  expect(token?.provider).toBeUndefined();
  expect(state.origins.length).toBe(0);
  await expect(decode({ token: cookie.value, secret: "different-synthetic-secret", salt: cookie.name }))
    .rejects.toThrow();
});

test("rejects a non-seeded session identity", async () => {
  const settings = validateProductionAuthEnvironment(validEnvironment, baseURL);
  await expect(createProductionStorageState(settings, { ...seededUser, email: "owner@example.com" }))
    .rejects.toThrow("seeded synthetic CI user");
  await expect(createProductionStorageState(settings, { ...seededUser, id: "not-a-user-id" }))
    .rejects.toThrow("seeded synthetic CI user");
});

test("writes private regular files, refuses overwrite, and cleans up only the owned state file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "life-os-auth-state-test-"));
  try {
    const path = join(directory, "auth", "app.json");
    const settings = validateProductionAuthEnvironment(validEnvironment, baseURL);
    const cleanup = await persistProductionStorageState(path, await createProductionStorageState(settings, seededUser));
    expect((await stat(join(directory, "auth"))).mode & 0o777).toBe(0o700);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(await readFile(path, "utf8"));
    const token = await decode({ token: saved.cookies[0].value, secret: settings.secret, salt: "authjs.session-token" });
    expect(token?.sub).toBe(seededUser.id);
    await expect(persistProductionStorageState(path, { cookies: [], origins: [] })).rejects.toThrow();
    const sibling = join(directory, "auth", "learning.json");
    await writeFile(sibling, "synthetic unrelated state");
    await cleanup();
    await expect(stat(path)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(sibling, "utf8")).toBe("synthetic unrelated state");
    await cleanup();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("cleanup preserves a later replacement file instead of deleting another owner's state", async () => {
  const directory = await mkdtemp(join(tmpdir(), "life-os-auth-replacement-test-"));
  try {
    const path = join(directory, "app.json");
    const cleanup = await persistProductionStorageState(path, { cookies: [], origins: [] });
    await rename(path, join(directory, "original.json"));
    await writeFile(path, "replacement state");
    await cleanup();
    expect(await readFile(path, "utf8")).toBe("replacement state");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("global setup only looks up the seeded user and always closes its database client", async () => {
  database.query.mockResolvedValue({ rows: [] });
  await expect(setupProductionAuth(config)).rejects.toThrow("seed the synthetic CI user");
  expect(database.query).toHaveBeenCalledExactlyOnceWith(
    "select id, email from users where email = $1 limit 2",
    [seededUser.email],
  );
  expect(database.end).toHaveBeenCalledOnce();
});

test.each(["connect", "query"] as const)("global setup closes its client and sanitizes a %s failure", async (operation) => {
  database[operation].mockRejectedValue(new Error("synthetic connection details must remain private"));
  await expect(setupProductionAuth(config)).rejects.toThrow(
    "Production E2E auth: unable to read the seeded test user; check the local test database.",
  );
  expect(database.end).toHaveBeenCalledOnce();
});
