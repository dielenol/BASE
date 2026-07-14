import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { collectionRecords, collections, documents, users } from "@/db/schema";
import type { NotionPreview } from "@/modules/knowledge/notion";
import {
  archiveGame,
  claimNotionImport,
  commitNotionImport,
  createGame,
  createNotionPreview,
  getKnowledgeCollection,
  getKnowledgeDocument,
  getKnowledgeGame,
  getNotionChangeSummary,
  listKnowledge,
  updateGame,
} from "@/modules/knowledge/repository";

let ownerId: string;
let strangerId: string;

beforeAll(async () => {
  const rows = await getDb()
    .insert(users)
    .values([
      { email: `knowledge-owner-${randomUUID()}@life-os.local` },
      { email: `knowledge-stranger-${randomUUID()}@life-os.local` },
    ])
    .returning();
  ownerId = rows[0].id;
  strangerId = rows[1].id;
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, ownerId));
  await getDb().delete(users).where(eq(users.id, strangerId));
  await getPool().end();
});

describe("knowledge persistence", () => {
  it("searches document bodies and collection records without leaking ownership", async () => {
    const game = await createGame(ownerId, { name: "통합 지식 게임", description: "테스트" });
    const [document] = await getDb()
      .insert(documents)
      .values({
        userId: ownerId,
        gameId: game.id,
        title: "공략 문서",
        slug: `guide-${randomUUID()}`,
        status: "published",
        plainText: "문서전용검색어",
      })
      .returning();
    const [collection] = await getDb()
      .insert(collections)
      .values({ userId: ownerId, gameId: game.id, name: "아이템", schema: { 등급: "select" } })
      .returning();
    await getDb().insert(collectionRecords).values({
      userId: ownerId,
      collectionId: collection.id,
      title: "검",
      values: { 등급: "레코드전용검색어" },
    });

    expect((await listKnowledge(ownerId, { query: "문서전용검색어" })).documents).toHaveLength(1);
    expect((await listKnowledge(ownerId, { query: "레코드전용검색어" })).collections).toHaveLength(1);
    expect(await getKnowledgeDocument(ownerId, document.id)).toMatchObject({ id: document.id });
    expect(await getKnowledgeDocument(strangerId, document.id)).toBeUndefined();
    expect(await getKnowledgeCollection(ownerId, collection.id, { sort: "등급" })).toMatchObject({
      collection: { id: collection.id },
      records: [expect.objectContaining({ title: "검" })],
    });
    expect(await getKnowledgeCollection(strangerId, collection.id)).toBeUndefined();

    expect(await updateGame(ownerId, game.id, { name: "수정된 게임" })).toMatchObject({ name: "수정된 게임" });
    await archiveGame(ownerId, game.id);
    expect(await getKnowledgeGame(ownerId, game.id)).toBeUndefined();
  });

  it("previews stable Notion document, collection and record changes", async () => {
    const game = await createGame(ownerId, { name: `Diff ${randomUUID()}` });
    const sourcePageId = "1715a35c-f10a-8016-99f9-f725d2c18cf5";
    await getDb().insert(documents).values({
      userId: ownerId,
      gameId: game.id,
      title: "이전 제목",
      slug: `old-title-${sourcePageId.slice(0, 8)}`,
      status: "published",
      plainText: "이전 본문",
      sourceType: "notion",
      sourceUrl: "https://app.notion.com/p/1715a35cf10a801699f9f725d2c18cf5",
    });
    const [collection] = await getDb()
      .insert(collections)
      .values({
        userId: ownerId,
        gameId: game.id,
        name: "장비",
        schema: { 등급: "select", notionSourceId: "source-1", notionPageId: sourcePageId },
      })
      .returning();
    await getDb().insert(collectionRecords).values([
      { userId: ownerId, collectionId: collection.id, title: "기존", values: { 등급: "A" }, sourceId: "record-1" },
      { userId: ownerId, collectionId: collection.id, title: "삭제", values: {}, sourceId: "record-gone" },
    ]);
    const preview: NotionPreview = {
      sourcePageId,
      sourceUrl: "https://app.notion.com/p/1715a35cf10a801699f9f725d2c18cf5",
      title: "새 제목",
      blocks: [],
      plainText: "새 본문",
      collections: [{
        sourceId: "source-1",
        name: "장비",
        schema: { 등급: "select" },
        records: [
          { sourceId: "record-1", title: "기존 수정", values: { 등급: "S" } },
          { sourceId: "record-2", title: "신규", values: { 등급: "B" } },
        ],
      }],
      attachments: [],
      counts: { blocks: 0, collections: 1, records: 2, attachments: 0 },
      notionVersion: "test",
    };

    expect(await getNotionChangeSummary(ownerId, game.id, preview)).toEqual({
      document: "update",
      collections: { create: 0, update: 0, delete: 0, unchanged: 1 },
      records: { create: 1, update: 1, delete: 1, unchanged: 0 },
    });

    const importRecord = await createNotionPreview(ownerId, preview);
    await claimNotionImport(ownerId, importRecord.id);
    await commitNotionImport(ownerId, importRecord.id, game.id, preview, { blocks: [] }, []);
    expect(await getNotionChangeSummary(ownerId, game.id, preview)).toEqual({
      document: "unchanged",
      collections: { create: 0, update: 0, delete: 0, unchanged: 1 },
      records: { create: 0, update: 0, delete: 0, unchanged: 2 },
    });
  });
});
