import { randomUUID } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  documents, planningApplications, projects, tasks, taskSeries, thinkingApplications, thinkingEvents,
  thinkingProjectLinks, thinkingProposals, thinkingRelations, thinkingSources, thinkingThoughts, timeBlocks, users,
} from "@/db/schema";
import { createDocument, getKnowledgeDocument, restoreDocument, updateDocument } from "@/modules/knowledge/repository";
import { previewThinkingContext } from "@/modules/thinking/context";
import { applyThinkingProposal, getThinkingProposal, listThinkingProposals, saveThinkingProposal } from "@/modules/thinking/proposals";
import {
  createThinkingRelation, createThinkingThought, getThinkingDetail, getThinkingWorkspace, linkThinkingDocument,
  listThinkingCandidates, trashThinkingThought, unlinkThinkingRelation, unlinkThinkingThought, updateThinkingThought,
} from "@/modules/thinking/repository";
import type { ThinkingContext, ThinkingProposalPayload } from "@/modules/thinking/types";

let owner: string;
let other: string;

beforeAll(async () => {
  const inserted = await getDb().insert(users).values([
    { email: `thinking-${randomUUID()}@life-os.local` },
    { email: `thinking-other-${randomUUID()}@life-os.local` },
  ]).returning({ id: users.id });
  [owner, other] = inserted.map(({ id }) => id);
});

afterAll(async () => {
  if (owner && other) await getDb().delete(users).where(inArray(users.id, [owner, other]));
  await getPool().end();
});

function page(...lines: string[]) {
  return { version: 1, blocks: lines.map((content) => ({ type: "paragraph", content })) };
}

async function makeProject(userId = owner) {
  const [project] = await getDb().insert(projects).values({
    userId,
    name: "12주 개인 프로젝트",
    description: "주 28시간 기존 계획",
    dueOn: "2026-12-31",
  }).returning();
  return project;
}

function newProposal(projectId: string, context: ThinkingContext, payload: ThinkingProposalPayload) {
  return getDb().transaction((tx) => saveThinkingProposal(tx, { userId: owner, projectId, runId: randomUUID(), context, payload }));
}

function twoThoughts(sourceId: string): ThinkingProposalPayload {
  return {
    thoughts: [
      { key: "decision", title: "실험 방향", kind: "decision", summary: "두 방향을 비교한다.", content: "이번 주에는 두 방향을 비교한다.\n다음 주에 확인한다." },
      { key: "question", title: "확인할 질문", kind: "question", summary: "", content: "무엇이 달라지는가?" },
    ],
    relations: [
      { key: "evidence", from: sourceId, to: "decision", kind: "supports" },
      { key: "questioning", from: "question", to: "decision", kind: "questions" },
    ],
  };
}

async function sourceProposal() {
  const project = await makeProject();
  const source = await createThinkingThought(owner, project.id, { kind: "evidence", title: "원래 근거", summary: "요약 근거", body: page("시작", "정확한 원문  둘째 줄") });
  const context = await previewThinkingContext(owner, project.id, [{ thoughtId: source.id, revision: source.revision, mode: "excerpt", excerpt: "원문  둘째" }]);
  const proposal = await newProposal(project.id, context, twoThoughts(source.id));
  return { project, source, context, proposal };
}

describe("project thinking workspace", () => {
  it("shares one original, keeps other links on unlink, and sends the original to the existing trash", async () => {
    const first = await makeProject();
    const second = await makeProject();
    const foreign = await makeProject(other);
    const original = await createDocument(owner, { title: "재사용 원본", body: page("원래 본문") });
    const foreignDoc = await createDocument(other, { title: "다른 사람 원본" });
    expect(await listThinkingCandidates(owner, first.id, "재사용")).toContainEqual(expect.objectContaining({ id: original.id, kind: null }));
    expect(await listThinkingCandidates(owner, first.id, "다른 사람")).toEqual([]);
    await expect(linkThinkingDocument(owner, foreign.id, original.id)).rejects.toMatchObject({ code: "PROJECT_NOT_FOUND" });
    await expect(linkThinkingDocument(owner, first.id, foreignDoc.id)).rejects.toMatchObject({ code: "DOCUMENT_NOT_FOUND" });

    const linked = await linkThinkingDocument(owner, first.id, original.id);
    await linkThinkingDocument(owner, second.id, original.id);
    await linkThinkingDocument(owner, first.id, original.id);
    expect((await getThinkingDetail(owner, first.id, original.id)).links).toHaveLength(2);
    expect((await getThinkingDetail(owner, first.id, original.id)).events.filter(({ type }) => type === "project_linked")).toHaveLength(2);
    await updateDocument(owner, original.id, { title: "수정한 원본", icon: "svg:book", body: page("수정한 본문"), baseUpdatedAt: original.updatedAt.toISOString() });
    expect((await getThinkingWorkspace(owner, second.id)).thoughts).toEqual([expect.objectContaining({ id: original.id, title: "수정한 원본", icon: "svg:book", iconAssetId: null, revision: expect.not.stringMatching(linked.revision) })]);
    expect(await getThinkingDetail(owner, first.id, original.id)).toMatchObject({
      fullText: "수정한 본문",
      thought: { icon: "svg:book", iconAssetId: null },
      document: { icon: "svg:book", iconAssetId: null },
    });

    const neighbor = await createThinkingThought(owner, first.id, { title: "근처 생각", kind: "note" });
    const relation = await createThinkingRelation(owner, first.id, { fromThoughtId: original.id, toThoughtId: neighbor.id, kind: "related" });
    await expect(createThinkingRelation(owner, second.id, { fromThoughtId: original.id, toThoughtId: neighbor.id, kind: "related" })).rejects.toMatchObject({ code: "THOUGHT_NOT_FOUND" });
    await expect(unlinkThinkingRelation(owner, second.id, relation.id)).rejects.toMatchObject({ code: "THINKING_RELATION_NOT_FOUND" });
    await unlinkThinkingThought(owner, first.id, original.id);
    expect((await getThinkingWorkspace(owner, first.id)).relations).toEqual([]);
    expect((await getThinkingWorkspace(owner, second.id)).thoughts.map(({ id }) => id)).toEqual([original.id]);
    expect(await getKnowledgeDocument(owner, original.id)).toBeDefined();

    await linkThinkingDocument(owner, first.id, original.id);
    expect((await getThinkingWorkspace(owner, first.id)).relations.map(({ id }) => id)).toEqual([relation.id]);
    await unlinkThinkingRelation(owner, first.id, relation.id);
    await trashThinkingThought(owner, first.id, original.id);
    expect((await getThinkingWorkspace(owner, second.id)).thoughts).toEqual([]);
    expect(await getKnowledgeDocument(owner, original.id)).toBeUndefined();
    const history = await getThinkingDetail(owner, second.id, original.id);
    expect(history.document.deletedAt).toBeTruthy();
    expect(history.events.map(({ type }) => type)).toEqual(expect.arrayContaining(["project_unlinked", "original_trashed", "relation_unlinked"]));
    await restoreDocument(owner, original.id);
    expect((await getThinkingWorkspace(owner, second.id)).thoughts[0].id).toBe(original.id);
  });

  it("builds exact bounded text snapshots without cutting stored originals, and rejects stale or unavailable selections", async () => {
    const project = await makeProject();
    const long = "저장된 전체 본문\n".repeat(4_000);
    const thought = await createThinkingThought(owner, project.id, {
      kind: "note", title: "긴 원문", body: page("중간  공백", long),
    });
    const basis = { thoughtId: thought.id, revision: thought.revision };
    const detail = await getThinkingDetail(owner, project.id, thought.id);
    expect(detail.fullText).toBe(`중간  공백\n${long}`);
    expect(detail.document.body).toEqual(page("중간  공백", long));
    await expect(previewThinkingContext(owner, project.id, [{ ...basis, mode: "full" }])).rejects.toMatchObject({ code: "THINKING_CONTEXT_TOO_LARGE" });
    await expect(previewThinkingContext(owner, project.id, [{ ...basis, mode: "summary" }])).rejects.toMatchObject({ code: "THINKING_SUMMARY_REQUIRED" });
    await expect(previewThinkingContext(owner, project.id, [{ ...basis, mode: "excerpt", excerpt: "중간 공백" }])).rejects.toMatchObject({ code: "THINKING_EXCERPT_MISMATCH" });
    expect((await previewThinkingContext(owner, project.id, [{ ...basis, mode: "excerpt", excerpt: "중간  공백" }])).sources).toEqual([
      expect.objectContaining({ text: "중간  공백", originalLength: detail.fullText.length, mode: "excerpt" }),
    ]);

    const changed = await updateThinkingThought(owner, project.id, thought.id, { revision: thought.revision, summary: "직접 쓴 요약" });
    await expect(previewThinkingContext(owner, project.id, [{ ...basis, mode: "summary" }])).rejects.toMatchObject({ code: "THINKING_CONTEXT_STALE" });
    expect((await previewThinkingContext(owner, project.id, [{ ...basis, revision: changed.revision, mode: "summary" }])).sources[0].text).toBe("직접 쓴 요약");
    await trashThinkingThought(owner, project.id, thought.id);
    await expect(previewThinkingContext(owner, project.id, [{ ...basis, revision: changed.revision, mode: "summary" }])).rejects.toMatchObject({ code: "THINKING_CONTEXT_STALE" });
  });

  it("applies one selection exactly once across concurrent retries, preserving the original evidence and operational data", async () => {
    const { project, source, context, proposal } = await sourceProposal();
    const start = new Date("2026-11-06T00:00:00.000Z");
    const end = new Date("2026-11-06T04:00:00.000Z");
    const [series] = await getDb().insert(taskSeries).values({ userId: owner, title: "기존 반복", rrule: "FREQ=WEEKLY", startsAt: start }).returning();
    const [task] = await getDb().insert(tasks).values({ userId: owner, projectId: project.id, seriesId: series.id, title: "기존 작업", durationMinutes: 240 }).returning();
    const [calendar] = await getDb().insert(timeBlocks).values({ userId: owner, taskId: task.id, startsAt: start, endsAt: end }).returning();
    const [planning] = await getDb().insert(planningApplications).values({ userId: owner, requestId: randomUUID(), inputHash: "original", result: { timeBlockIds: [calendar.id] } }).returning();

    const input = { requestId: randomUUID(), thoughtKeys: ["decision", "question"], relationKeys: ["evidence", "questioning"] };
    const [first, concurrent] = await Promise.all([
      applyThinkingProposal(owner, project.id, proposal.id, input),
      applyThinkingProposal(owner, project.id, proposal.id, { ...input, thoughtKeys: [...input.thoughtKeys].reverse(), relationKeys: [...input.relationKeys].reverse() }),
    ]);
    expect(concurrent).toEqual(first);
    expect(first.thoughtIds).toHaveLength(2);
    expect(first.relationIds).toHaveLength(2);
    expect(await getDb().select().from(thinkingApplications).where(eq(thinkingApplications.proposalId, proposal.id))).toHaveLength(1);
    expect((await getThinkingWorkspace(owner, project.id)).thoughts).toHaveLength(3);
    const generated = await getThinkingDetail(owner, project.id, first.thoughtMap.decision);
    expect(generated.thought.decisionStatus).toBe("unconfirmed");
    expect(generated.sources.map(({ snapshot }) => snapshot)).toEqual(context.sources);
    expect(generated.events.map(({ type }) => type)).not.toContain("decision_confirmed");
    await expect(applyThinkingProposal(owner, project.id, proposal.id, { ...input, relationKeys: [] })).rejects.toMatchObject({ code: "THINKING_REQUEST_CONFLICT" });
    await expect(applyThinkingProposal(owner, project.id, proposal.id, { ...input, requestId: randomUUID() })).rejects.toMatchObject({ code: "THINKING_ALREADY_APPLIED" });
    const laterProposal = await newProposal(project.id, context, twoThoughts(source.id));
    await expect(applyThinkingProposal(owner, project.id, laterProposal.id, input)).rejects.toMatchObject({ code: "THINKING_REQUEST_CONFLICT" });
    await expect(applyThinkingProposal(other, project.id, proposal.id, input)).rejects.toMatchObject({ code: "THINKING_PROPOSAL_NOT_FOUND" });

    await trashThinkingThought(owner, project.id, source.id);
    expect(await applyThinkingProposal(owner, project.id, proposal.id, input)).toEqual(first);
    expect((await getThinkingProposal(owner, project.id, proposal.id)).application).toEqual(first);
    expect((await getThinkingDetail(owner, project.id, first.thoughtMap.decision)).sources.map(({ snapshot }) => snapshot)).toEqual(context.sources);
    expect(await getDb().select().from(projects).where(eq(projects.id, project.id))).toEqual([project]);
    expect(await getDb().select().from(tasks).where(eq(tasks.userId, owner))).toEqual([task]);
    expect(await getDb().select().from(taskSeries).where(eq(taskSeries.userId, owner))).toEqual([series]);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, owner))).toEqual([calendar]);
    expect(await getDb().select().from(planningApplications).where(eq(planningApplications.userId, owner))).toEqual([planning]);
  });

  it("lists stored proposals without their agent runs, limited to the owned project", async () => {
    const { project, source, context, proposal } = await sourceProposal();
    const otherProject = await makeProject();
    const applied = await getDb().transaction((tx) => saveThinkingProposal(tx, {
      userId: owner, projectId: project.id, runId: randomUUID(), context, payload: twoThoughts(source.id),
      now: new Date(Date.now() + 1_000),
    }));
    await applyThinkingProposal(owner, project.id, applied.id, { requestId: randomUUID(), thoughtKeys: ["question"], relationKeys: [] });
    expect(await listThinkingProposals(owner, project.id, { offset: 0, limit: 1 })).toEqual({
      proposals: [expect.objectContaining({ id: applied.id, status: "applied", thoughtCount: 2, relationCount: 2 })],
      hasMore: true,
    });
    expect(await listThinkingProposals(owner, project.id, { offset: 1, limit: 1 })).toEqual({
      proposals: [expect.objectContaining({ id: proposal.id, status: "pending" })],
      hasMore: false,
    });
    expect(await listThinkingProposals(owner, otherProject.id, { offset: 0, limit: 20 })).toEqual({ proposals: [], hasMore: false });
    await expect(listThinkingProposals(other, project.id, { offset: 0, limit: 20 })).rejects.toMatchObject({ code: "PROJECT_NOT_FOUND" });
  });

  it("requires relation dependencies and current source revisions before first application", async () => {
    const { project, source, context, proposal } = await sourceProposal();
    const before = await getThinkingWorkspace(owner, project.id);
    const input = { requestId: randomUUID(), thoughtKeys: ["question"], relationKeys: ["evidence"] };
    await expect(applyThinkingProposal(owner, project.id, proposal.id, input)).rejects.toMatchObject({ code: "THINKING_SELECTION_DEPENDENCY" });
    await expect(newProposal(project.id, context, twoThoughts(randomUUID()))).rejects.toMatchObject({ code: "THINKING_RELATION_ENDPOINT_INVALID" });
    expect(await getThinkingWorkspace(owner, project.id)).toEqual(before);

    const detail = await getThinkingDetail(owner, project.id, source.id);
    await updateDocument(owner, source.id, { body: page("근거 원문 변경"), baseUpdatedAt: detail.document.updatedAt });
    await expect(applyThinkingProposal(owner, project.id, proposal.id, { ...input, thoughtKeys: ["decision"] })).rejects.toMatchObject({ code: "THINKING_CONTEXT_STALE" });
    expect((await getThinkingWorkspace(owner, project.id)).thoughts.map(({ id }) => id)).toEqual([source.id]);
    expect((await getThinkingProposal(owner, project.id, proposal.id)).status).toBe("pending");
  });

  it("rolls back originals, links, relations, sources, and events when the last receipt insert fails", async () => {
    const { project, proposal } = await sourceProposal();
    const db = getDb();
    const snapshot = async () => Promise.all([
      db.select().from(documents).where(eq(documents.userId, owner)).orderBy(documents.id),
      db.select().from(thinkingThoughts).where(eq(thinkingThoughts.userId, owner)).orderBy(thinkingThoughts.documentId),
      db.select().from(thinkingProjectLinks).where(eq(thinkingProjectLinks.userId, owner)).orderBy(thinkingProjectLinks.id),
      db.select().from(thinkingRelations).where(eq(thinkingRelations.userId, owner)).orderBy(thinkingRelations.id),
      db.select().from(thinkingSources).where(eq(thinkingSources.userId, owner)).orderBy(thinkingSources.id),
      db.select().from(thinkingEvents).where(eq(thinkingEvents.userId, owner)).orderBy(thinkingEvents.id),
      db.select().from(thinkingApplications).where(eq(thinkingApplications.userId, owner)).orderBy(thinkingApplications.id),
      db.select().from(thinkingProposals).where(eq(thinkingProposals.id, proposal.id)),
    ]);
    const before = await snapshot();
    const input = { requestId: "0a8bd602-3845-4ef5-8f2c-0af4e5af33d0", thoughtKeys: ["decision", "question"], relationKeys: ["evidence", "questioning"] };
    await db.execute(sql`alter table thinking_applications add constraint thinking_test_fail_receipt check (request_id <> '0a8bd602-3845-4ef5-8f2c-0af4e5af33d0'::uuid)`);
    try {
      await expect(applyThinkingProposal(owner, project.id, proposal.id, input)).rejects.toMatchObject({ cause: { constraint: "thinking_test_fail_receipt" } });
      expect(await snapshot()).toEqual(before);
    } finally {
      await db.execute(sql`alter table thinking_applications drop constraint thinking_test_fail_receipt`);
    }
    expect((await applyThinkingProposal(owner, project.id, proposal.id, input)).thoughtIds).toHaveLength(2);
  });

  it("keeps user decision snapshots distinct from AI proposals and requires reconfirmation after original edits", async () => {
    const { project, proposal } = await sourceProposal();
    const result = await applyThinkingProposal(owner, project.id, proposal.id, { requestId: randomUUID(), thoughtKeys: ["decision"], relationKeys: [] });
    const id = result.thoughtMap.decision;
    await getDb().update(documents).set({
      updatedAt: sql`date_trunc('milliseconds', ${documents.updatedAt}) + interval '200 microseconds'`,
    }).where(eq(documents.id, id));
    const original = await getThinkingDetail(owner, project.id, id);
    const confirmed = await updateThinkingThought(owner, project.id, id, { revision: original.thought.revision, decisionStatus: "confirmed" });
    expect(confirmed).toMatchObject({ decisionStatus: "confirmed", decisionNeedsReview: false });
    const firstConfirmation = (await getThinkingDetail(owner, project.id, id)).events.find(({ type }) => type === "decision_confirmed");
    expect(firstConfirmation?.payload).toMatchObject({ body: original.document.body, basisRevision: original.thought.revision });

    // Backup snapshots carry the same original at JavaScript Date precision.
    await getDb().update(documents).set({ updatedAt: new Date(original.document.updatedAt) }).where(eq(documents.id, id));
    expect((await getThinkingDetail(owner, project.id, id)).thought).toMatchObject({
      revision: confirmed.revision, decisionStatus: "confirmed", decisionNeedsReview: false,
    });
    // Content changes still count even if the persisted timestamp is identical.
    await getDb().update(documents).set({ body: page("결정 문구 변경") }).where(eq(documents.id, id));
    const changed = await getThinkingDetail(owner, project.id, id);
    expect(changed.thought).toMatchObject({ decisionStatus: "unconfirmed", decisionNeedsReview: true });
    await expect(updateThinkingThought(owner, project.id, id, { revision: confirmed.revision, decisionStatus: "confirmed" })).rejects.toMatchObject({ code: "THOUGHT_CONFLICT" });
    const reconfirmed = await updateThinkingThought(owner, project.id, id, { revision: changed.thought.revision, decisionStatus: "confirmed" });
    expect(reconfirmed).toMatchObject({ decisionStatus: "confirmed", decisionNeedsReview: false });
    await updateThinkingThought(owner, project.id, id, { revision: reconfirmed.revision, decisionStatus: "unconfirmed" });
    const history = await getThinkingDetail(owner, project.id, id);
    expect(history.thought).toMatchObject({ decisionStatus: "unconfirmed", decisionNeedsReview: false });
    expect(history.events).toContainEqual(firstConfirmation);
    expect(history.events.filter(({ type }) => type === "decision_confirmed")).toHaveLength(2);
    expect(history.events.map(({ type }) => type)).toContain("decision_withdrawn");
  });
});
