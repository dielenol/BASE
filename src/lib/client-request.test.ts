import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CLIENT_NETWORK_ERROR_MESSAGE,
  CLIENT_RESPONSE_ERROR_MESSAGE,
  ClientRequestError,
  getClientRequestMessage,
  requestJson,
  requestJsonResponse,
} from "@/lib/client-request";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestJson", () => {
  it("returns a valid JSON response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ task: { id: "task-1" } })));

    await expect(requestJson<{ task: { id: string } }>("/api/v1/tasks"))
      .resolves.toEqual({ task: { id: "task-1" } });
  });

  it("preserves a successful status for callers with queued responses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ queued: true }, { status: 202 })));

    await expect(requestJsonResponse<{ queued: boolean }>("/api/v1/calendar"))
      .resolves.toMatchObject({ data: { queued: true }, status: 202 });
  });

  it("allows an empty successful response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));

    await expect(requestJson<null>("/api/v1/sign-out")).resolves.toBeNull();
  });

  it("keeps public 4xx details and status for caller-specific recovery", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(
      { error: "DOCUMENT_CONFLICT", message: "다른 곳에서 먼저 수정했습니다." },
      { status: 409 },
    )));

    const error = await requestJson("/api/v1/knowledge").catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ClientRequestError);
    expect(error).toMatchObject({
      kind: "http",
      status: 409,
      code: "DOCUMENT_CONFLICT",
      message: "다른 곳에서 먼저 수정했습니다.",
    });
  });

  it("does not expose a 5xx response message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(
      { message: "postgresql://private-user:private-password@db" },
      { status: 500 },
    )));

    await expect(requestJson("/api/v1/tasks", undefined, "작업을 저장하지 못했습니다."))
      .rejects.toMatchObject({ message: "작업을 저장하지 못했습니다.", status: 500 });
  });

  it("reports invalid successful JSON as a safe response error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>proxy error</html>", { status: 200 })));

    await expect(requestJson("/api/v1/tasks"))
      .rejects.toMatchObject({ kind: "invalid-response", message: CLIENT_RESPONSE_ERROR_MESSAGE });
  });

  it("normalizes a rejected fetch and provides a safe display helper", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch private-host"); }));

    const error = await requestJson("/api/v1/tasks").catch((reason: unknown) => reason);

    expect(error).toMatchObject({ kind: "network", message: CLIENT_NETWORK_ERROR_MESSAGE });
    expect(getClientRequestMessage(error)).toBe(CLIENT_NETWORK_ERROR_MESSAGE);
    expect(getClientRequestMessage(new Error("private failure"), "저장 실패")).toBe("저장 실패");
  });
});
