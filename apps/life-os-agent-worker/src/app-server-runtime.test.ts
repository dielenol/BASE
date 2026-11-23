import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAppServer, runtimeConfigArgs } from "./app-server-runtime.js";
import { isAuthReady } from "./auth-status.js";
import { ensureAppCodexHome } from "./codex-home.js";
import { resolveCodexCli } from "./codex-cli.js";
import { runSupervisor, type SupervisorState } from "./supervisor.js";
import type { ControlClient } from "./control-client.js";
import type { RuntimeProgress } from "./progress.js";
import type { RuntimeInput } from "./sdk-runtime.js";

const roots: string[] = [];
async function workspace() { const root = await mkdtemp(join(tmpdir(), "appserver-test-")); roots.push(root); return root; }
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))); });
const output = { summary: "오늘의 추천", recommendations: [], safetyWarnings: [], sourceIds: [], actionIds: [] };
const thinkingProposal = { thoughts: [{ key: "idea-1", title: "새 가설", kind: "question", summary: "", content: "다른 가능성은?" }], relations: [] };
const input: RuntimeInput = { authMode: "chatgpt", kind: "chat_turn", workerId: "worker-a", conversationId: "conversation-a", prompt: "오늘 계획을 설명해줘", context: { tasks: [] }, mcpUrl: "https://base.example/api/agent/mcp" };

interface SettingsFixture {
  responseMetadata?: Record<string, unknown>;
  initial?: Record<string, unknown>[];
  updates?: Record<string, unknown>[];
  modelPages?: unknown[];
  modelListError?: boolean;
  modelListResponse?: "withheld" | "late";
  duringLookup?: Record<string, unknown>[];
}
function fixture(log: string, mode = "success", settings: SettingsFixture = {}) {
  const script = `
  const readline=require('node:readline');const fs=require('node:fs');const mode=${JSON.stringify(mode)};const log=${JSON.stringify(log)};const settings=${JSON.stringify(settings)};
  let modelPage=0,activeThreadId='',lateModelResponse;
  const send=x=>process.stdout.write(JSON.stringify(x)+'\\n');
  const notify=(method,params)=>send({method,params});
  readline.createInterface({input:process.stdin}).on('line',line=>{
    const r=JSON.parse(line);fs.appendFileSync(log,JSON.stringify({method:r.method,params:r.params})+'\\n');
    const res=result=>send({id:r.id,result});
    if(r.method==='initialize')res({userAgent:'fixture'});
    else if(r.method==='account/read')res({account:mode==='unauthenticated'||mode==='api'?null:{type:'chatgpt',email:'private@example.test',planType:'plus'},requiresOpenaiAuth:true});
    else if(r.method==='account/login/start')res({type:'apiKey'});
    else if(r.method==='account/rateLimits/read'){if(mode==='rate-limits-timeout')return;res({rateLimits:{limitId:'codex',primary:{usedPercent:0,windowDurationMins:300,resetsAt:1800000000},secondary:null,credits:{balance:'private-credit'},planType:'plus'},accountId:'private-account'});}
    else if(r.method==='thread/start'||r.method==='thread/fork'){
      if(r.method==='thread/fork'&&r.params.excludeTurns!==true){send({id:r.id,error:{code:-32602,message:'Fork responses must exclude historical turns'}});return;}
      const history=mode==='populated'?[{id:'old-turn',items:[{text:'historical snapshot'.repeat(150000)}]}]:[];
      const threadId=r.method==='thread/fork'?'forked-thread':'new-thread';
      activeThreadId=threadId;
      const response={id:r.id,result:{thread:{id:threadId,turns:r.params.excludeTurns?[]:history},...(settings.responseMetadata??(mode==='unknown-metadata'?{}:{model:'actual-model',reasoningEffort:'high'}))}};
      const initial=(settings.initial??[]).map(params=>({method:'thread/settings/updated',params:{threadId,...params}}));
      process.stdout.write([response,...initial].map(value=>JSON.stringify(value)).join('\\n')+'\\n');
    }
    else if(r.method==='model/list'){
      for(const params of settings.duringLookup??[])notify('thread/settings/updated',{threadId:activeThreadId,...params});
      if(settings.modelListResponse==='withheld')return;
      if(settings.modelListResponse==='late'){lateModelResponse=()=>res({data:[{model:'actual-model',defaultReasoningEffort:'high'}],nextCursor:null});return;}
      if(settings.modelListError)send({id:r.id,error:{code:-32603,message:'private lookup failure'}});
      else res(settings.modelPages?.[modelPage++]??{data:[],nextCursor:null});
    }
    else if(r.method==='turn/start'){
      const threadId=r.params.threadId,turnId='new-turn';res({turn:{id:turnId,status:'inProgress'}});notify('turn/started',{threadId,turn:{id:turnId,status:'inProgress'}});
      lateModelResponse?.();
      for(const params of settings.updates??[])notify('thread/settings/updated',{threadId,...params});
      if(mode==='hang')return;
      if(mode==='bad-exit'){process.stderr.write('raw secret');process.exit(3)}
      if(mode==='invalid-json'){process.stdout.write('raw invalid secret\\n');return;}
      if(mode==='approval'){send({id:500,method:'item/commandExecution/requestApproval',params:{threadId,turnId}});return;}
      if(mode==='telemetry') {
        notify('item/reasoning/textDelta',{threadId,turnId,delta:'private reasoning'});
        notify('item/agentMessage/delta',{threadId,turnId,itemId:'message',delta:'{"summary":"부분'});
        notify('item/agentMessage/delta',{threadId,turnId,itemId:'message',delta:' 응답'});
        const total={inputTokens:1030,cachedInputTokens:100,outputTokens:107,reasoningOutputTokens:7,totalTokens:1137};
        const last={inputTokens:20,cachedInputTokens:0,outputTokens:5,reasoningOutputTokens:1,totalTokens:25};
        notify('thread/tokenUsage/updated',{threadId,turnId,tokenUsage:{total,last,modelContextWindow:200000}});
      }
      for(const name of mode==='ordinary'?[]:mode==='thinking'?['propose_thinking']:['get_today_context','propose_plan'])notify('item/completed',{threadId,turnId,item:{id:name,type:'mcpToolCall',server:'base',tool:name,status:mode==='tool-failure'?'failed':'completed',arguments:{},result:{content:[],structuredContent:mode==='thinking'?{thinkingProposal:${JSON.stringify(thinkingProposal)}}:{ok:true}},error:mode==='tool-failure'?{message:'raw secret'}:null}});
      notify('item/completed',{threadId,turnId,item:{id:'message',type:'agentMessage',text:${JSON.stringify(JSON.stringify(output))}}});
      notify('turn/completed',{threadId,turn:{id:turnId,status:mode==='interrupted'?'interrupted':'completed',error:null,startedAt:1800000000,completedAt:1800000001,durationMs:1234}});
    }else if(r.method==='turn/interrupt'){res({});}
  });`;
  return { command: process.execPath, args: ["-e", script], timeoutMs: 1000 };
}
async function environment(root: string) {
  const codexHome = await ensureAppCodexHome(join(root, "codex"));
  vi.stubEnv("CODEX_HOME", codexHome); vi.stubEnv("HOME", root); vi.stubEnv("BASE_AGENT_TOOL_TOKEN", "run-token");
  vi.stubEnv("CODEX_API_KEY", "parent-key-must-not-select"); vi.stubEnv("DATABASE_URL", "parent-db-must-not-select");
  return codexHome;
}
async function requests(log: string): Promise<{ method: string; params?: Record<string, unknown> }[]> { return (await readFile(log, "utf8")).trim().split("\n").map((line) => JSON.parse(line)); }

describe("app-server chat adapter", () => {
  it("uses a fresh ephemeral turn, forwards a thinking draft from MCP, and rejects ordinary tools", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "thinking");
    const scoped = { ...input, context: { scope: "thinking", projectId: "project", projectName: "실험",
      sources: [{ thoughtId: "source", text: "선택한 문단" }], unrelated: "범위 밖 문단" } };
    const result = await runAppServer(scoped, new AbortController().signal, fixture(log, "thinking"));
    expect(result.result).toEqual({ ...output, thinkingProposal });
    expect(runtimeConfigArgs(scoped)).toContain('mcp_servers.base.enabled_tools=["propose_thinking"]');
    const sent = await requests(log);
    expect(sent.find((item) => item.method === "thread/start")?.params).toMatchObject({ ephemeral: true });
    expect(sent.some((item) => item.method === "thread/fork")).toBe(false);
    expect(JSON.stringify(sent)).toContain("선택한 문단");
    expect(JSON.stringify(sent)).not.toContain("범위 밖 문단");
    await expect(runAppServer(scoped, new AbortController().signal, fixture(join(root, "forbidden-tools")))).rejects.toThrow("RUNTIME_FAILED");
    await expect(runAppServer(scoped, new AbortController().signal, fixture(join(root, "missing-proposal"), "ordinary"))).rejects.toThrow("RUNTIME_FAILED");
    await expect(runAppServer({ ...scoped, runtimeThreadId: "private-earlier-turn", runtimeHostId: input.workerId, lastCommittedTurnId: "old-turn" },
      new AbortController().signal, fixture(join(root, "no-fork"), "thinking"))).rejects.toThrow("RUNTIME_FAILED");
  });
  it("starts a new thread, enforces policy, and submits only the validated result and binding", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "requests");
    const result = await runAppServer(input, new AbortController().signal, fixture(log));
    expect(result).toMatchObject({ result: output, runtimeBinding: { threadId: "new-thread", turnId: "new-turn" } });
    const sent = await requests(log);
    expect(sent.map((item) => item.method)).toEqual(["initialize", "initialized", "account/read", "account/rateLimits/read", "thread/start", "turn/start"]);
    expect(sent.find((item) => item.method === "thread/start")?.params).toMatchObject({ sandbox: "read-only", approvalPolicy: "never", ephemeral: false });
    expect(sent.find((item) => item.method === "turn/start")?.params).toMatchObject({ sandboxPolicy: { type: "readOnly", networkAccess: false }, approvalPolicy: "never" });
    expect(JSON.stringify(sent)).not.toContain("parent-key-must-not-select");
    expect(JSON.stringify(result)).not.toContain("private@example.test");
    expect(runtimeConfigArgs(input)).toContain('mcp_servers.base.enabled_tools=["get_today_context","list_tasks","list_goals","search_workspace","read_source","propose_plan","propose_action"]');
  });
  it("supports ordinary conversation without tool calls and never labels configured defaults as observed metadata", async () => {
    const root = await workspace(); await environment(root);
    const general = await runAppServer(input, new AbortController().signal, fixture(join(root, "ordinary"), "ordinary"));
    expect(general.result).toEqual(output);
    const unknown = await runAppServer({ ...input, model: "requested-model" }, new AbortController().signal, fixture(join(root, "unknown"), "unknown-metadata"));
    expect(unknown.progress?.telemetry).toMatchObject({ model: null, reasoningEffort: null });
  });
  it.each([
    { name: "reported effort", threadSettings: { model: "updated-model", effort: "xhigh" }, expected: { model: "updated-model", reasoningEffort: "xhigh" } },
    { name: "explicit null", threadSettings: { effort: null }, expected: { model: "actual-model", reasoningEffort: null } },
    { name: "invalid effort", threadSettings: { effort: "private-invalid-effort" }, expected: { model: "actual-model", reasoningEffort: null } },
    { name: "missing effort", threadSettings: { model: "updated-model" }, expected: { model: "updated-model", reasoningEffort: "high" } },
  ])("normalizes ThreadSettings effort with $name", async ({ threadSettings, expected }) => {
    const root = await workspace(); await environment(root);
    const result = await runAppServer(input, new AbortController().signal, fixture(join(root, "settings"), "success", { updates: [{ threadSettings }] }));
    expect(result.progress?.telemetry).toMatchObject(expected);
    expect(JSON.stringify(result)).not.toContain("private-invalid-effort");
  });
  it.each([false, true])("preserves same-chunk initial settings for a fork=%s", async (fork) => {
    const root = await workspace(); await environment(root);
    const runtimeInput = fork ? { ...input, runtimeHostId: "worker-a", runtimeThreadId: "committed-thread", lastCommittedTurnId: "committed-turn" } : input;
    const result = await runAppServer(runtimeInput, new AbortController().signal, fixture(join(root, "initial-settings"), "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: null },
      initial: [
        { threadSettings: { model: "observed-model", effort: "high" } },
        { threadSettings: { effort: "xhigh" } },
        { threadId: "foreign-thread", threadSettings: { model: "foreign-model", effort: "low" } },
      ],
      updates: [{ threadId: "foreign-thread", threadSettings: { model: "foreign-model", effort: null } }],
    }));
    expect(result.progress?.telemetry).toMatchObject({ model: "observed-model", reasoningEffort: "xhigh" });
  });
  it("preserves a same-chunk explicit null when a later setting omits effort", async () => {
    const root = await workspace(); await environment(root);
    const result = await runAppServer({ ...input, model: "requested-model" }, new AbortController().signal, fixture(join(root, "cleared-settings"), "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: "high" },
      initial: [{ threadSettings: { effort: null } }, { threadSettings: {} }],
    }));
    expect(result.progress?.telemetry).toMatchObject({ model: "actual-model", reasoningEffort: null });
  });
  it("bounds settings buffered before thread identity is assigned", async () => {
    const root = await workspace(); await environment(root);
    await expect(runAppServer(input, new AbortController().signal, fixture(join(root, "excess-settings"), "success", {
      initial: Array.from({ length: 33 }, () => ({ threadSettings: { effort: "high" } })),
    }))).rejects.toThrow("RUNTIME_FAILED");
  });
  it.each([false, true])("records a catalog default separately for the exact server model for a fork=%s", async (fork) => {
    const root = await workspace(); await environment(root); const log = join(root, "catalog-default");
    const runtimeInput = fork ? { ...input, runtimeHostId: "worker-a", runtimeThreadId: "committed-thread", lastCommittedTurnId: "committed-turn" } : input;
    const result = await runAppServer(runtimeInput, new AbortController().signal, fixture(log, "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: null },
      modelPages: [
        { data: [{ id: "actual-model", model: "different-model", defaultReasoningEffort: "low" }], nextCursor: "next-page" },
        { data: [{ id: "catalog-id", model: "actual-model", defaultReasoningEffort: "medium" }], nextCursor: null },
      ],
    }));
    expect(result.progress?.telemetry).toMatchObject({ model: "actual-model", reasoningEffort: null, defaultReasoningEffort: "medium" });
    const sent = await requests(log);
    expect(sent.filter((request) => request.method === "model/list").map((request) => request.params)).toEqual([
      { includeHidden: true, limit: 100 }, { includeHidden: true, limit: 100, cursor: "next-page" },
    ]);
    expect(sent.find((request) => request.method === "turn/start")?.params).not.toHaveProperty("effort");
  });
  it.each([
    { model: "actual-model", reasoningEffort: "high" },
    { model: "actual-model" },
    { reasoningEffort: null },
    { model: "private invalid model", reasoningEffort: null },
    {},
  ])("does not infer defaults without explicit server default selection: %j", async (responseMetadata) => {
    const root = await workspace(); await environment(root); const log = join(root, "no-catalog");
    const result = await runAppServer({ ...input, model: "requested-model" }, new AbortController().signal, fixture(log, "success", { responseMetadata }));
    expect(result.progress?.telemetry.defaultReasoningEffort).toBeUndefined();
    expect((await requests(log)).some((request) => request.method === "model/list")).toBe(false);
  });
  it.each([
    { modelListError: true },
    { modelPages: [{ data: [{ model: "other-model", defaultReasoningEffort: "high" }], nextCursor: null }] },
    { modelPages: [{ data: [{ model: "actual-model", defaultReasoningEffort: "invalid" }], nextCursor: null }] },
    { modelPages: [{ data: null, nextCursor: null }] },
  ])("continues without default metadata when optional catalog lookup fails or cannot match: %j", async (catalog) => {
    const root = await workspace(); await environment(root);
    const result = await runAppServer(input, new AbortController().signal, fixture(join(root, "catalog-unknown"), "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: null }, ...catalog,
    }));
    expect(result.result).toEqual(output);
    expect(result.progress?.telemetry).toMatchObject({ model: "actual-model", reasoningEffort: null });
    expect(result.progress?.telemetry.defaultReasoningEffort).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain("private lookup failure");
  });
  it.each(["cycle", "page-limit"])("bounds optional catalog pagination for %s", async (mode) => {
    const root = await workspace(); await environment(root); const log = join(root, "catalog-pagination");
    const result = await runAppServer(input, new AbortController().signal, fixture(log, "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: null },
      modelPages: Array.from({ length: 11 }, (_, page) => ({ data: [], nextCursor: mode === "cycle" ? "repeated" : `page-${page}` })),
    }));
    expect(result.result).toEqual(output);
    expect(result.progress?.telemetry.defaultReasoningEffort).toBeUndefined();
    expect((await requests(log)).filter((request) => request.method === "model/list")).toHaveLength(mode === "cycle" ? 2 : 10);
  });
  it.each(["withheld", "late"] as const)("completes the conversation when optional catalog metadata is %s", async (modelListResponse) => {
    const root = await workspace(); await environment(root); const log = join(root, "catalog-timeout"); const snapshots: RuntimeProgress[] = [];
    const result = await runAppServer(input, new AbortController().signal, fixture(log, "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: null }, modelListResponse,
    }), (progress) => snapshots.push(progress));
    expect(result.result).toEqual(output);
    expect(result.runtimeBinding).toMatchObject({ threadId: "new-thread", turnId: "new-turn" });
    expect(result.progress?.telemetry.defaultReasoningEffort).toBeUndefined();
    expect(snapshots.every((progress) => progress.telemetry.defaultReasoningEffort === undefined)).toBe(true);
    expect((await requests(log)).filter((request) => request.method === "model/list")).toHaveLength(1);
    expect((await requests(log)).some((request) => request.method === "turn/start")).toBe(true);
  });
  it("keeps the default fatal timeout policy for other RPC calls", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "required-timeout");
    await expect(runAppServer(input, new AbortController().signal, fixture(log, "rate-limits-timeout"))).rejects.toThrow("RUNTIME_FAILED");
    expect((await requests(log)).some((request) => request.method === "thread/start")).toBe(false);
  });
  it("does not attach the catalog default after thread settings change models during lookup", async () => {
    const root = await workspace(); await environment(root);
    const result = await runAppServer(input, new AbortController().signal, fixture(join(root, "changed-model"), "success", {
      responseMetadata: { model: "actual-model", reasoningEffort: null },
      duringLookup: [{ threadSettings: { model: "changed-model", effort: null } }],
      modelPages: [{ data: [{ model: "actual-model", defaultReasoningEffort: "high" }], nextCursor: null }],
    }));
    expect(result.progress?.telemetry).toMatchObject({ model: "changed-model", reasoningEffort: null });
    expect(result.progress?.telemetry.defaultReasoningEffort).toBeUndefined();
  });
  it("streams only answer summaries and measures cumulative total against the committed fork anchor", async () => {
    const root = await workspace(); await environment(root); const snapshots: RuntimeProgress[] = [];
    const baseline = { inputTokens: 1000, cachedInputTokens: 80, outputTokens: 100, reasoningOutputTokens: 5, totalTokens: 1100 };
    const anchored = { ...input, runtimeHostId: "worker-a", runtimeThreadId: "committed-thread", lastCommittedTurnId: "committed-turn", runtimeUsageBaseline: baseline };
    const result = await runAppServer(anchored, new AbortController().signal, fixture(join(root, "telemetry"), "telemetry"), (progress) => snapshots.push(progress));
    expect(snapshots.some((snapshot) => snapshot.draftText === "부분 응답")).toBe(true);
    expect(result.progress?.telemetry).toMatchObject({ model: "actual-model", reasoningEffort: "high", elapsedMs: 1234,
      usage: { inputTokens: 30, cachedInputTokens: 20, outputTokens: 7, reasoningOutputTokens: 2, totalTokens: 37 },
      rateLimits: { windows: [{ id: "codex:primary", usedPercent: 0, windowMinutes: 300, resetsAt: new Date(1800000000000).toISOString() }] } });
    expect(result.runtimeBinding.usageTotal).toEqual({ inputTokens: 1030, cachedInputTokens: 100, outputTokens: 107, reasoningOutputTokens: 7, totalTokens: 1137 });
    expect(JSON.stringify(snapshots)).not.toMatch(/private|credits|arguments|reasoningText/);
    const legacy = await runAppServer({ ...anchored, runtimeUsageBaseline: null }, new AbortController().signal, fixture(join(root, "legacy"), "telemetry"));
    expect(Object.values(legacy.progress!.telemetry.usage)).toEqual([null, null, null, null, null]);
  });
  it("uses API login only after explicit selection and refuses to overwrite a ChatGPT profile", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "api-requests");
    await expect(runAppServer({ ...input, authMode: "api-key" }, new AbortController().signal, fixture(log, "api"))).resolves.toMatchObject({ result: output });
    const sent = await requests(log);
    expect(sent.find((request) => request.method === "account/login/start")?.params).toEqual({ type: "apiKey", apiKey: "parent-key-must-not-select" });
    const protectedLog = join(root, "protected-requests");
    await expect(runAppServer({ ...input, authMode: "api-key" }, new AbortController().signal, fixture(protectedLog))).rejects.toThrow("RUNTIME_FAILED");
    expect((await requests(protectedLog)).some((request) => request.method === "account/login/start")).toBe(false);
  });
  it("forks only from the last committed turn and rejects foreign or incomplete runtime anchors", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "requests");
    const anchored = { ...input, runtimeHostId: "worker-a", runtimeThreadId: "committed-thread", lastCommittedTurnId: "committed-turn" };
    expect((await runAppServer(anchored, new AbortController().signal, fixture(log))).runtimeBinding.threadId).toBe("forked-thread");
    const sent = await requests(log);
    expect(sent.find((item) => item.method === "thread/fork")?.params).toMatchObject({ threadId: "committed-thread", lastTurnId: "committed-turn", excludeTurns: true });
    expect(sent.some((item) => item.method === "thread/resume" || item.method === "thread/revert" || item.method === "thread/rollback")).toBe(false);
    await expect(runAppServer({ ...anchored, runtimeHostId: "different-worker" }, new AbortController().signal, fixture(log))).rejects.toThrow("RUNTIME_FAILED");
    await expect(runAppServer({ ...anchored, lastCommittedTurnId: null }, new AbortController().signal, fixture(log))).rejects.toThrow("RUNTIME_FAILED");
  });
  it("continues a populated thread using a metadata-only fork response", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "populated-requests");
    const anchored = { ...input, runtimeHostId: "worker-a", runtimeThreadId: "populated-thread", lastCommittedTurnId: "committed-turn" };
    await expect(runAppServer(anchored, new AbortController().signal, fixture(log, "populated"))).resolves.toMatchObject({
      result: output, runtimeBinding: { threadId: "forked-thread", turnId: "new-turn" },
    });
    expect((await requests(log)).find((request) => request.method === "thread/fork")?.params).toMatchObject({ excludeTurns: true });
  });
  it.each(["bad-exit", "invalid-json", "approval", "tool-failure", "interrupted", "unauthenticated"])("fails closed for %s without returning raw provider data", async (mode) => {
    const root = await workspace(); await environment(root);
    await expect(runAppServer(input, new AbortController().signal, fixture(join(root, "requests"), mode))).rejects.toThrow("RUNTIME_FAILED");
  });
  it("sends turn/interrupt on cancellation and closes its real Node stdio process", async () => {
    const root = await workspace(); await environment(root); const log = join(root, "requests"); const stop = new AbortController();
    const running = runAppServer(input, stop.signal, fixture(log, "hang"));
    const observed = running.catch((error: unknown) => error);
    for (let i = 0; i < 100; i++) { if ((await readFile(log, "utf8").catch(() => "")).includes('"method":"turn/start"')) break; await sleep(10); }
    stop.abort();
    expect((await observed as Error).message).toBe("WORKER_SHUTDOWN");
    expect((await requests(log)).some((request) => request.method === "turn/interrupt")).toBe(true);
  });
});

describe("authentication readiness", () => {
  it("refuses an existing ChatGPT account in the explicitly separate API profile before claiming work", async () => {
    const root = await workspace(); const codexHome = await environment(root);
    const config = { authMode: "api-key" as const, codexHome, apiKey: "fixture-key" };
    await expect(isAuthReady(config, fixture(join(root, "chatgpt-requests")))).resolves.toBe(false);
    await expect(isAuthReady(config, fixture(join(root, "api-requests"), "api"))).resolves.toBe(true);
  });
  it("does not claim queue work while ChatGPT is logged out", async () => {
    const root = await workspace(); const codexHome = await environment(root); const stop = new AbortController();
    const client: ControlClient = { claim: vi.fn(async () => null), heartbeat: vi.fn(async () => true), complete: vi.fn(async () => {}), fail: vi.fn(async () => {}) };
    const state: SupervisorState = { stopping: false, controlHealthy: false, active: false };
    const probe = vi.fn(async () => { stop.abort(); return false; });
    await runSupervisor({ authMode: "chatgpt", codexHome, baseUrl: "https://base.example", secret: "worker-secret".repeat(3), workerId: "worker-a", port: 3003 }, client, stop.signal, state, undefined, probe);
    expect(client.claim).not.toHaveBeenCalled(); expect(state.controlHealthy).toBe(false);
  });
  it("uses the exact installed CLI and initializes with an empty app account without a model call", async () => {
    const root = await workspace(); const codexHome = await ensureAppCodexHome(join(root, "native-codex"));
    expect(resolveCodexCli()).toContain("0.163.0");
    await expect(isAuthReady({ authMode: "chatgpt", codexHome })).resolves.toBe(false);
  }, 20_000);
});
