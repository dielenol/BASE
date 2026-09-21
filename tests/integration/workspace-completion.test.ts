import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { backups, documents, games, knowledgeFavorites, knowledgeLinks, projects, sideProjects, tasks, users } from "@/db/schema";
import { encryptSecret, sha256 } from "@/lib/crypto";
import { downloadEncryptedBackup } from "@/modules/backups/download";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup } from "@/modules/backups/service";
import { importKnowledgeFavorites, listKnowledgeFavorites, setKnowledgeFavorite } from "@/modules/knowledge/favorites";
import { addKnowledgeLink, getKnowledgeLinks, removeKnowledgeLink } from "@/modules/knowledge/links";
import { searchWorkspace } from "@/modules/search/repository";
import { createSideProject, deleteSideProject, updateSideProject } from "@/modules/tools/repository";

const { getBlob } = vi.hoisted(() => ({ getBlob: vi.fn() }));
vi.mock("@vercel/blob", () => ({ get: getBlob, put: vi.fn() }));
vi.mock("@learning/lib/content/registry", () => {
  const lesson = { metadata: { slug: "web-request-response", title: "웹 요청과 응답" } };
  return { lessons: [lesson], getLessonBySlug: (slug: string) => slug === lesson.metadata.slug ? lesson : undefined };
});

let ownerId: string;
let otherId: string;
beforeAll(async () => {
  const rows = await getDb().insert(users).values([
    { email: `workspace-owner-${randomUUID()}@life-os.local` },
    { email: `workspace-other-${randomUUID()}@life-os.local` },
  ]).returning();
  [ownerId, otherId] = rows.map((row) => row.id);
});
afterAll(async () => { await getDb().delete(users).where(inArray(users.id, [ownerId, otherId])); await getPool().end(); });

async function document(userId: string, title: string, gameId?: string) {
  const [row] = await getDb().insert(documents).values({ userId, title, slug: randomUUID(), gameId }).returning();
  return row;
}

describe("workspace completion", () => {
  it("preserves favorites across notebooks, filters legacy foreign IDs, and rejects foreign writes", async () => {
    const [game] = await getDb().insert(games).values({ userId: ownerId, name: "노트북", slug: randomUUID() }).returning();
    const general = await document(ownerId, "일반 즐겨찾기");
    const gameDoc = await document(ownerId, "게임 즐겨찾기", game.id);
    const foreign = await document(otherId, "다른 계정 문서");
    await importKnowledgeFavorites(ownerId, [general.id, foreign.id]);
    await setKnowledgeFavorite(ownerId, gameDoc.id, true);
    expect(new Set(await listKnowledgeFavorites(ownerId))).toEqual(new Set([general.id, gameDoc.id]));
    await setKnowledgeFavorite(ownerId, gameDoc.id, false);
    expect(await listKnowledgeFavorites(ownerId)).toEqual([general.id]);
    await expect(setKnowledgeFavorite(otherId, general.id, true)).rejects.toMatchObject({ status: 404 });
    await getDb().update(documents).set({ deletedAt: new Date() }).where(eq(documents.id, general.id));
    expect(await listKnowledgeFavorites(ownerId)).toEqual([]);
  });

  it("links projects and lessons in both directions with duplicate and ownership protection", async () => {
    const doc = await document(ownerId, "연결 문서");
    const [project] = await getDb().insert(projects).values({ userId: ownerId, name: "연결 프로젝트" }).returning();
    const input = { documentId: doc.id, target: { entityType: "project" as const, entityId: project.id } };
    await Promise.all([addKnowledgeLink(ownerId, input), addKnowledgeLink(ownerId, input)]);
    await addKnowledgeLink(ownerId, { documentId: doc.id, target: { entityType: "lesson", entityId: "web-request-response" } });
    expect((await getKnowledgeLinks(ownerId, { entityType: "project", entityId: project.id })).links).toHaveLength(1);
    const backLinks = (await getKnowledgeLinks(ownerId, { entityType: "document", entityId: doc.id })).links;
    expect(backLinks.map((link) => link.href)).toEqual([`/projects/${project.id}`, "/learning/learn/web-request-response"]);
    await expect(addKnowledgeLink(otherId, input)).rejects.toMatchObject({ status: 404 });
    await expect(addKnowledgeLink(ownerId, { documentId: doc.id, target: { entityType: "lesson", entityId: "missing-lesson" } })).rejects.toMatchObject({ status: 404 });
    await expect(removeKnowledgeLink(otherId, backLinks[0].id)).rejects.toMatchObject({ status: 404 });
    await removeKnowledgeLink(ownerId, backLinks[0].id);
    expect((await getKnowledgeLinks(ownerId, { entityType: "project", entityId: project.id })).links).toEqual([]);
  });

  it("searches all owned content, treats wildcards literally and excludes trash and archived notebooks", async () => {
    const title = `검증100%_${randomUUID()}`;
    const doc = await document(ownerId, title);
    const [task] = await getDb().insert(tasks).values({ userId: ownerId, title, status: "done" }).returning();
    const [project] = await getDb().insert(projects).values({ userId: ownerId, name: title }).returning();
    await document(otherId, title);
    const trashed = await document(ownerId, title);
    await getDb().update(documents).set({ deletedAt: new Date() }).where(eq(documents.id, trashed.id));
    const [game] = await getDb().insert(games).values({ userId: ownerId, name: title, slug: randomUUID(), archivedAt: new Date() }).returning();
    await document(ownerId, title, game.id);
    const results = await searchWorkspace(ownerId, title);
    expect(new Set(results.map((row) => row.id))).toEqual(new Set([doc.id, task.id, project.id]));
    expect(results.find((row) => row.id === task.id)?.href).toBe(`/tasks?taskId=${task.id}`);
    expect(await searchWorkspace(otherId, title)).toHaveLength(1);
    expect(await searchWorkspace(ownerId, "")).toEqual([]);
  });

  it("edits the catalog with stale-write, user and built-in toolbox protection", async () => {
    const input = { name: "로컬 앱", url: "http://localhost:3000", kind: "개발", isLocalOnly: true };
    const project = await createSideProject(ownerId, input);
    const updated = await updateSideProject(ownerId, project.id, { ...input, name: "수정한 앱", baseUpdatedAt: project.updatedAt.toISOString() });
    await expect(updateSideProject(ownerId, project.id, { ...input, baseUpdatedAt: project.updatedAt.toISOString() })).rejects.toMatchObject({ status: 409 });
    await expect(deleteSideProject(otherId, project.id, updated.updatedAt.toISOString())).rejects.toMatchObject({ status: 409 });
    const [toolbox] = await getDb().insert(sideProjects).values({ userId: ownerId, name: "Toolbox", slug: "toolbox" }).returning();
    await expect(deleteSideProject(ownerId, toolbox.id, toolbox.updatedAt.toISOString())).rejects.toMatchObject({ status: 409 });
    await deleteSideProject(ownerId, project.id, updated.updatedAt.toISOString());
  });

  it("round-trips preferences and links, and preserves compatible links from older backups", async () => {
    const doc = await document(ownerId, "복구 즐겨찾기");
    await setKnowledgeFavorite(ownerId, doc.id, true);
    await addKnowledgeLink(ownerId, { documentId: doc.id, target: { entityType: "lesson", entityId: "web-request-response" } });
    await getDb().update(users).set({ dayStartTime: "10:00", dayEndTime: "22:30" }).where(eq(users.id, ownerId));
    const envelope = await buildBackupEnvelope(ownerId);
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
    await getDb().delete(knowledgeFavorites).where(eq(knowledgeFavorites.userId, ownerId));
    await getDb().delete(knowledgeLinks).where(eq(knowledgeLinks.userId, ownerId));
    await getDb().update(users).set({ dayStartTime: "08:00", dayEndTime: "20:00" }).where(eq(users.id, ownerId));
    const preview = await previewBackupRestore(ownerId, ciphertext);
    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);
    expect(await listKnowledgeFavorites(ownerId)).toContain(doc.id);
    expect((await getKnowledgeLinks(ownerId, { entityType: "document", entityId: doc.id })).links).toHaveLength(1);
    expect((await getDb().select().from(users).where(eq(users.id, ownerId)))[0]).toMatchObject({ dayStartTime: "10:00", dayEndTime: "22:30" });
    const legacy = JSON.parse(JSON.stringify(envelope));
    delete legacy.dayWindow; delete legacy.data.knowledgeFavorites; delete legacy.data.knowledgeLinks;
    const oldCiphertext = encryptSecret(JSON.stringify(legacy), "BACKUP_ENCRYPTION_KEY");
    await restoreEncryptedBackup(ownerId, oldCiphertext, sha256(oldCiphertext));
    expect(await listKnowledgeFavorites(ownerId)).toContain(doc.id);
    expect((await getKnowledgeLinks(ownerId, { entityType: "document", entityId: doc.id })).links).toHaveLength(1);
  });

  it("downloads only owned backups and rejects corrupted ciphertext", async () => {
    const ciphertext = "encrypted-content";
    const [backup] = await getDb().insert(backups).values({ userId: ownerId, pathname: `backups/${ownerId}/test.enc`, sha256: sha256(ciphertext), byteLength: ciphertext.length, recordCounts: {} }).returning();
    getBlob.mockResolvedValueOnce({ statusCode: 200, stream: new Response(ciphertext).body });
    expect(await downloadEncryptedBackup(ownerId, backup.id)).toMatchObject({ ciphertext, filename: expect.stringMatching(/\.json\.enc$/) });
    await expect(downloadEncryptedBackup(otherId, backup.id)).rejects.toMatchObject({ status: 404 });
    expect(getBlob).toHaveBeenCalledTimes(1);
    getBlob.mockResolvedValueOnce({ statusCode: 200, stream: new Response("corrupted").body });
    await expect(downloadEncryptedBackup(ownerId, backup.id)).rejects.toMatchObject({ status: 409 });
    expect(await getDb().select().from(backups).where(and(eq(backups.id, backup.id), eq(backups.userId, ownerId)))).toHaveLength(1);
  });
});
