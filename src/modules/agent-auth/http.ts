import "server-only";

import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";

export async function requireAgentBrowser(request: Request, mutation = false) {
  // A token cannot acquire browser-only approval privileges, even with cookies.
  if (request.headers.has("authorization")) throw new PublicHttpError(403, "AGENT_BROWSER_REQUIRED", "BASE에서 로그인한 뒤 이용해주세요.");
  if (mutation) {
    if (!request.headers.get("origin")) throw new PublicHttpError(403, "AGENT_ORIGIN_REQUIRED", "BASE 화면에서 다시 요청해주세요.");
    assertSameOrigin(request);
  }
  return requireUser();
}

export function agentExecutionEnabled(userId: string) {
  const env = getServerEnv();
  return Boolean(env.LIFE_OS_AGENT_WORKER_SECRET && env.LIFE_OS_AGENT_OWNER_ID === userId && env.AUTH_SECRET);
}

export async function readAgentBody(request: Request, limit = 65_536): Promise<string> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) throw new PublicHttpError(413, "AGENT_REQUEST_TOO_LARGE", "요청 크기를 초과했습니다.");
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new PublicHttpError(413, "AGENT_REQUEST_TOO_LARGE", "요청 크기를 초과했습니다.");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}
