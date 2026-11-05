import { requireBackgroundBudget } from "@/lib/background-budget";
import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { jsonError, PublicHttpError } from "@/lib/http";
import { readAgentBody } from "@/modules/agent-auth/http";
import { signAgentRunToken } from "@/modules/agent-auth/run-token";
import { authenticateAgentWorker, verifyAgentWorkerCredentials } from "@/modules/agent-auth/worker";
import { claimAgentRun, completeAgentRun, failAgentRun, getAgentRun, heartbeatAgentRun, isAgentQueueIdle, updateAgentProgress } from "@/modules/agent-runs/repository";
import { AGENT_IDLE_POLL_MS, getAgentWorkerWakeConfig } from "@/modules/agent-runs/wake";
import { agentCompletionResultSchema, agentFailureCodeSchema, agentProgressSchema, agentRuntimeBindingSchema } from "@/modules/agent-runs/schemas";

export const runtime = "nodejs";
const workerId = z.string().min(1).max(100);
const lease = { workerId, id: z.uuid(), generation: z.number().int().positive() };
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim"), workerId }).strict(),
  z.object({ action: z.literal("heartbeat"), ...lease }).strict(),
  z.object({ action: z.literal("progress"), ...lease, progress: agentProgressSchema }).strict(),
  z.object({ action: z.literal("complete"), ...lease, result: agentCompletionResultSchema, runtimeBinding: agentRuntimeBindingSchema.optional(), progress: agentProgressSchema.optional() }).strict(),
  z.object({ action: z.literal("fail"), ...lease, errorCode: agentFailureCodeSchema, progress: agentProgressSchema.optional() }).strict(),
]);
export async function POST(request: Request) {
  try {
    // A valid result and its final progress snapshot share this envelope.
    const raw = await readAgentBody(request, 262_144);
    verifyAgentWorkerCredentials(request, raw);
    if (request.headers.get("x-agent-wake-protocol") !== "2") throw new PublicHttpError(426, "AGENT_WORKER_PROTOCOL_REQUIRED", "실행기를 업데이트해주세요.");
    const input = requestSchema.parse(JSON.parse(raw));
    if (input.action === "claim" && !getAgentWorkerWakeConfig()) throw new PublicHttpError(503, "AGENT_WAKE_NOT_CONFIGURED", "실행 알림 연결이 준비되지 않았습니다.");
    if (input.action === "claim") await requireBackgroundBudget();
    const principal = await authenticateAgentWorker(request, raw);
    if (input.workerId !== principal.workerId) throw new PublicHttpError(403, "AGENT_WORKER_FORBIDDEN", "등록된 실행기만 사용할 수 있습니다.");
    if (input.action === "claim") {
      const run = await claimAgentRun(principal.workerId, principal.userId);
      const queueIdle = !run && await isAgentQueueIdle();
      const idlePollMs = queueIdle ? AGENT_IDLE_POLL_MS : 30_000;
      return Response.json({ job: run ? { ...run, toolToken: signAgentRunToken(run, principal.workerId), mcpUrl: new URL("/api/agent/mcp", getServerEnv().APP_URL).href } : null, wakeProtocol: 2, queueIdle, idlePollMs }, { headers: { "cache-control": "no-store" } });
    }
    await getAgentRun(principal.userId, input.id);
    if (input.action === "heartbeat") return Response.json({ continue: await heartbeatAgentRun(principal.workerId, input.id, input.generation) });
    if (input.action === "progress") return Response.json({ ...await updateAgentProgress(principal.workerId, input.id, input.generation, input.progress), run: { id: input.id, generation: input.generation, status: "running" } }, { headers: { "cache-control": "no-store" } });
    const run = input.action === "complete"
      ? await completeAgentRun(principal.workerId, input.id, input.generation, input.result, new Date(), input.runtimeBinding, input.progress)
      : await failAgentRun(principal.workerId, input.id, input.generation, input.errorCode, new Date(), input.progress);
    return Response.json({ run: { id: run.id, generation: run.generation, status: run.status } }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    // PostgreSQL quota exhaustion may be wrapped by the query client.
    let cause: unknown = error;
    for (let depth = 0; depth < 6 && cause && typeof cause === "object"; depth += 1) {
      if ("code" in cause && cause.code === "53000") return Response.json({ error: "AGENT_DATABASE_QUOTA_EXCEEDED", message: "데이터베이스 사용 한도에 도달했습니다." }, { status: 503, headers: { "retry-after": "3600", "cache-control": "no-store" } });
      cause = "cause" in cause ? cause.cause : undefined;
    }
    const response = jsonError(error);
    if (response.status === 426) response.headers.set("retry-after", "3600");
    return response;
  }
}
