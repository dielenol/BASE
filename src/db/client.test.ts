import { describe, expect, it } from "vitest";

import { resolveDatabaseConnectionString } from "@/db/client";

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
