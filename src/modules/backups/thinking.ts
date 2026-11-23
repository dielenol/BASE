import { eq } from "drizzle-orm";
import { z } from "zod";
import type { getDb } from "@/db/client";
import { thinkingApplications, thinkingEvents, thinkingProjectLinks, thinkingProposals, thinkingRelations, thinkingSources, thinkingThoughts } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { extractKnowledgeAssetIds } from "@/modules/knowledge/domain";
import { thinkingContextSchema, thinkingProposalPayloadSchema, thinkingSourceSnapshotSchema } from "@/modules/thinking/schemas";

export const thinkingBackupTables = { thinkingThoughts, thinkingProjectLinks, thinkingRelations, thinkingSources, thinkingEvents, thinkingProposals, thinkingApplications };
export const thinkingDatasetNames = Object.keys(thinkingBackupTables) as Array<keyof typeof thinkingBackupTables>;
type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Row = Record<string, unknown>;
type Data = Record<string, unknown[]>;

export async function snapshotThinkingBackup(db: Transaction, userId: string) {
  return {
    thinkingThoughts: await db.select().from(thinkingThoughts).where(eq(thinkingThoughts.userId, userId)),
    thinkingProjectLinks: await db.select().from(thinkingProjectLinks).where(eq(thinkingProjectLinks.userId, userId)),
    thinkingRelations: await db.select().from(thinkingRelations).where(eq(thinkingRelations.userId, userId)),
    thinkingSources: await db.select().from(thinkingSources).where(eq(thinkingSources.userId, userId)),
    thinkingEvents: await db.select().from(thinkingEvents).where(eq(thinkingEvents.userId, userId)),
    thinkingProposals: await db.select().from(thinkingProposals).where(eq(thinkingProposals.userId, userId)),
    thinkingApplications: await db.select().from(thinkingApplications).where(eq(thinkingApplications.userId, userId)),
  };
}

const instant = z.union([z.iso.datetime({ offset: true }), z.date()]);
const owned = { id: z.uuid(), userId: z.uuid(), createdAt: instant };
const timestamps = { createdAt: instant, updatedAt: instant };
const kind = z.enum(["note", "question", "evidence", "decision"]);
const rowSchemas = {
  thinkingThoughts: z.object({ documentId: z.uuid(), userId: z.uuid(), kind, summary: z.string().max(4000), decisionStatus: z.enum(["unconfirmed", "confirmed"]), confirmedDocumentRevision: z.string().nullable(), revision: z.number().int().positive(), ...timestamps }).strict(),
  thinkingProjectLinks: z.object({ ...owned, thoughtId: z.uuid(), projectId: z.uuid(), deletedAt: instant.nullable(), updatedAt: instant }).strict(),
  thinkingRelations: z.object({ ...owned, projectId: z.uuid(), fromThoughtId: z.uuid(), toThoughtId: z.uuid(), kind: z.enum(["related", "supports", "challenges", "extends", "questions"]), deletedAt: instant.nullable(), updatedAt: instant }).strict(),
  thinkingSources: z.object({ ...owned, thoughtId: z.uuid(), snapshot: thinkingSourceSnapshotSchema }).strict(),
  thinkingEvents: z.object({ ...owned, thoughtId: z.uuid().nullable(), projectId: z.uuid().nullable(), type: z.string().min(1).max(100), payload: z.record(z.string(), z.unknown()) }).strict(),
  thinkingProposals: z.object({ ...owned, projectId: z.uuid(), runId: z.uuid(), context: thinkingContextSchema, payload: thinkingProposalPayloadSchema, payloadHash: z.string().regex(/^[a-f0-9]{64}$/), status: z.enum(["pending", "applied"]) }).strict(),
  thinkingApplications: z.object({ ...owned, proposalId: z.uuid(), requestId: z.uuid(), selectionHash: z.string().regex(/^[a-f0-9]{64}$/), result: z.object({ thoughtIds: z.array(z.uuid()), relationIds: z.array(z.uuid()), thoughtMap: z.record(z.string(), z.uuid()) }).strict() }).strict(),
};

function invalid(message: string): never {
  throw new PublicHttpError(400, "INVALID_THINKING_BACKUP", message);
}
function rows(data: Data, name: string): Row[] {
  return (data[name] ?? []) as Row[];
}

export function validateThinkingBackup(data: Data) {
  const present = thinkingDatasetNames.filter((name) => Object.hasOwn(data, name));
  if (!present.length) return;
  if (present.length !== thinkingDatasetNames.length) invalid("생각 공간 백업 묶음이 일부 누락되었습니다.");
  for (const name of thinkingDatasetNames) {
    const parsed = z.array(rowSchemas[name]).safeParse(data[name]);
    if (!parsed.success) invalid(`생각 공간 백업 형식이 유효하지 않습니다: ${name}`);
    data[name] = parsed.data;
  }
  validateThinkingReferences(data);
}

function unique(records: Row[], fields: string[]) {
  const seen = new Set<string>();
  for (const row of records) {
    const key = fields.map((field) => row[field]).join(":");
    if (seen.has(key)) invalid("생각 공간 백업의 식별자 또는 연결이 중복되었습니다.");
    seen.add(key);
  }
}

function validateThinkingReferences(data: Data) {
  const thoughts = new Set(rows(data, "thinkingThoughts").map((row) => row.documentId));
  const documents = new Set(rows(data, "documents").map((row) => row.id));
  const projects = new Set(rows(data, "projects").map((row) => row.id));
  const proposals = new Set(rows(data, "thinkingProposals").map((row) => row.id));
  for (const name of thinkingDatasetNames) unique(rows(data, name), [name === "thinkingThoughts" ? "documentId" : "id"]);
  unique(rows(data, "thinkingProjectLinks"), ["userId", "thoughtId", "projectId"]);
  unique(rows(data, "thinkingRelations"), ["userId", "projectId", "fromThoughtId", "toThoughtId", "kind"]);
  unique(rows(data, "thinkingProposals"), ["runId"]);
  unique(rows(data, "thinkingApplications"), ["userId", "requestId"]);
  unique(rows(data, "thinkingApplications"), ["proposalId"]);
  for (const row of rows(data, "thinkingThoughts")) {
    if (!documents.has(row.documentId)) invalid("생각의 원문이 백업에 없습니다.");
    if (row.decisionStatus === "confirmed" && !row.confirmedDocumentRevision) invalid("확정된 결정의 기준 버전이 없습니다.");
  }
  for (const row of rows(data, "thinkingProjectLinks")) {
    if (!thoughts.has(row.thoughtId) || !projects.has(row.projectId)) invalid("생각의 프로젝트 연결 대상이 백업에 없습니다.");
  }
  for (const row of rows(data, "thinkingRelations")) {
    if (!projects.has(row.projectId) || !thoughts.has(row.fromThoughtId) || !thoughts.has(row.toThoughtId) || row.fromThoughtId === row.toThoughtId) invalid("생각 관계의 끝점이 유효하지 않습니다.");
  }
  for (const row of rows(data, "thinkingSources")) {
    if (!thoughts.has(row.thoughtId)) invalid("출처를 보관한 생각이 백업에 없습니다.");
  }
  for (const row of rows(data, "thinkingApplications")) {
    if (!proposals.has(row.proposalId)) invalid("생각 반영 이력의 제안이 백업에 없습니다.");
  }
  // Historical source snapshots intentionally remain readable after source deletion.
}

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, canonical(child)]));
  return value;
}

function assertUniqueRestoreKey(records: Row[], keyFor: (row: Row) => unknown, message: string) {
  const seen = new Set<unknown>();
  for (const row of records) {
    const key = keyFor(row);
    if (key === null || key === undefined) continue;
    if (seen.has(key)) invalid(message);
    seen.add(key);
  }
}

function renameBackupCollisions(
  data: Data,
  name: "areas" | "customEmojis" | "games" | "documents",
  protectedRows: Row[],
  field: "name" | "slug",
  maxLength?: number,
) {
  const keyFor = (row: Row, value = row[field]) => JSON.stringify([row.userId, value]);
  const records = rows(data, name);
  const reserved = new Set(records.map((row) => keyFor(row)));
  const currentIds = new Set(protectedRows.map((row) => row.id));
  const currentKeys = new Set(protectedRows.map((row) => keyFor(row)));
  const collisions = records
    .filter((row) => !currentIds.has(row.id) && currentKeys.has(keyFor(row)))
    .sort((left, right) => String(left.id).localeCompare(String(right.id)));

  const renamed = new Map<unknown, Row>();
  for (const row of collisions) {
    const id = String(row.id).slice(0, 8).toLowerCase();
    const original = String(row[field]);
    for (let attempt = 1; ; attempt++) {
      const sequence = attempt === 1 ? "" : `-${attempt}`;
      const suffix = name === "areas" ? ` (백업 ${id}${sequence})` : `-backup-${id}${sequence}`;
      const base = maxLength === undefined ? original : original.slice(0, maxLength - suffix.length)
        .replace(/[\uD800-\uDBFF]$/u, "").trimEnd();
      const value = base + suffix;
      const key = keyFor(row, value);
      if (reserved.has(key)) continue;
      reserved.add(key);
      renamed.set(row.id, { ...row, [field]: value });
      break;
    }
  }

  if (renamed.size) data[name] = records.map((row) => renamed.get(row.id) ?? row);
  assertUniqueRestoreKey(rows(data, name), (row) => keyFor(row), "백업의 영역 이름, 이모지 이름 또는 문서 주소가 중복되었습니다.");
  return renamed.size;
}

/**
 * A restore may rewind ordinary datasets, but cannot erase the current thinking
 * graph or its source/asset closure. Current rows (including tombstones) win.
 * Used by preview and commit, with the commit snapshot taken under table locks.
 */
export function preserveThinkingData(target: Data, current: Data) {
  const data: Data = { ...target };
  let conflicts = 0;
  let retainedRecords = 0;
  function mergeDataset(name: string, live: Row[], key = "id") {
    const merged = new Map(rows(target, name).map((row) => [row[key], row]));
    for (const row of live) {
      const saved = merged.get(row[key]);
      if (saved && JSON.stringify(canonical(saved)) !== JSON.stringify(canonical(row))) conflicts++;
      merged.set(row[key], row);
    }
    data[name] = [...merged.values()];
  }

  for (const name of thinkingDatasetNames) {
    const live = rows(current, name);
    mergeDataset(name, live, name === "thinkingThoughts" ? "documentId" : "id");
    retainedRecords += live.length;
  }
  const docIds = new Set(rows(data, "thinkingThoughts").map((row) => String(row.documentId)));
  const projectIds = new Set(rows(current, "thinkingProjectLinks").map((row) => String(row.projectId)));
  for (const proposal of rows(current, "thinkingProposals")) {
    projectIds.add(String(proposal.projectId));
    const context = proposal.context as { sources: Array<{ thoughtId: string }> };
    for (const source of context.sources) docIds.add(source.thoughtId);
  }
  for (const source of rows(current, "thinkingSources")) docIds.add((source.snapshot as { thoughtId: string }).thoughtId);
  const liveDocuments = new Map(rows(current, "documents").map((row) => [String(row.id), row]));
  const gameIds = new Set<string>();
  // Preserve the parent chain and each notebook's home without copying an entire notebook.
  const pending = [...docIds];
  for (let i = 0; i < pending.length; i++) {
    const doc = liveDocuments.get(pending[i]);
    if (!doc) continue;
    if (typeof doc.gameId === "string") gameIds.add(doc.gameId);
    if (typeof doc.parentId === "string" && !docIds.has(doc.parentId)) {
      docIds.add(doc.parentId); pending.push(doc.parentId);
    }
  }
  for (const doc of liveDocuments.values()) if (doc.isHome && gameIds.has(String(doc.gameId))) docIds.add(String(doc.id));
  const protectedDocs = [...liveDocuments.values()].filter((row) => docIds.has(String(row.id)));
  const protectedProjects = rows(current, "projects").filter((row) => projectIds.has(String(row.id)));
  const protectedGames = rows(current, "games").filter((row) => gameIds.has(String(row.id)));
  const areaIds = new Set(protectedProjects.map((row) => row.areaId));
  const assets = new Set<string>();
  for (const row of [...protectedDocs, ...protectedGames]) {
    for (const field of ["iconAssetId", "coverAssetId"]) if (typeof row[field] === "string") assets.add(row[field]);
    for (const id of extractKnowledgeAssetIds(row.body ?? {})) assets.add(id);
  }
  // Decision snapshots can retain an attachment after it was removed from the live document.
  for (const name of ["thinkingEvents", "thinkingSources", "thinkingProposals"]) {
    for (const row of rows(current, name)) for (const id of extractKnowledgeAssetIds(row)) assets.add(id);
  }
  const protectedSets = {
    documents: protectedDocs,
    projects: protectedProjects,
    games: protectedGames,
    areas: rows(current, "areas").filter((row) => areaIds.has(row.id)),
    blobAssets: rows(current, "blobAssets").filter((row) => assets.has(String(row.id))),
    customEmojis: rows(current, "customEmojis").filter((row) => assets.has(String(row.assetId))),
  };
  for (const [name, live] of Object.entries(protectedSets)) {
    mergeDataset(name, live);
  }
  // These keys describe storage or a unique role, so renaming them would
  // change what the original record points to or how its notebook works.
  assertUniqueRestoreKey(rows(data, "customEmojis"), (row) => row.assetId, "같은 이미지 자산을 사용하는 이모지 기록이 두 개라 함께 복원할 수 없습니다.");
  assertUniqueRestoreKey(rows(data, "blobAssets"), (row) => row.pathname, "같은 저장 경로를 사용하는 첨부 기록이 두 개라 함께 복원할 수 없습니다.");
  assertUniqueRestoreKey(rows(data, "documents"), (row) => row.isHome === true ? row.gameId : null, "같은 노트북에 서로 다른 홈 문서가 있어 함께 복원할 수 없습니다.");
  const renamedRecords = renameBackupCollisions(data, "areas", protectedSets.areas, "name", 80)
    + renameBackupCollisions(data, "customEmojis", protectedSets.customEmojis, "name", 32)
    + renameBackupCollisions(data, "games", protectedSets.games, "slug")
    + renameBackupCollisions(data, "documents", protectedSets.documents, "slug");
  validateThinkingReferences(data);
  return { data, preservation: { thoughts: rows(current, "thinkingThoughts").length, documents: protectedDocs.length, records: retainedRecords, conflicts, renamedRecords } };
}
