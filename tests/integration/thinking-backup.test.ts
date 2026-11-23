import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { areas, blobAssets, customEmojis, documents, games, projects, thinkingApplications, thinkingEvents, thinkingProjectLinks, thinkingProposals, thinkingSources, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup } from "@/modules/backups/service";
import { thinkingDatasetNames } from "@/modules/backups/thinking";
import { isKnowledgeAssetReferenced, listKnowledgeAssetCleanupCandidates } from "@/modules/knowledge/assets";
import { createDocument, createGame, updateDocument } from "@/modules/knowledge/repository";
import { previewThinkingContext } from "@/modules/thinking/context";
import { applyThinkingProposal, saveThinkingProposal } from "@/modules/thinking/proposals";
import { createThinkingThought, getThinkingDetail, getThinkingWorkspace, linkThinkingDocument, unlinkThinkingThought, updateThinkingThought } from "@/modules/thinking/repository";

let owner: string;
beforeAll(async () => {
  const [row] = await getDb().insert(users).values({ email: `thinking-backup-${randomUUID()}@life-os.local` }).returning();
  owner = row.id;
});
afterAll(async () => {
  if (owner) await getDb().delete(users).where(eq(users.id, owner));
  await getPool().end();
});
const body = (text: string) => ({ version: 1, blocks: [{ type: "paragraph", content: text }] });
async function capture() {
  return JSON.parse(JSON.stringify(await buildBackupEnvelope(owner))) as { data: Record<string, unknown[]> };
}
function encrypt(snapshot: unknown) { return encryptSecret(JSON.stringify(snapshot), "BACKUP_ENCRYPTION_KEY"); }
async function restore(snapshot: unknown) {
  const ciphertext = encrypt(snapshot);
  const preview = await previewBackupRestore(owner, ciphertext);
  await restoreEncryptedBackup(owner, ciphertext, preview.sha256, preview.currentRevision);
  return preview;
}
async function project(name: string) {
  const [row] = await getDb().insert(projects).values({ userId: owner, name }).returning();
  return row;
}

async function emojiAsset() {
  const id = randomUUID();
  await getDb().insert(blobAssets).values({
    id, userId: owner, pathname: `knowledge/${owner}/${id}/emoji.png`,
    downloadUrl: `https://fixture.invalid/${id}.png`, contentType: "image/png", size: 12,
  });
  return id;
}

function emojiBody(name: string, assetId: string) {
  return {
    version: 1,
    blocks: [{ type: "paragraph", content: [{ type: "customEmoji", props: { name, assetId } }] }],
  };
}

describe("thinking backup preservation", () => {
  it("keeps post-backup originals, project membership, source snapshots, events and receipts through a legacy restore", async () => {
    const old = await capture();
    for (const key of thinkingDatasetNames) delete old.data[key];
    const p = await project("백업 이후 프로젝트");
    const thought = await createThinkingThought(owner, p.id, { title: "원문", kind: "evidence", body: body("전체 원문을 보존한다."), summary: "보존" });
    const context = await previewThinkingContext(owner, p.id, [{ thoughtId: thought.id, revision: thought.revision, mode: "full" }]);
    const proposal = await getDb().transaction((tx) => saveThinkingProposal(tx, {
      userId: owner, projectId: p.id, runId: randomUUID(), context,
      payload: { thoughts: [{ key: "idea", title: "제안", kind: "decision", content: "검토할 결정", summary: "검토" }], relations: [{ key: "edge", from: thought.id, to: "idea", kind: "supports" }] },
    }));
    const selection = { requestId: randomUUID(), thoughtKeys: ["idea"], relationKeys: ["edge"] };
    const applied = await applyThinkingProposal(owner, p.id, proposal.id, selection);
    const before = await capture();
    const preview = await restore(old);
    expect(preview.thinkingPreservation.thoughts).toBeGreaterThanOrEqual(2);
    expect(preview.changes.thinkingThoughts.delete).toBe(0);
    expect((await getThinkingDetail(owner, p.id, thought.id)).fullText).toBe("전체 원문을 보존한다.");
    for (const key of thinkingDatasetNames) {
      const afterRows = (await capture()).data[key];
      expect(afterRows).toEqual(expect.arrayContaining(before.data[key]));
    }
    expect(await applyThinkingProposal(owner, p.id, proposal.id, selection)).toEqual(applied);
    expect((await getDb().select().from(thinkingApplications).where(eq(thinkingApplications.proposalId, proposal.id)))).toHaveLength(1);
    expect((await getDb().select().from(thinkingSources).where(eq(thinkingSources.thoughtId, applied.thoughtIds[0])))[0].snapshot.text).toBe("전체 원문을 보존한다.");
  });

  it("does not rewind edited bodies, confirmed decisions or unlink tombstones with a modern older backup", async () => {
    const p = await project("공유 원문 첫 프로젝트");
    const q = await project("공유 원문 둘째 프로젝트");
    const thought = await createThinkingThought(owner, p.id, { title: "초기 원문", kind: "decision", body: body("초기 내용") });
    await linkThinkingDocument(owner, q.id, thought.id);
    const old = await capture();
    const detail = await getThinkingDetail(owner, p.id, thought.id);
    await updateDocument(owner, thought.id, { title: "변경한 원문", body: body("백업 뒤 작성한 내용을 남긴다."), baseUpdatedAt: detail.document.updatedAt });
    const edited = await getThinkingDetail(owner, p.id, thought.id);
    await updateThinkingThought(owner, p.id, thought.id, { revision: edited.thought.revision, decisionStatus: "confirmed" });
    await unlinkThinkingThought(owner, q.id, thought.id);
    const preview = await restore(old);
    expect(preview.thinkingPreservation.conflicts).toBe(3);
    const after = await getThinkingDetail(owner, p.id, thought.id);
    expect(after.thought).toMatchObject({ title: "변경한 원문", decisionStatus: "confirmed" });
    expect(after.fullText).toBe("백업 뒤 작성한 내용을 남긴다.");
    expect((await getThinkingWorkspace(owner, q.id)).thoughts).toHaveLength(0);
    expect((await getDb().select().from(thinkingProjectLinks).where(eq(thinkingProjectLinks.thoughtId, thought.id))).find((link) => link.projectId === q.id)?.deletedAt).not.toBeNull();
  });

  it("keeps both versions of colliding names and slugs with their original IDs and assets", async () => {
    const db = getDb();
    const areaName = "분".repeat(80);
    const emojiName = "proof".padEnd(32, "x");
    const oldAsset = await emojiAsset();
    const [oldEmoji] = await db.insert(customEmojis).values({ userId: owner, name: emojiName, assetId: oldAsset }).returning();
    const firstSuffix = `-backup-${oldEmoji.id.slice(0, 8)}`;
    const reservedName = emojiName.slice(0, 32 - firstSuffix.length) + firstSuffix;
    const [reservedEmoji] = await db.insert(customEmojis).values({ userId: owner, name: reservedName, assetId: await emojiAsset() }).returning();
    const [oldArea] = await db.insert(areas).values({ userId: owner, name: areaName }).returning();
    const [oldProject] = await db.insert(projects).values({ userId: owner, name: "백업 영역 프로젝트", areaId: oldArea.id }).returning();
    const oldGame = await createGame(owner, { name: "백업 이름 충돌 노트북" });
    const oldDoc = await createDocument(owner, { title: "백업 이모지 문서", gameId: oldGame.id, body: emojiBody(emojiName, oldAsset) });
    const snapshot = await capture();

    await db.delete(customEmojis).where(eq(customEmojis.id, oldEmoji.id));
    await db.update(areas).set({ name: "이전 영역 이름 변경" }).where(eq(areas.id, oldArea.id));
    await db.update(games).set({ slug: `archived-${oldGame.id}` }).where(eq(games.id, oldGame.id));
    await db.update(documents).set({ slug: `archived-${oldDoc.id}` }).where(eq(documents.id, oldDoc.id));
    const liveAsset = await emojiAsset();
    const [liveEmoji] = await db.insert(customEmojis).values({ userId: owner, name: emojiName, assetId: liveAsset }).returning();
    const [liveArea] = await db.insert(areas).values({ userId: owner, name: areaName }).returning();
    const [liveProject] = await db.insert(projects).values({ userId: owner, name: "현재 영역 프로젝트", areaId: liveArea.id }).returning();
    const liveGame = await createGame(owner, { name: oldGame.name });
    expect(liveGame.slug).toBe(oldGame.slug);
    const liveDoc = await createDocument(owner, { title: "현재 이모지 문서", gameId: liveGame.id, body: emojiBody(emojiName, liveAsset) });
    await db.update(documents).set({ slug: oldDoc.slug }).where(eq(documents.id, liveDoc.id));
    await linkThinkingDocument(owner, liveProject.id, liveDoc.id);

    const preview = await restore(snapshot);
    expect(preview.thinkingPreservation.renamedRecords).toBe(4);
    const [keptOldArea] = await db.select().from(areas).where(eq(areas.id, oldArea.id));
    const areaSuffix = ` (백업 ${oldArea.id.slice(0, 8)})`;
    expect(keptOldArea.name).toBe(areaName.slice(0, 80 - areaSuffix.length) + areaSuffix);
    expect((await db.select().from(areas).where(eq(areas.id, liveArea.id)))[0].name).toBe(areaName);
    for (const p of [oldProject, liveProject]) {
      expect((await db.select().from(projects).where(eq(projects.id, p.id)))[0].areaId).toBe(p.areaId);
    }
    const restoredEmojis = await db.select().from(customEmojis).where(inArray(customEmojis.id, [oldEmoji.id, liveEmoji.id, reservedEmoji.id]));
    const fallbackSuffix = firstSuffix + "-2";
    expect(restoredEmojis).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: oldEmoji.id, name: emojiName.slice(0, 32 - fallbackSuffix.length) + fallbackSuffix, assetId: oldAsset }),
      expect.objectContaining({ id: liveEmoji.id, name: emojiName, assetId: liveAsset }),
      expect.objectContaining({ id: reservedEmoji.id, name: reservedName }),
    ]));
    expect(await db.select().from(blobAssets).where(inArray(blobAssets.id, [oldAsset, liveAsset]))).toHaveLength(2);
    expect((await db.select().from(games).where(eq(games.id, oldGame.id)))[0].slug).toBe(`${oldGame.slug}-backup-${oldGame.id.slice(0, 8)}`);
    expect((await db.select().from(games).where(eq(games.id, liveGame.id)))[0].slug).toBe(oldGame.slug);
    const [restoredOldDoc] = await db.select().from(documents).where(eq(documents.id, oldDoc.id));
    expect(restoredOldDoc).toMatchObject({
      slug: `${oldDoc.slug}-backup-${oldDoc.id.slice(0, 8)}`, gameId: oldGame.id, body: emojiBody(emojiName, oldAsset),
    });
    const [restoredLiveDoc] = await db.select().from(documents).where(eq(documents.id, liveDoc.id));
    expect(restoredLiveDoc.slug).toBe(oldDoc.slug);
    expect((await getThinkingDetail(owner, liveProject.id, liveDoc.id)).document.body).toEqual(emojiBody(emojiName, liveAsset));
  });

  it("rejects a preview when two distinct emoji records share one asset", async () => {
    const db = getDb();
    const assetId = await emojiAsset();
    const [original] = await db.insert(customEmojis).values({ userId: owner, name: "asset-shared-old", assetId }).returning();
    const snapshot = await capture();
    await db.delete(customEmojis).where(eq(customEmojis.id, original.id));
    const [live] = await db.insert(customEmojis).values({ userId: owner, name: "asset-shared-live", assetId }).returning();
    const p = await project("이모지 자산 충돌");
    await createThinkingThought(owner, p.id, { title: "현재 자산을 참조하는 원문", kind: "note", body: emojiBody(live.name, assetId) });
    await expect(previewBackupRestore(owner, encrypt(snapshot))).rejects.toMatchObject({
      code: "INVALID_THINKING_BACKUP", message: expect.stringContaining("같은 이미지 자산"),
    });
    expect((await db.select().from(customEmojis).where(eq(customEmojis.assetId, assetId)))[0]).toMatchObject({ id: live.id, name: live.name });
  });

  it("preserves notebook ancestors and history-only attachments, including cleanup protection", async () => {
    const old = await capture();
    const p = await project("첨부 원문 프로젝트");
    const notebook = await createGame(owner, { name: `보존 노트북 ${randomUUID()}` });
    const parent = await createDocument(owner, { title: "원문 부모", gameId: notebook.id, parentId: notebook.homeDocumentId, body: body("부모") });
    const doc = await createDocument(owner, { title: "연결한 노트", gameId: notebook.id, parentId: parent.id, body: body("원문") });
    await linkThinkingDocument(owner, p.id, doc.id);
    const assetId = randomUUID();
    await getDb().insert(blobAssets).values({ id: assetId, userId: owner, pathname: `knowledge/${owner}/${assetId}/proof.png`, downloadUrl: `https://fixture.invalid/${assetId}.png`, contentType: "image/png", size: 12, createdAt: new Date("2026-01-01") });
    await getDb().insert(thinkingEvents).values({ userId: owner, thoughtId: doc.id, projectId: p.id, type: "decision_confirmed", payload: { body: { version: 1, blocks: [{ type: "image", props: { url: `/api/v1/knowledge/assets/${assetId}` } }] } } });
    expect(await isKnowledgeAssetReferenced(owner, assetId)).toBe(true);
    expect((await listKnowledgeAssetCleanupCandidates({ olderThan: new Date() })).some(({ id }) => id === assetId)).toBe(false);
    await restore(old);
    expect((await getDb().select().from(documents).where(eq(documents.id, doc.id)))[0]).toMatchObject({ parentId: parent.id, gameId: notebook.id });
    expect((await getDb().select().from(documents).where(eq(documents.id, parent.id)))[0].parentId).toBe(notebook.homeDocumentId);
    expect(await getDb().select().from(blobAssets).where(eq(blobAssets.id, assetId))).toHaveLength(1);
  });

  it("restores an exported thinking graph when that graph is absent locally", async () => {
    const p = await project("내보낸 생각 복구");
    const thought = await createThinkingThought(owner, p.id, { title: "복구할 원문", kind: "note", body: body("복구") });
    const exported = await capture();
    await getDb().delete(documents).where(eq(documents.id, thought.id));
    await restore(exported);
    expect((await getThinkingDetail(owner, p.id, thought.id)).fullText).toBe("복구");
  });

  it("rejects a stale preview after a new source/history write and rejects incomplete thinking datasets", async () => {
    const snapshot = await capture();
    const ciphertext = encrypt(snapshot);
    const preview = await previewBackupRestore(owner, ciphertext);
    const [event] = await getDb().insert(thinkingEvents).values({ userId: owner, type: "restore_test", payload: { note: "미리보기 이후 기록" } }).returning();
    await expect(restoreEncryptedBackup(owner, ciphertext, preview.sha256, preview.currentRevision)).rejects.toMatchObject({ code: "BACKUP_PREVIEW_STALE" });
    expect(await getDb().select().from(thinkingEvents).where(eq(thinkingEvents.id, event.id))).toHaveLength(1);
    delete snapshot.data.thinkingSources;
    await expect(previewBackupRestore(owner, encrypt(snapshot))).rejects.toMatchObject({ code: "INVALID_THINKING_BACKUP" });
  });

  it("keeps applied proposals independently of their original AI run", async () => {
    const saved = await getDb().select().from(thinkingProposals).where(eq(thinkingProposals.userId, owner));
    expect(saved.some((row) => row.status === "applied")).toBe(true);
    const snapshot = await capture();
    await restore(snapshot);
    expect(await getDb().select().from(thinkingProposals).where(eq(thinkingProposals.userId, owner))).toEqual(saved);
  });
});
