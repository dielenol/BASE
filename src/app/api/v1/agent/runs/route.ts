import { requireBackgroundBudget } from "@/lib/background-budget";
import { jsonError, PublicHttpError } from "@/lib/http";
import { agentExecutionEnabled, readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { createAgentRun, listAgentRuns } from "@/modules/agent-runs/repository";
import { createAgentRunSchema } from "@/modules/agent-runs/schemas";
import { requireAgentWorkerWakeConfig, scheduleAgentWorkerWake } from "@/modules/agent-runs/wake";

export async function GET(request: Request) {
  try {
    const user = await requireAgentBrowser(request);
    return Response.json({ runs: await listAgentRuns(user.id), enabled: agentExecutionEnabled(user.id) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request) {
  try {
    const user = await requireAgentBrowser(request, true);
    if (!agentExecutionEnabled(user.id)) throw new PublicHttpError(503, "AGENT_WORKER_NOT_CONFIGURED", "오늘 정리의 실행 연결을 준비 중입니다.");
    const input = createAgentRunSchema.parse(JSON.parse(await readAgentBody(request, 1024)));
    requireAgentWorkerWakeConfig();
    await requireBackgroundBudget();
    const run = await createAgentRun(user.id, input);
    if (run.status === "queued") await scheduleAgentWorkerWake({ runId: run.id, requestId: input.requestId });
    return Response.json({ run }, { status: 202, headers: { "cache-control": "no-store" } });
  } catch (error) { return jsonError(error); }
}
