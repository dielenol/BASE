import { describe, expect, it } from "vitest";

import { sanitizeLogValue } from "./logger.js";

describe("worker log sanitization", () => {
  it("redacts notification content, credentials, and URLs", () => {
    expect(sanitizeLogValue({
      title: "private task",
      endpoint: "https://push.example.invalid/secret",
      nested: { token: "credential" },
      message: "request failed at https://db.example.invalid/path",
      contact: "Vapid subject mailto:owner@example.invalid was rejected",
      count: 2,
    })).toEqual({
      title: "[redacted]",
      endpoint: "[redacted]",
      nested: { token: "[redacted]" },
      message: "request failed at [redacted-url]",
      contact: "Vapid subject [redacted-url] was rejected",
      count: 2,
    });
  });
});
