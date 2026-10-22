import { z } from "zod";
import { getServerEnv } from "@/lib/env";
import { jsonError, PublicHttpError } from "@/lib/http";
import { readAgentBody } from "@/modules/agent-auth/http";
import { signAgentRunToken } from "@/modules/agent-auth/run-token";
import { authenticateAgentWorker } from "@/modules/agent-auth/worker";
import { claimAgentRun, completeAgentRun, failAgentRun, getAgentRun, heartbeatAgentRun, isAgentQueueIdle, updateAgentProgress } from "@/modules/agent-runs/repository";
import { AGENT_IDLE_POLL_MS, getAgentWorkerWakeConfig } from "@/modules/agent-runs/wake";
import { agentFailureCodeSchema, agentProgressSchema, agentRunResultSchema, agentRuntimeBindingSchema } from "@/modules/agent-runs/schemas";

export const runtime = "nodejs";
const workerId = z.string().min(1).max(100);
const lease = { workerId, id: z.uuid(), generation: z.number().int().positive() };
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim"), workerId }).strict(),
  z.object({ action: z.literal("heartbeat"), ...lease }).strict(),
  z.object({ action: z.literal("progress"), ...lease, progress: agentProgressSchema }).strict(),
  z.object({ action: z.literal("complete"), ...lease, result: agentRunResultSchema, runtimeBinding: agentRuntimeBindingSchema.optional(), progress: agentProgressSchema.optional() }).strict(),
  z.object({ action: z.literal("fail"), ...lease, errorCode: agentFailureCodeSchema, progress: agentProgressSchema.optional() }).strict(),
]);
export async function POST(request: Request) {
  try {
    // A valid result and its final progress snapshot share this envelope.
    const raw = await readAgentBody(request, 262_144);
    const principal = await authenticateAgentWorker(request, raw);
    const input = requestSchema.parse(JSON.parse(raw));
    if (input.workerId !== principal.workerId) throw new PublicHttpError(403, "AGENT_WORKER_FORBIDDEN", "등록된 실행기만 사용할 수 있습니다.");
    if (input.action === "claim") {
      const run = await claimAgentRun(principal.workerId, principal.userId);
      const supportsWake = request.headers.get("x-agent-wake-capable") === "1";
      const idlePollMs = !run && supportsWake
        && getAgentWorkerWakeConfig() && await isAgentQueueIdle() ? AGENT_IDLE_POLL_MS : 5_000;
      return Response.json({ job: run ? { ...run, toolToken: signAgentRunToken(run, principal.workerId), mcpUrl: new URL("/api/agent/mcp", getServerEnv().APP_URL).href } : null, ...(supportsWake ? { idlePollMs } : {}) }, { headers: { "cache-control": "no-store" } });
    }
    await getAgentRun(principal.userId, input.id);
    if (input.action === "heartbeat") return Response.json({ continue: await heartbeatAgentRun(principal.workerId, input.id, input.generation) });
    if (input.action === "progress") return Response.json({ ...await updateAgentProgress(principal.workerId, input.id, input.generation, input.progress), run: { id: input.id, generation: input.generation, status: "running" } }, { headers: { "cache-control": "no-store" } });
    const run = input.action === "complete"
      ? await completeAgentRun(principal.workerId, input.id, input.generation, input.result, new Date(), input.runtimeBinding, input.progress)
      : await failAgentRun(principal.workerId, input.id, input.generation, input.errorCode, new Date(), input.progress);
    return Response.json({ run: { id: run.id, generation: run.generation, status: run.status } }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
