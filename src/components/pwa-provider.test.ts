/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { cleanup, render, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PwaProvider } from "./pwa-provider";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("authenticated PWA boundary", () => {
  it("mounts only under the protected app, leaving public pages without sync", () => {
    expect(readFileSync("src/app/layout.tsx", "utf8")).not.toContain("PwaProvider");
    expect(readFileSync("src/app/(app)/layout.tsx", "utf8")).toContain("<PwaProvider />");
    expect(readFileSync("src/app/(public-career)/layout.tsx", "utf8")).not.toContain("PwaProvider");
  });
  it("continues registering and repairing subscriptions on authenticated visits", async () => {
    const subscription = { endpoint: "https://push.example.com" };
    const register = vi.fn().mockResolvedValue({ pushManager: { getSubscription: vi.fn().mockResolvedValue(subscription) } });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    const fetcher = vi.fn().mockResolvedValue(new Response()); vi.stubGlobal("fetch", fetcher);
    render(h(PwaProvider));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(fetcher).toHaveBeenCalledWith("/api/v1/push/subscriptions", expect.objectContaining({ method: "PUT", body: JSON.stringify(subscription) }));
  });
});
