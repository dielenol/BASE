import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";

import { attachPoolErrorLogging, resolveDatabaseConnectionString } from "@/db/client";

describe("resolveDatabaseConnectionString", () => {
  it("keeps local database URLs unchanged", () => {
    const connectionString = "postgresql://life_os:life_os@127.0.0.1:55432/life_os_test";

    expect(resolveDatabaseConnectionString(connectionString, true)).toBe(connectionString);
  });

  it("keeps non-production remote URLs unchanged", () => {
    const connectionString = "postgresql://user:secret@example.com/database?sslmode=require";

    expect(resolveDatabaseConnectionString(connectionString, false)).toBe(connectionString);
  });

  it("uses verified TLS for production remote databases", () => {
    const connectionString =
      "postgresql://user:secret@example.com/database?sslmode=require&channel_binding=require";

    const resolved = new URL(resolveDatabaseConnectionString(connectionString, true));

    expect(resolved.searchParams.get("sslmode")).toBe("verify-full");
    expect(resolved.searchParams.get("channel_binding")).toBe("require");
  });
});

describe("attachPoolErrorLogging", () => {
  it("keeps idle client errors from crashing the process", () => {
    const pool = new EventEmitter();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    attachPoolErrorLogging(pool as unknown as Parameters<typeof attachPoolErrorLogging>[0]);

    expect(() =>
      pool.emit("error", new Error("terminating connection due to administrator command")),
    ).not.toThrow();
    expect(error).toHaveBeenCalledWith("database_pool_error", {
      name: "Error",
      message: "terminating connection due to administrator command",
    });

    error.mockRestore();
  });
});
