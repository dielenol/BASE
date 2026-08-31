import { readFileSync } from "node:fs";
import vm from "node:vm";

import { describe, expect, it, vi } from "vitest";

type PushSubscriptionStub = {
  endpoint: string;
  options?: { applicationServerKey?: string | null };
};

type ServiceWorkerListener = (event: {
  data?: { json(): unknown };
  notification?: { close(): void; data?: { url?: string } };
  request?: { method: string; mode: string; url: string };
  oldSubscription?: PushSubscriptionStub;
  newSubscription?: PushSubscriptionStub;
  respondWith?(promise: Promise<unknown>): void;
  waitUntil(promise: Promise<unknown>): void;
}) => void;

function loadServiceWorker() {
  const listeners = new Map<string, ServiceWorkerListener>();
  const showNotification = vi.fn(async () => undefined);
  const navigate = vi.fn(async () => undefined);
  const focus = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => undefined);
  const cachePut = vi.fn(async () => undefined);
  const cacheMatch = vi.fn<(request: unknown) => Promise<unknown>>(async () => undefined);
  const cacheOpen = vi.fn(async () => ({
    addAll: vi.fn(async () => undefined),
    match: cacheMatch,
    put: cachePut,
  }));
  const fetchRequest = vi.fn();
  const subscribe = vi.fn<(options: unknown) => Promise<PushSubscriptionStub>>();
  const getSubscription = vi.fn(async () => undefined);
  const self = {
    addEventListener(name: string, listener: ServiceWorkerListener) {
      listeners.set(name, listener);
    },
    registration: { showNotification, pushManager: { subscribe, getSubscription } },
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
    caches: {
      delete: vi.fn(async () => true),
      keys: vi.fn(async () => []),
      match: vi.fn(async () => undefined),
      open: cacheOpen,
    },
    fetch: fetchRequest,
    URL,
    Response,
  });
  return {
    listeners,
    showNotification,
    navigate,
    focus,
    openWindow,
    cacheMatch,
    cachePut,
    fetchRequest,
    subscribe,
  };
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
      notification: {
        close,
        data: {
          url: "/today?notificationJobId=11111111-1111-4111-8111-111111111111",
        },
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(close).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(
      "/today?notificationJobId=11111111-1111-4111-8111-111111111111",
    );
    expect(focus).toHaveBeenCalledOnce();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it.each([
    "/sign-in",
    "/api/auth",
    "/api/auth/callback/google?code=secret",
    "/api/auth/error?error=Configuration",
  ])("leaves the %s navigation to the browser", (pathname) => {
    const { listeners, fetchRequest } = loadServiceWorker();
    const respondWith = vi.fn();

    listeners.get("fetch")?.({
      request: {
        method: "GET",
        mode: "navigate",
        url: `https://life-os.example${pathname}`,
      },
      respondWith,
      waitUntil: vi.fn(),
    });

    expect(respondWith).not.toHaveBeenCalled();
    expect(fetchRequest).not.toHaveBeenCalled();
  });

  it("does not cache a redirected sign-in page under a private navigation", async () => {
    const { listeners, cachePut, fetchRequest } = loadServiceWorker();
    const request = {
      method: "GET",
      mode: "navigate",
      url: "https://life-os.example/today",
    };
    fetchRequest.mockResolvedValue({
      ok: true,
      redirected: true,
      url: "https://life-os.example/sign-in",
      clone: vi.fn(),
    });
    let response: Promise<unknown> | undefined;

    listeners.get("fetch")?.({
      request,
      respondWith: (promise) => { response = promise; },
      waitUntil: vi.fn(),
    });
    await response;

    expect(cachePut).not.toHaveBeenCalled();
  });

  it("still caches a successful same-path private navigation", async () => {
    const { listeners, cachePut, fetchRequest } = loadServiceWorker();
    const request = {
      method: "GET",
      mode: "navigate",
      url: "https://life-os.example/today",
    };
    const clone = {};
    fetchRequest.mockResolvedValue({
      ok: true,
      redirected: false,
      url: request.url,
      clone: () => clone,
    });
    let response: Promise<unknown> | undefined;

    listeners.get("fetch")?.({
      request,
      respondWith: (promise) => { response = promise; },
      waitUntil: vi.fn(),
    });
    await response;

    expect(cachePut).toHaveBeenCalledWith(request, clone);
  });

  it("does not cache a Today notification acknowledgement URL", async () => {
    const { listeners, cachePut, fetchRequest } = loadServiceWorker();
    const request = {
      method: "GET",
      mode: "navigate",
      url: "https://life-os.example/today?notificationJobId=11111111-1111-4111-8111-111111111111",
    };
    fetchRequest.mockResolvedValue({
      ok: true,
      redirected: false,
      url: request.url,
      clone: vi.fn(),
    });
    let response: Promise<unknown> | undefined;

    listeners.get("fetch")?.({
      request,
      respondWith: (promise) => { response = promise; },
      waitUntil: vi.fn(),
    });
    await response;

    expect(cachePut).not.toHaveBeenCalled();
  });

  it("reads offline fallbacks only from the current private cache", async () => {
    const { listeners, cacheMatch, fetchRequest } = loadServiceWorker();
    const request = {
      method: "GET",
      mode: "navigate",
      url: "https://life-os.example/today",
    };
    const offlineResponse = { status: 200 };
    fetchRequest.mockRejectedValue(new Error("offline"));
    cacheMatch
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(offlineResponse);
    let response: Promise<unknown> | undefined;

    listeners.get("fetch")?.({
      request,
      respondWith: (promise) => { response = promise; },
      waitUntil: vi.fn(),
    });

    await expect(response).resolves.toBe(offlineResponse);
    expect(cacheMatch).toHaveBeenNthCalledWith(1, request);
    expect(cacheMatch).toHaveBeenNthCalledWith(2, "/offline");
  });
});

describe("service worker push subscription rotation", () => {
  it("re-registers a rotated subscription and drops the dead endpoint", async () => {
    const { listeners, subscribe, fetchRequest } = loadServiceWorker();
    const rotated = { endpoint: "https://push.example/new" };
    subscribe.mockResolvedValue(rotated);
    fetchRequest.mockResolvedValue({ ok: true });
    let pending: Promise<unknown> | undefined;

    listeners.get("pushsubscriptionchange")?.({
      oldSubscription: {
        endpoint: "https://push.example/old",
        options: { applicationServerKey: "server-key" },
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: "server-key",
    });
    expect(fetchRequest).toHaveBeenNthCalledWith(
      1,
      "/api/v1/push/subscriptions",
      expect.objectContaining({ method: "PUT", body: JSON.stringify(rotated) }),
    );
    expect(fetchRequest).toHaveBeenNthCalledWith(
      2,
      "/api/v1/push/subscriptions",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ endpoint: "https://push.example/old" }),
      }),
    );
  });

  it("falls back to the server key when the old subscription carries none", async () => {
    const { listeners, subscribe, fetchRequest } = loadServiceWorker();
    subscribe.mockResolvedValue({ endpoint: "https://push.example/new" });
    fetchRequest
      .mockResolvedValueOnce({ ok: true, json: async () => ({ key: "fetched-key" }) })
      .mockResolvedValue({ ok: true });
    let pending: Promise<unknown> | undefined;

    listeners.get("pushsubscriptionchange")?.({
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(fetchRequest).toHaveBeenNthCalledWith(
      1,
      "/api/v1/push/vapid-public-key",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: "fetched-key",
    });
  });

  it("keeps the dead endpoint when the server rejects the new subscription", async () => {
    const { listeners, subscribe, fetchRequest } = loadServiceWorker();
    subscribe.mockResolvedValue({ endpoint: "https://push.example/new" });
    fetchRequest.mockResolvedValue({ ok: false });
    let pending: Promise<unknown> | undefined;

    listeners.get("pushsubscriptionchange")?.({
      oldSubscription: {
        endpoint: "https://push.example/old",
        options: { applicationServerKey: "server-key" },
      },
      waitUntil: (promise) => {
        pending = promise;
      },
    });
    await pending;

    expect(fetchRequest).toHaveBeenCalledOnce();
  });
});
