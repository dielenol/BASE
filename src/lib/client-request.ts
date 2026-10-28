export const CLIENT_NETWORK_ERROR_MESSAGE = "네트워크 연결을 확인한 뒤 다시 시도해주세요.";
export const CLIENT_REQUEST_ERROR_MESSAGE = "요청을 완료하지 못했습니다. 다시 시도해주세요.";
export const CLIENT_RESPONSE_ERROR_MESSAGE = "서버 응답을 확인하지 못했습니다. 다시 시도해주세요.";

type ClientRequestErrorKind = "network" | "http" | "invalid-response";

export class ClientRequestError extends Error {
  readonly kind: ClientRequestErrorKind;
  readonly status: number | null;
  readonly code: string | null;
  readonly payload: unknown;

  constructor({
    message,
    kind,
    status = null,
    code = null,
    payload = null,
  }: {
    message: string;
    kind: ClientRequestErrorKind;
    status?: number | null;
    code?: string | null;
    payload?: unknown;
  }) {
    super(message);
    this.name = "ClientRequestError";
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.payload = payload;
  }
}

export async function requestJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallbackMessage = CLIENT_REQUEST_ERROR_MESSAGE,
): Promise<T> {
  return (await requestJsonResponse<T>(input, init, fallbackMessage)).data;
}

export async function requestJsonResponse<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallbackMessage = CLIENT_REQUEST_ERROR_MESSAGE,
): Promise<{ data: T; status: number; headers: Headers }> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch {
    throw new ClientRequestError({
      message: CLIENT_NETWORK_ERROR_MESSAGE,
      kind: "network",
    });
  }

  const payload = await parseJsonResponse(response);
  if (!response.ok) {
    const code = payloadCode(payload);
    // Known pauses use client-owned copy; never expose a raw 5xx payload message.
    const pauseMessage = response.status === 503
      ? code === "AGENT_WAKE_DEFERRED"
        ? "실행기가 복구 대기 중입니다. 잠시 후 기존 요청의 상태를 확인해주세요."
        : code === "BACKGROUND_BUDGET_PAUSED"
          ? "월간 사용량을 보호하기 위해 자동 작업을 쉬고 있습니다. 직접 사용하는 기능은 계속 이용할 수 있습니다."
          : null
      : null;
    throw new ClientRequestError({
      message: response.status < 500
        ? publicPayloadMessage(payload) ?? fallbackMessage
        : pauseMessage ?? fallbackMessage,
      kind: "http",
      status: response.status,
      code,
      payload,
    });
  }

  return {
    data: payload as T,
    status: response.status,
    headers: response.headers,
  };
}

export function getClientRequestMessage(
  error: unknown,
  fallbackMessage = CLIENT_REQUEST_ERROR_MESSAGE,
) {
  return error instanceof ClientRequestError ? error.message : fallbackMessage;
}

async function parseJsonResponse(response: Response) {
  let text: string;
  try {
    text = await response.text();
  } catch {
    throw new ClientRequestError({
      message: CLIENT_RESPONSE_ERROR_MESSAGE,
      kind: "invalid-response",
      status: response.status,
    });
  }

  if (!text.trim()) return null;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    if (!response.ok) return null;
    throw new ClientRequestError({
      message: CLIENT_RESPONSE_ERROR_MESSAGE,
      kind: "invalid-response",
      status: response.status,
    });
  }
}

function publicPayloadMessage(payload: unknown) {
  if (!isRecord(payload) || typeof payload.message !== "string") return null;
  const message = payload.message.trim();
  return message && message.length <= 300 ? message : null;
}

function payloadCode(payload: unknown) {
  if (!isRecord(payload) || typeof payload.error !== "string") return null;
  return payload.error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
