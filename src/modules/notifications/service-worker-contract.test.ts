import { readFileSync } from "node:fs";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

type ServiceWorkerListener = (event: {
  data?: { json(): unknown };
  notification?: { close(): void; data?: { url?: string } };
  waitUntil(promise: Promise<unknown>): void;
}) => void;

function loadServiceWorker() {
  const listeners = new Map<string, ServiceWorkerListener>();
  const showNotification = vi.fn(async () => undefined);
  const navigate = vi.fn(async () => undefined);
  const focus = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => undefined);
  const self = {
    addEventListener(name: string, listener: ServiceWorkerListener) {
      listeners.set(name, listener);
    },
    registration: { showNotification },
    clients: {
      claim: vi.fn(async () => undefined),
      matchAll: vi.fn(async () => [{ navigate, focus }]),
      openWindow,
    },
    skipWaiting: vi.fn(),
    location: { origin: "https://life-os.example" },
  };
  const source = readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8");
  vm.runInNewContext(source, {
    self,
    caches: {},
    fetch: vi.fn(),
    URL,
    Response,
  });
  return { listeners, showNotification, navigate, focus, openWindow };
}

describe("service worker notification contract", () => {
  it("preserves the worker tag and calendar deep link in an OS notification", async () => {
    const { listeners, showNotification } = loadServiceWorker();
    let pending: Promise<unknown> | undefined;

    listeners.get("push")?.({
      data: {
        json: () => ({
          title: "시간 블록",
          body: "집중 작업",
          tag: "time-block-123",
          url: "/calendar",
        }),
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(showNotification).toHaveBeenCalledWith(
      "시간 블록",
      expect.objectContaining({
        body: "집중 작업",
        tag: "time-block-123",
        data: { url: "/calendar" },
      }),
    );
  });

  it("navigates an existing client to the notification deep link", async () => {
    const { listeners, navigate, focus, openWindow } = loadServiceWorker();
    let pending: Promise<unknown> | undefined;
    const close = vi.fn();

    listeners.get("notificationclick")?.({
      notification: { close, data: { url: "/today" } },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(close).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/today");
    expect(focus).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });
});
