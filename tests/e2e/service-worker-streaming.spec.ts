import { readFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";

import { expect, test } from "@playwright/test";

test("streams a private page before caching finishes and retains its offline copy", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "Streaming and offline cache behavior is viewport-independent");
  const source = await readFile(new URL("../../public/sw.js", import.meta.url));
  const pendingResponses = new Set<ServerResponse>();
  const server = createServer((request, response) => {
    const pathname = new URL(request.url!, "http://localhost").pathname;
    if (pathname === "/sw.js") {
      response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
      response.end(source);
      return;
    }
    if (pathname === "/api/v1/tasks") {
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify({ title: "New session data" }));
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    if (pathname === "/today") {
      pendingResponses.add(response);
      response.flushHeaders();
      response.write(`<!doctype html><html><body><h1>Initial page content</h1>${" ".repeat(4096)}`);
      return;
    }
    response.end("<!doctype html><html><body><h1>Offline shell</h1></body></html>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture server address");
  const origin = `http://127.0.0.1:${address.port}`;
  const context = await browser.newContext({ serviceWorkers: "allow" });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/bootstrap`);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    // The server deliberately holds the remainder of the body until both the
    // navigation and its first content are visible. Waiting for cache.put deadlocks.
    await page.goto(`${origin}/today`, { waitUntil: "commit", timeout: 5_000 });
    await expect(page.getByRole("heading", { name: "Initial page content" })).toBeVisible();
    for (const response of pendingResponses) response.end("<p>Completed streamed body</p></body></html>");
    pendingResponses.clear();
    await expect(page.getByText("Completed streamed body")).toBeVisible();
    await expect.poll(() => page.evaluate(async () => {
      const response = await caches.match("/today");
      return response ? (await response.text()).includes("Completed streamed body") : false;
    })).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("Completed streamed body")).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.controller!.postMessage("CLEAR_PRIVATE_CACHE"));
    await expect.poll(() => page.evaluate(async () => Boolean(await caches.match("/today")))).toBe(false);

    // A logout can happen while a previous page's body is still being cached.
    // Its late completion must neither restore that page nor erase a new session.
    await context.setOffline(false);
    await page.goto(`${origin}/today?pending=logout`, { waitUntil: "commit", timeout: 5_000 });
    await expect(page.getByRole("heading", { name: "Initial page content" })).toBeVisible();
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1);
    await page.evaluate(() => navigator.serviceWorker.controller!.postMessage("CLEAR_PRIVATE_CACHE"));
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(0);
    const fresh = await page.evaluate(async () => (await fetch("/api/v1/tasks?view=today")).json());
    expect(fresh).toEqual({ title: "New session data" });
    for (const response of pendingResponses) response.end("<p>Old session completed late</p></body></html>");
    pendingResponses.clear();
    await expect.poll(() => page.evaluate(async () => {
      const response = await caches.match("/api/v1/tasks?view=today");
      return response ? response.json() : null;
    })).toEqual({ title: "New session data" });
    expect(await page.evaluate(async () => Boolean(await caches.match("/today?pending=logout")))).toBe(false);
  } finally {
    for (const response of pendingResponses) response.end();
    await context.close();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
