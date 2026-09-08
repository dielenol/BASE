// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sharedDatabase, getLifeDatabase } = vi.hoisted(() => {
  const sharedDatabase = { owner: "life-os", end: vi.fn() };
  return { sharedDatabase, getLifeDatabase: vi.fn(() => sharedDatabase) };
});
vi.mock("@/db/client", () => ({ getDb: getLifeDatabase }));
import { closeDb, DatabaseConfigurationError, getDb } from "@learning/lib/db/client";
import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("local test database boundary", () => {
  it.each([
    "postgresql://owner:password@localhost:54329/learning_test",
    "postgres://127.0.0.1:5432/learning_test",
    "postgresql://[::1]:54329/learning_test",
    "postgresql://[0:0:0:0:0:0:0:1]:54329/learning_test",
    "postgresql://LOCALHOST/learning_test",
    "postgresql://localhost/learning_test?sslmode=disable&connect_timeout=5&application_name=tests",
  ])("accepts an explicit local PostgreSQL URL: %s", (databaseUrl) => {
    expect(requireLocalTestDatabaseUrl(databaseUrl)).toBe(new URL(databaseUrl).href);
  });

  it.each([
    "",
    "not a database URL",
    "https://localhost/learning_test",
    "file:///localhost/learning_test",
    "postgresql:///learning_test",
    "postgresql://remote.example/learning_test",
    "postgresql://localhost.remote.example/learning_test",
    "postgresql://127.0.0.1.remote.example/learning_test",
    "postgresql://localhost:password@remote.example/learning_test",
    "postgresql://owner:localhost@remote.example/learning_test",
    "postgresql://remote.example/localhost",
    "postgresql://remote.example/learning_test?application_name=localhost",
    "postgresql://remote.example/learning_test#127.0.0.1",
    "postgresql://localhost,remote.example/learning_test",
    "postgresql://[2001:db8::1]/learning_test",
    "postgresql://localhost/learning_test#remote.example",
  ])("rejects a remote or ambiguous URL: %s", (databaseUrl) => {
    expect(() => requireLocalTestDatabaseUrl(databaseUrl)).toThrow("로컬 PostgreSQL URL만 허용");
  });

  it.each([
    "host=remote.example",
    "hostname=remote.example",
    "hostaddr=203.0.113.1",
    "port=5432",
    "path=%2Ftmp%2Fpostgres",
    "socket=remote.example",
    "service=production",
    "servicefile=%2Ftmp%2Fpg_service.conf",
    "%68ost=remote.example",
    "HOST=remote.example",
    "host=localhost&host=remote.example",
    "sslmode=disable&host=remote.example",
    "options=-h%20remote.example",
  ])("rejects connection overrides: %s", (parameter) => {
    expect(() =>
      requireLocalTestDatabaseUrl(`postgresql://localhost/learning_test?${parameter}`),
    ).toThrow("로컬 PostgreSQL URL만 허용");
  });

  it("canonicalizes credentials without permitting host overrides", () => {
    const url = new URL(
      requireLocalTestDatabaseUrl(
        "postgresql://owner@remote.example,other@localhost/learning_test",
      ),
    );
    expect(url.hostname).toBe("localhost");
  });

  it.each(["life_os", "ax_learning_os", "life_os_test/production"])(
    "rejects non-test database %s",
    (database) => {
      expect(() => requireLocalTestDatabaseUrl(`postgresql://localhost/${database}`)).toThrow(
        "_test 또는 _e2e",
      );
    },
  );

  it("does not include credentials in validation errors", () => {
    expect(() =>
      requireLocalTestDatabaseUrl(
        "postgresql://private-user:private-password@remote.example/learning_test",
      ),
    ).toThrowError(/^DB 테스트는 로컬 PostgreSQL URL만 허용합니다\./);
  });
});

describe("shared database connection lifecycle", () => {
  it("uses Life OS's database and never closes the shared pool", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/life_os_test");
    expect(getDb()).toBe(sharedDatabase);
    await closeDb();
    await closeDb();
    expect(sharedDatabase.end).not.toHaveBeenCalled();
    expect(getDb()).toBe(sharedDatabase);
  });

  it("reports a missing database before accessing the shared pool", () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(() => getDb()).toThrow(DatabaseConfigurationError);
    expect(getLifeDatabase).not.toHaveBeenCalled();
  });
});
