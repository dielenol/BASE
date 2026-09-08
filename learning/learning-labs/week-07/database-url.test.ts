import { describe, expect, it } from "vitest";
import { defaultWorkshopUrl, workshopDatabaseUrl } from "./database-url";
describe("isolated workshop database target", () => {
  it("accepts only the named local workshop databases", () => {
    expect(workshopDatabaseUrl(defaultWorkshopUrl)).toBe(defaultWorkshopUrl);
    expect(workshopDatabaseUrl(defaultWorkshopUrl + "_migrations")).toMatch(
      /_migrations$/,
    );
  });
  it.each([
    "postgres://user:pass@localhost/ax_learning_os",
    "postgres://user:pass@remote.example/ax_learning_workshop",
    "https://localhost/ax_learning_workshop",
  ])("rejects a non-workshop target", (value) =>
    expect(() => workshopDatabaseUrl(value)).toThrow("연습 DB만 허용"),
  );
});
