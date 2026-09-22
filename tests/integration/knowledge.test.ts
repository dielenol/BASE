import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  blobAssets,
  collectionRecords,
  collections,
  customEmojis,
  documents,
  games,
  users,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import {
  deleteUnusedKnowledgeAsset,
  listKnowledgeAssetCleanupCandidates,
} from "@/modules/knowledge/assets";
import { migrateKnowledgePages } from "@/modules/knowledge/migration";
import {
  archiveGame,
  createDocument,
  createGame,
  deleteDocument,
  duplicateDocument,
  getGameHomeDocument,
  getKnowledgeDocument,
  listArchivedGames,
  listDocumentTree,
  listGamesWithStats,
  listKnowledge,
  listNavigationGames,
  reorderDocument,
  restoreGame,
  restoreDocument,
  updateDocument,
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

describe("knowledge notebook persistence", () => {
  it("lists only the owner's active notebooks for shared navigation", async () => {
    const active = await createGame(ownerId, { name: `Navigation ${randomUUID()}` });
    const archived = await createGame(ownerId, { name: `Archived navigation ${randomUUID()}` });
    const stranger = await createGame(strangerId, { name: `Private navigation ${randomUUID()}` });
    await archiveGame(ownerId, archived.id);

    const navigation = await listNavigationGames(ownerId);
    expect(navigation).toContainEqual({ id: active.id, name: active.name });
    expect(navigation.map((game) => game.id)).not.toContain(archived.id);
    expect(navigation.map((game) => game.id)).not.toContain(stranger.id);
    expect(await listNavigationGames(strangerId)).toEqual([{ id: stranger.id, name: stranger.name }]);
  });

  it("creates a game and its home page atomically and searches server-derived text", async () => {
    const game = await createGame(ownerId, {
      name: `PALWORLD ${randomUUID()}`,
      icon: "🎮",
      description: "서버 메모",
    });
    const home = await getGameHomeDocument(ownerId, game.id);
    expect(home).toMatchObject({ id: game.homeDocumentId, gameId: game.id, isHome: true });

    const page = await createDocument(ownerId, {
      gameId: game.id,
      parentId: home!.id,
      title: "팰월드 서버 명령어",
      body: {
        version: 1,
        blocks: [
          { type: "paragraph", content: [{ type: "text", text: "센텀 백업 명령", styles: {} }] },
          { type: "codeBlock", content: "find /srv -name Level.sav" },
        ],
      },
    });

    expect(page.plainText).toContain("센텀 백업 명령");
    expect(page.plainText).toContain("find /srv");
    expect((await listKnowledge(ownerId, { query: "센텀 백업" })).documents).toEqual([
      expect.objectContaining({ id: page.id }),
    ]);
    expect((await listKnowledge(strangerId, { query: "센텀 백업" })).documents).toHaveLength(0);
    expect(await getKnowledgeDocument(strangerId, page.id)).toBeUndefined();
  });

  it("archives a game and restores it to the active notebook list", async () => {
    const game = await createGame(ownerId, { name: `Archived ${randomUUID()}` });

    await archiveGame(ownerId, game.id);
    expect(await listGamesWithStats(ownerId)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: game.id })]),
    );
    expect(await listArchivedGames(ownerId)).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: game.id })]),
    );

    await restoreGame(ownerId, game.id);
    expect(await listGamesWithStats(ownerId)).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: game.id })]),
    );
    expect(await listArchivedGames(ownerId)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: game.id })]),
    );
  });

  it("limits preview text without changing full-text search or default API content", async () => {
    const marker = `미리보기 검색-${randomUUID()}`;
    const plainText = `${"🎮".repeat(300)} ${marker}`;
    const page = await createDocument(ownerId, {
      title: "긴 본문의 문서",
      body: { version: 1, blocks: [{ type: "paragraph", content: plainText }] },
    });

    const preview = await listKnowledge(ownerId, { query: marker }, { plainText: "preview" });
    expect(preview.documents).toEqual([
      expect.objectContaining({ id: page.id, plainText: "🎮".repeat(280), game: null }),
    ]);
    const full = await listKnowledge(ownerId, { query: marker });
    expect(full.documents).toEqual([expect.objectContaining({ id: page.id, plainText })]);
    expect((await listKnowledge(strangerId, { query: marker }, { plainText: "preview" })).documents)
      .toHaveLength(0);
  });

  it("applies game ownership, archive state, scope and trash filters to knowledge results", async () => {
    const marker = `조회 범위-${randomUUID()}`;
    const game = await createGame(ownerId, { name: `게임-${randomUUID()}` });
    const archivedGame = await createGame(ownerId, { name: `보관된 게임-${randomUUID()}` });
    const foreignGame = await createGame(strangerId, { name: `다른 사용자 게임-${randomUUID()}` });
    const general = await createDocument(ownerId, { title: `${marker} 일반` });
    const active = await createDocument(ownerId, { title: `${marker} 게임`, gameId: game.id });
    await createDocument(ownerId, { title: `${marker} 보관`, gameId: archivedGame.id });
    const trashed = await createDocument(ownerId, { title: `${marker} 휴지통`, gameId: game.id });
    await createDocument(strangerId, { title: `${marker} 외부 사용자` });
    // Imported legacy records can reference a game owned by another user.
    await getDb().insert(documents).values({
      userId: ownerId,
      gameId: foreignGame.id,
      title: `${marker} 외부 게임`,
      slug: randomUUID(),
    });
    await archiveGame(ownerId, archivedGame.id);
    await deleteDocument(ownerId, trashed.id);

    const all = await listKnowledge(ownerId, { query: marker }, { plainText: "preview" });
    expect(new Set(all.documents.map((document) => document.id))).toEqual(new Set([general.id, active.id]));
    expect(all.documents.find((document) => document.id === active.id)?.game).toMatchObject({ id: game.id });
    expect((await listKnowledge(ownerId, { query: marker, scope: "general" })).documents)
      .toEqual([expect.objectContaining({ id: general.id, game: null, plainText: "" })]);
    expect((await listKnowledge(ownerId, { query: marker, scope: "games" })).documents)
      .toEqual([expect.objectContaining({ id: active.id })]);
    expect((await listKnowledge(ownerId, { query: marker, gameId: game.id })).documents)
      .toEqual([expect.objectContaining({ id: active.id })]);
    expect((await listKnowledge(ownerId, { query: marker, gameId: archivedGame.id })).documents)
      .toHaveLength(0);
    expect((await listKnowledge(ownerId, { query: marker, trash: true })).documents)
      .toEqual([expect.objectContaining({ id: trashed.id })]);
  });

  it("keeps per-game document counts, timestamps and missing home-page repair", async () => {
    const game = await createGame(ownerId, { name: `집계-${randomUUID()}` });
    const otherGame = await createGame(ownerId, { name: `다른 집계-${randomUUID()}` });
    const page = await createDocument(ownerId, { gameId: game.id, title: "최종 수정 문서" });
    const trashed = await createDocument(ownerId, { gameId: game.id, title: "제외할 문서" });
    const latest = new Date(Date.now() + 60_000);
    await getDb().update(documents).set({ updatedAt: latest }).where(eq(documents.id, page.id));
    await deleteDocument(ownerId, trashed.id);
    await getDb().delete(documents).where(eq(documents.id, otherGame.homeDocumentId));

    const stats = await listGamesWithStats(ownerId);
    expect(stats.find((item) => item.id === game.id)).toMatchObject({
      homeDocumentId: game.homeDocumentId,
      pageCount: 2,
      lastModifiedAt: latest,
    });
    const repaired = stats.find((item) => item.id === otherGame.id);
    expect(repaired).toMatchObject({ homeDocumentId: expect.any(String), pageCount: 1 });
    expect(await getGameHomeDocument(ownerId, otherGame.id)).toMatchObject({ id: repaired!.homeDocumentId });
  });

  it("reorders, nests, soft-deletes, restores and rejects stale or foreign updates", async () => {
    const game = await createGame(ownerId, { name: `Tree ${randomUUID()}` });
    const home = await getGameHomeDocument(ownerId, game.id);
    const [pageIcon] = await getDb()
      .insert(blobAssets)
      .values({
        userId: ownerId,
        pathname: `knowledge/${ownerId}/${randomUUID()}/page-icon.png`,
        contentType: "image/png",
        size: 4,
        downloadUrl: "https://example.invalid/page-icon",
      })
      .returning();
    const first = await createDocument(ownerId, { gameId: game.id, parentId: home!.id, title: "첫 페이지" });
    const second = await createDocument(ownerId, {
      gameId: game.id,
      parentId: home!.id,
      title: "둘째 페이지",
      iconAssetId: pageIcon.id,
    });
    const child = await createDocument(ownerId, { gameId: game.id, parentId: first.id, title: "하위 페이지" });

    const duplicate = await duplicateDocument(ownerId, second.id);
    expect(duplicate).toMatchObject({
      gameId: game.id,
      parentId: home!.id,
      title: "둘째 페이지 복사본",
      iconAssetId: pageIcon.id,
    });

    await reorderDocument(ownerId, { documentId: second.id, parentId: first.id, position: 0 });
    expect(await listDocumentTree(ownerId, game.id)).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: second.id, parentId: first.id, position: 0 })]),
    );

    await expect(
      reorderDocument(ownerId, { documentId: first.id, parentId: child.id, position: 0 }),
    ).rejects.toMatchObject({ code: "DOCUMENT_CYCLE" });
    await expect(
      reorderDocument(strangerId, { documentId: first.id, parentId: null, position: 0 }),
    ).rejects.toMatchObject({ code: "DOCUMENT_NOT_FOUND" });

    const baseUpdatedAt = first.updatedAt.toISOString();
    const updated = await updateDocument(ownerId, first.id, {
      title: "수정한 첫 페이지",
      body: { version: 1, blocks: [{ type: "checkListItem", props: { checked: true }, content: "완료" }] },
      baseUpdatedAt,
    });
    expect(updated.title).toBe("수정한 첫 페이지");
    await expect(
      updateDocument(ownerId, first.id, { title: "충돌", baseUpdatedAt }),
    ).rejects.toMatchObject({ code: "DOCUMENT_CONFLICT", status: 409 });

    const deleted = await deleteDocument(ownerId, first.id);
    expect(deleted.ids).toEqual(expect.arrayContaining([first.id, second.id, child.id]));
    expect(await getKnowledgeDocument(ownerId, first.id)).toBeUndefined();
    await restoreDocument(ownerId, first.id);
    expect(await getKnowledgeDocument(ownerId, child.id)).toBeDefined();
    await expect(deleteDocument(ownerId, home!.id)).rejects.toMatchObject({ code: "HOME_DOCUMENT_REQUIRED" });

    const [gameBeforeRename] = await getDb()
      .select()
      .from(games)
      .where(and(eq(games.userId, ownerId), eq(games.id, game.id)));
    const homeDocument = await getKnowledgeDocument(ownerId, home!.id);
    await updateDocument(ownerId, home!.id, {
      title: `${gameBeforeRename.name} 수정`,
      iconAssetId: pageIcon.id,
      coverPosition: 18,
      baseUpdatedAt: homeDocument!.updatedAt.toISOString(),
    });
    const [renamedGame] = await getDb().select().from(games).where(eq(games.id, game.id));
    expect(renamedGame.name).toBe(`${gameBeforeRename.name} 수정`);
    expect(renamedGame.iconAssetId).toBe(pageIcon.id);
    expect(renamedGame.coverPosition).toBe(18);
    expect(await getKnowledgeDocument(ownerId, home!.id)).toMatchObject({
      iconAssetId: pageIcon.id,
      coverPosition: 18,
    });
  });

  it("rejects a parent from another game", async () => {
    const left = await createGame(ownerId, { name: `Left ${randomUUID()}` });
    const right = await createGame(ownerId, { name: `Right ${randomUUID()}` });
    const rightHome = await getGameHomeDocument(ownerId, right.id);
    await expect(
      createDocument(ownerId, { gameId: left.id, parentId: rightHome!.id, title: "잘못된 이동" }),
    ).rejects.toBeInstanceOf(PublicHttpError);
  });

  it("rejects an asset owned by another user", async () => {
    const [asset] = await getDb()
      .insert(blobAssets)
      .values({
        userId: strangerId,
        pathname: `knowledge/${strangerId}/${randomUUID()}/cover.png`,
        contentType: "image/png",
        size: 4,
        downloadUrl: "https://example.invalid/private-blob",
      })
      .returning();
    await expect(
      createDocument(ownerId, { title: "권한 없는 커버", coverAssetId: asset.id }),
    ).rejects.toMatchObject({ code: "ASSET_NOT_FOUND" });
    await expect(
      createDocument(ownerId, { title: "권한 없는 아이콘", iconAssetId: asset.id }),
    ).rejects.toMatchObject({ code: "ASSET_NOT_FOUND" });
  });

  it("rejects a non-image asset as a page icon", async () => {
    const [asset] = await getDb()
      .insert(blobAssets)
      .values({
        userId: ownerId,
        pathname: `knowledge/${ownerId}/${randomUUID()}/notes.txt`,
        contentType: "text/plain",
        size: 4,
        downloadUrl: "https://example.invalid/notes",
      })
      .returning();
    await expect(
      createDocument(ownerId, { title: "잘못된 아이콘 형식", iconAssetId: asset.id }),
    ).rejects.toMatchObject({ code: "ICON_IMAGE_REQUIRED", status: 400 });
  });

  it("deletes only unreferenced assets owned by the current user", async () => {
    const [unused, referenced, iconReferenced, customEmojiAsset] = await getDb()
      .insert(blobAssets)
      .values([
        {
          userId: ownerId,
          pathname: `knowledge/${ownerId}/${randomUUID()}/unused.png`,
          contentType: "image/png",
          size: 4,
          downloadUrl: "https://example.invalid/unused",
        },
        {
          userId: ownerId,
          pathname: `knowledge/${ownerId}/${randomUUID()}/referenced.png`,
          contentType: "image/png",
          size: 4,
          downloadUrl: "https://example.invalid/referenced",
        },
        {
          userId: ownerId,
          pathname: `knowledge/${ownerId}/${randomUUID()}/icon-referenced.png`,
          contentType: "image/png",
          size: 4,
          downloadUrl: "https://example.invalid/icon-referenced",
        },
        {
          userId: ownerId,
          pathname: `knowledge/${ownerId}/${randomUUID()}/custom-emoji.png`,
          contentType: "image/png",
          size: 4,
          downloadUrl: "https://example.invalid/custom-emoji",
        },
      ])
      .returning();
    await createDocument(ownerId, { title: "자산 참조", coverAssetId: referenced.id });
    await createDocument(ownerId, { title: "아이콘 자산 참조", iconAssetId: iconReferenced.id });
    await getDb().insert(customEmojis).values({
      userId: ownerId,
      name: `emoji_${randomUUID().slice(0, 8)}`,
      assetId: customEmojiAsset.id,
    });

    const candidates = await listKnowledgeAssetCleanupCandidates({
      olderThan: new Date(Date.now() + 1_000),
      limit: 1_000,
    });
    expect(candidates.map((candidate) => candidate.id)).toContain(unused.id);
    expect(candidates.map((candidate) => candidate.id)).not.toContain(referenced.id);
    expect(candidates.map((candidate) => candidate.id)).not.toContain(iconReferenced.id);
    expect(candidates.map((candidate) => candidate.id)).not.toContain(customEmojiAsset.id);

    const deletedPaths: string[] = [];
    await deleteUnusedKnowledgeAsset(ownerId, unused.id, async (pathname) => {
      deletedPaths.push(pathname);
    });
    expect(deletedPaths).toEqual([unused.pathname]);
    await expect(
      deleteUnusedKnowledgeAsset(ownerId, referenced.id, async () => undefined),
    ).rejects.toMatchObject({ code: "ASSET_IN_USE", status: 409 });
    await expect(
      deleteUnusedKnowledgeAsset(ownerId, iconReferenced.id, async () => undefined),
    ).rejects.toMatchObject({ code: "ASSET_IN_USE", status: 409 });
    await expect(
      deleteUnusedKnowledgeAsset(ownerId, customEmojiAsset.id, async () => undefined),
    ).rejects.toMatchObject({ code: "ASSET_IN_USE", status: 409 });
  });

  it("converts legacy collections once and is safe to run again", async () => {
    const [legacyGame] = await getDb()
      .insert(games)
      .values({
        userId: ownerId,
        name: `Legacy ${randomUUID()}`,
        slug: `legacy-${randomUUID()}`,
      })
      .returning();
    const [collection] = await getDb()
      .insert(collections)
      .values({ userId: ownerId, gameId: legacyGame.id, name: "장비", schema: { 등급: "select" } })
      .returning();
    await getDb().insert(collectionRecords).values({
      userId: ownerId,
      collectionId: collection.id,
      title: "전설의 검",
      values: { 등급: "S" },
    });

    const dryRun = await migrateKnowledgePages({ apply: false, userId: ownerId });
    expect(dryRun).toMatchObject({ gamesWithoutHome: 1, collectionsToConvert: 1 });
    const first = await migrateKnowledgePages({ apply: true, userId: ownerId });
    expect(first).toMatchObject({ gamesWithoutHome: 1, collectionsToConvert: 1 });
    const second = await migrateKnowledgePages({ apply: true, userId: ownerId });
    expect(second).toMatchObject({ gamesWithoutHome: 0, collectionsToConvert: 0 });

    const converted = await getDb()
      .select()
      .from(documents)
      .where(and(eq(documents.userId, ownerId), eq(documents.sourceType, "legacy_collection")));
    expect(converted.filter((document) => document.gameId === legacyGame.id)).toEqual([
      expect.objectContaining({ title: "장비", plainText: expect.stringContaining("전설의 검") }),
    ]);
  });
});
