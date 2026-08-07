export const TOOLBOX_MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const TOOLBOX_PROCESS_TIMEOUT_MS = 12 * 60 * 1000;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const CUTOUT_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "bmp", "tif", "tiff"]);
const SELECTION_MODES = new Set(["task", "model", "default"]);

export const TOOLBOX_TASKS = [
  { id: "general", name: "범용", description: "종류가 섞였거나 판단이 어려운 일반 이미지" },
  { id: "character", name: "캐릭터/일러스트", description: "게임 캐릭터, 디지털 일러스트, 회화풍 이미지" },
  { id: "transparent", name: "투명/효과", description: "유리, 연기, 빛, 그림자, 글자와 로고" },
  { id: "design", name: "디자인", description: "스티커, 인쇄물, 문자 중심 그래픽" },
  { id: "portrait", name: "인물", description: "실사 인물, 프로필, 전신 사진" },
  { id: "hair", name: "머리카락/털", description: "머리카락, 동물 털, 미세하고 부드러운 경계" },
  { id: "product", name: "제품/오브젝트", description: "제품, 장비, 단단한 물체" },
  { id: "complex", name: "복잡한 실루엣", description: "3D 캐릭터, 여러 피사체와 가는 구조" },
  { id: "anime", name: "2D 애니", description: "셀 셰이딩과 선화 중심 2D 캐릭터" },
] as const;

export type ToolboxTaskId = (typeof TOOLBOX_TASKS)[number]["id"];
export type ToolboxClientErrorKind =
  | "invalid-url"
  | "network"
  | "timeout"
  | "http"
  | "invalid-response";

export type CutoutQuality = {
  width: number;
  height: number;
  alpha_min: number;
  alpha_max: number;
  transparent_ratio: number;
  opaque_ratio: number;
  soft_edge_ratio: number;
  structurally_valid: boolean;
  warnings: string[];
};

export type CutoutManifest = {
  version: 1;
  selection_mode: "task" | "model" | "default";
  requested_task: string | null;
  requested_model: string | null;
  model_name: string;
  model_label: string;
  fallback_model: string;
  fallback_model_label: string;
  quality_policy: "maximum";
  process_time_ms: number;
  quality: CutoutQuality;
};

export type CutoutCandidate = {
  blob: Blob;
  manifest: CutoutManifest;
};

export class ToolboxClientError extends Error {
  readonly kind: ToolboxClientErrorKind;
  readonly status: number | null;

  constructor(kind: ToolboxClientErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = "ToolboxClientError";
    this.kind = kind;
    this.status = status;
  }
}

export function resolveLoopbackToolboxOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "http:"
      || !LOOPBACK_HOSTS.has(url.hostname.toLowerCase())
      || url.username
      || url.password
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export async function probeToolbox(baseUrl: string, timeoutMs = 4000): Promise<void> {
  const response = await requestLocalToolbox(baseUrl, "/api/health", {
    method: "GET",
  }, timeoutMs);
  if (!response.ok) {
    throw new ToolboxClientError("http", "Toolbox 상태 응답이 올바르지 않습니다.", response.status);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ToolboxClientError("invalid-response", "Toolbox 상태 응답을 읽지 못했습니다.");
  }
  if (!isRecord(payload) || payload.status !== "ok") {
    throw new ToolboxClientError("invalid-response", "호환되는 Toolbox 서버가 아닙니다.");
  }
}

export async function requestCutout({
  baseUrl,
  file,
  task,
  modelName,
}: {
  baseUrl: string;
  file: File;
  task?: ToolboxTaskId;
  modelName?: string;
}): Promise<CutoutCandidate> {
  if ((task && modelName) || (!task && !modelName)) {
    throw new ToolboxClientError("invalid-response", "작업 유형 또는 대체 모델 하나가 필요합니다.");
  }

  const form = new FormData();
  form.set("file", file);
  if (task) form.set("task", task);
  if (modelName) form.set("model_name", modelName);

  const response = await requestLocalToolbox(
    baseUrl,
    "/api/remove",
    { method: "POST", body: form },
    TOOLBOX_PROCESS_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw new ToolboxClientError(
      "http",
      await readToolboxError(response),
      response.status,
    );
  }

  const manifestValue = response.headers.get("X-Cutout-Manifest");
  if (!manifestValue) {
    throw new ToolboxClientError(
      "invalid-response",
      "Toolbox가 QA 정보를 반환하지 않았습니다. 로컬 Toolbox를 업데이트한 뒤 다시 시도하세요.",
    );
  }

  const manifest = decodeCutoutManifest(manifestValue);
  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw new ToolboxClientError("network", "Toolbox PNG 전송이 중간에 끊겼습니다.");
  }
  if (blob.size === 0 || !blob.type.toLowerCase().startsWith("image/png")) {
    throw new ToolboxClientError("invalid-response", "Toolbox PNG 결과를 읽지 못했습니다.");
  }
  return { blob, manifest };
}

export function decodeCutoutManifest(value: string): CutoutManifest {
  let payload: unknown;
  try {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ToolboxClientError("invalid-response", "Toolbox QA 정보를 해석하지 못했습니다.");
  }

  if (!isCutoutManifest(payload)) {
    throw new ToolboxClientError("invalid-response", "Toolbox QA 정보 형식이 호환되지 않습니다.");
  }
  return payload;
}

export function validateCutoutFile(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!CUTOUT_EXTENSIONS.has(extension)) {
    return "PNG, JPG, WebP, BMP, TIFF 이미지만 사용할 수 있습니다.";
  }
  if (file.size === 0) return "비어 있는 파일은 처리할 수 없습니다.";
  if (file.size > TOOLBOX_MAX_UPLOAD_BYTES) return "이미지는 최대 100 MB까지 처리할 수 있습니다.";
  return null;
}

export function buildCutoutFilename(sourceName: string): string {
  const basename = sourceName.replace(/\\/g, "/").split("/").pop()?.replace(/\0/g, "") ?? "";
  const stem = basename.replace(/\.[^.]+$/, "").trim() || "image";
  return `${stem}-cutout.png`;
}

export async function getLocalNetworkPermissionState(): Promise<PermissionState | null> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) return null;
  try {
    const descriptor = { name: "local-network-access" } as unknown as PermissionDescriptor;
    return (await navigator.permissions.query(descriptor)).state;
  } catch {
    return null;
  }
}

async function requestLocalToolbox(
  baseUrl: string,
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const origin = resolveLoopbackToolboxOrigin(baseUrl);
  if (!origin) {
    throw new ToolboxClientError(
      "invalid-url",
      "Toolbox 주소는 이 Mac의 127.0.0.1 또는 localhost여야 합니다.",
    );
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${origin}${path}`, {
      ...init,
      cache: "no-store",
      credentials: "omit",
      mode: "cors",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new ToolboxClientError("timeout", "Toolbox 응답 시간이 초과되었습니다.");
    }
    throw new ToolboxClientError("network", "이 Mac의 Toolbox에 연결하지 못했습니다.");
  } finally {
    window.clearTimeout(timeout);
  }
}

async function readToolboxError(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (isRecord(payload) && typeof payload.detail === "string" && payload.detail.trim()) {
      return payload.detail;
    }
  } catch {
    // Use the status-based fallback below.
  }
  return response.status >= 500
    ? "로컬 모델 처리에 실패했습니다. 잠시 후 다시 시도하세요."
    : "Toolbox 요청을 완료하지 못했습니다.";
}

function isCutoutManifest(value: unknown): value is CutoutManifest {
  if (!isRecord(value) || !isRecord(value.quality)) return false;
  const quality = value.quality;
  return value.version === 1
    && typeof value.selection_mode === "string"
    && SELECTION_MODES.has(value.selection_mode)
    && nullableString(value.requested_task)
    && nullableString(value.requested_model)
    && typeof value.model_name === "string"
    && typeof value.model_label === "string"
    && typeof value.fallback_model === "string"
    && typeof value.fallback_model_label === "string"
    && value.quality_policy === "maximum"
    && finiteNumber(value.process_time_ms)
    && finiteNumber(quality.width)
    && finiteNumber(quality.height)
    && finiteNumber(quality.alpha_min)
    && finiteNumber(quality.alpha_max)
    && finiteNumber(quality.transparent_ratio)
    && finiteNumber(quality.opaque_ratio)
    && finiteNumber(quality.soft_edge_ratio)
    && typeof quality.structurally_valid === "boolean"
    && Array.isArray(quality.warnings)
    && quality.warnings.every((warning) => typeof warning === "string");
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
