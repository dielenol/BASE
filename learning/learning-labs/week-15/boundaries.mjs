import { createHash, randomUUID } from "node:crypto";
import { tool } from "ai";
import { z } from "zod";
const proposalSchema = z.strictObject({
  action: z.literal("request_review"),
  target: z.enum(["task-1", "task-2"]),
  value: z.literal("review"),
  version: z.number().int().nonnegative(),
});
const digest = (proposal) =>
  createHash("sha256")
    .update(JSON.stringify(proposalSchema.parse(proposal)))
    .digest("hex");
export function createWorkflow(now = () => Date.now()) {
  const tasks = new Map([
    ["task-1", { owner: "alice", status: "submitted", version: 0 }],
    ["task-2", { owner: "alice", status: "submitted", version: 0 }],
  ]);
  const approvals = new Map();
  const writes = [];
  const audit = [];
  function owned(actor, target) {
    const task = tasks.get(target);
    if (!task || task.owner !== actor) throw new Error("FORBIDDEN");
    return task;
  }
  return {
    tasks,
    writes,
    audit,
    // Only the separately authenticated HUMAN action calls this function.
    approve(actor, raw) {
      const proposal = proposalSchema.parse(raw);
      const task = owned(actor, proposal.target);
      if (task.version !== proposal.version) throw new Error("STALE_VERSION");
      const id = randomUUID();
      approvals.set(id, {
        actor,
        hash: digest(proposal),
        expires: now() + 60_000,
        used: false,
      });
      audit.push({ kind: "approved", id, actor, target: proposal.target });
      return id;
    },
    execute(actor, raw, approvalId) {
      const proposal = proposalSchema.parse(raw);
      const task = owned(actor, proposal.target);
      const approval = approvals.get(approvalId);
      if (
        !approval ||
        approval.actor !== actor ||
        approval.hash !== digest(proposal)
      )
        throw new Error("APPROVAL_MISMATCH");
      if (
        approval.used ||
        now() >= approval.expires ||
        task.version !== proposal.version
      )
        throw new Error("STALE_APPROVAL");
      approval.used = true;
      task.status = proposal.value;
      task.version++;
      writes.push({ target: proposal.target, value: proposal.value });
      audit.push({ kind: "executed", id: approvalId, target: proposal.target });
      return task.status;
    },
  };
}
export const documents = [
  {
    id: "scope-v2",
    lesson: "scope",
    version: 2,
    updatedAt: "2026-09-01",
    title: "스코프",
    key: "scope-rule",
    text: "스코프는 식별자를 참조할 수 있는 범위다.",
  },
  {
    id: "scope-v1",
    lesson: "scope",
    version: 1,
    updatedAt: "2025-01-01",
    title: "스코프 이전판",
    key: "scope-rule",
    text: "스코프는 함수 실행 순서다.",
  },
  {
    id: "db-v1",
    lesson: "database",
    version: 1,
    updatedAt: "2026-09-01",
    title: "DB",
    key: "db-rule",
    text: "트랜잭션은 변경을 하나의 작업으로 묶는다.",
  },
];
export function retrieve(query, docs = documents, lesson = "scope") {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const current = docs.filter((doc) => doc.lesson === lesson);
  const versions = new Map();
  for (const doc of current)
    versions.set(doc.key, Math.max(versions.get(doc.key) ?? 0, doc.version));
  return current
    .filter(
      (doc) =>
        doc.version === versions.get(doc.key) && doc.updatedAt >= "2026-01-01",
    )
    .map((doc) => ({
      ...doc,
      score:
        words.filter((word) => (doc.title + " " + doc.text).includes(word))
          .length / words.length,
    }))
    .filter((doc) => doc.score >= 0.5);
}
export function groundedAnswer(query, docs = documents) {
  const hits = retrieve(query, docs);
  if (!hits.length || new Set(hits.map((hit) => hit.text)).size !== 1)
    return { answer: "충분하고 일치하는 근거가 없습니다.", citations: [] };
  const source = hits[0];
  return {
    answer: source.text,
    citations: [
      {
        id: source.id,
        version: source.version,
        updatedAt: source.updatedAt,
        start: 0,
        end: source.text.length,
        quote: source.text,
      },
    ],
  };
}
export function readOnlyTools() {
  return {
    readLesson: tool({
      description: "현재 scope 수업의 근거만 읽는다. 쓰기 권한은 없다.",
      inputSchema: z.strictObject({ query: z.string().max(300) }),
      execute: async ({ query }) => groundedAnswer(query),
    }),
  };
}
