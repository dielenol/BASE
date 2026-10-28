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

  it.each([
    ["AGENT_WAKE_DEFERRED", "실행기가 복구 대기 중입니다. 잠시 후 기존 요청의 상태를 확인해주세요."],
    ["BACKGROUND_BUDGET_PAUSED", "월간 사용량을 보호하기 위해 자동 작업을 쉬고 있습니다. 직접 사용하는 기능은 계속 이용할 수 있습니다."],
  ])("explains %s with safe client-owned copy and preserves recovery details", async (code, message) => {
    const details = { runId: "existing-run", requestId: "existing-request", delivery: "deferred" };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(
      { error: code, message: "postgresql://private-user:private-password@db", details },
      { status: 503, headers: { "retry-after": "3600" } },
    )));
    await expect(requestJson("/api/v1/agent/runs"))
      .rejects.toMatchObject({ message, code, status: 503, payload: { details } });
  });

  it.each(["UNKNOWN_PAUSE", "toString", "__proto__"])("keeps unknown 503 code %s private", async (code) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(
      { error: code, message: "private failure" }, { status: 503 },
    )));
    await expect(requestJson("/api/v1/tasks", undefined, "작업을 저장하지 못했습니다."))
      .rejects.toMatchObject({ message: "작업을 저장하지 못했습니다.", status: 503 });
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
