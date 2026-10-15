import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { documents, games, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { ensureWorkspaceNotebook, getNotebookWorkspaceKey, getWorkspaceNotebook } from "@/modules/game-hub/notebooks";
import { createGameRecord, listGameRecords } from "@/modules/game-hub/repository";
import { EMPTY_KNOWLEDGE_BODY } from "@/modules/knowledge/domain";

const owners: string[] = [];
async function createOwner() {
  const id = randomUUID();
  await getDb().insert(users).values({ id, email: `workspace-notebook-${id}@life-os.test` });
  owners.push(id);
  return id;
}

afterAll(async () => {
  for (const id of owners) await getDb().delete(users).where(eq(users.id, id));
  await getPool().end();
});

describe("workspace notebook persistence", () => {
  it("validates helpers at the boundary and never creates data on reads", async () => {
    const owner = await createOwner();
    expect(await getWorkspaceNotebook(owner, "limbus-company")).toBeUndefined();
    await expect(getWorkspaceNotebook(owner, "unknown")).rejects.toMatchObject({ status: 404, code: "GAME_WORKSPACE_NOT_FOUND" });
    await expect(ensureWorkspaceNotebook(owner, "unknown")).rejects.toMatchObject({ status: 404, code: "GAME_WORKSPACE_NOT_FOUND" });
    expect(await getDb().select().from(games).where(eq(games.userId, owner))).toEqual([]);
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toEqual([]);
    expect(getNotebookWorkspaceKey({ gameWorkspaceKey: "limbus-company" })).toBe("limbus-company");
    expect(getNotebookWorkspaceKey({ gameWorkspaceKey: "unknown" })).toBeUndefined();
    expect(getNotebookWorkspaceKey({ gameWorkspaceKey: 42 })).toBeUndefined();
  });

  it("creates one notebook and one published empty home for concurrent first opens", async () => {
    const owner = await createOwner();
    const results = await Promise.all(Array.from({ length: 5 }, () => ensureWorkspaceNotebook(owner, "monster-hunter")));
    expect(results.every((result) => result.gameId === results[0].gameId && result.homeDocumentId === results[0].homeDocumentId)).toBe(true);
    const rows = await getDb().select().from(games).where(eq(games.userId, owner));
    const homes = await getDb().select().from(documents).where(eq(documents.userId, owner));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "몬스터 헌터 노트", metadata: { gameWorkspaceKey: "monster-hunter" } });
    expect(homes).toHaveLength(1);
    expect(homes[0]).toMatchObject({ id: results[0].homeDocumentId, gameId: results[0].gameId, isHome: true, status: "published", body: EMPTY_KNOWLEDGE_BODY, plainText: "" });
    expect(await getWorkspaceNotebook(owner, "monster-hunter")).toEqual(results[0]);
  });

  it("keeps all six profiles and different owners isolated", async () => {
    const owner = await createOwner();
    const stranger = await createOwner();
    const results = [];
    for (const profile of GAME_PROFILES) results.push(await ensureWorkspaceNotebook(owner, profile.key));
    expect(new Set(results.map((row) => row.gameId)).size).toBe(6);
    expect(new Set(results.map((row) => row.homeDocumentId)).size).toBe(6);
    expect(await getWorkspaceNotebook(stranger, "monster-hunter")).toBeUndefined();
    const foreign = await ensureWorkspaceNotebook(stranger, "monster-hunter");
    expect(results.map((row) => row.gameId)).not.toContain(foreign.gameId);
    for (const [index, profile] of GAME_PROFILES.entries()) expect(await getWorkspaceNotebook(owner, profile.key)).toEqual(results[index]);
  });

  it("reuses a seeded English alias, preserves metadata, and stays linked after rename", async () => {
    const owner = await createOwner();
    const [seeded] = await getDb().insert(games).values({ userId: owner, slug: "limbus-company", name: " Limbus Company ", metadata: { steamId: 1973530, custom: { note: "보존" } } }).returning();
    // Matching a legacy notebook is deliberately a write-only adoption step.
    expect(await getWorkspaceNotebook(owner, "limbus-company")).toBeUndefined();
    const linked = await ensureWorkspaceNotebook(owner, "limbus-company");
    expect(linked.gameId).toBe(seeded.id);
    const [adopted] = await getDb().select().from(games).where(eq(games.id, seeded.id));
    expect(adopted.metadata).toEqual({ ...seeded.metadata, gameWorkspaceKey: "limbus-company" });
    await getDb().update(games).set({ name: "내 거울 던전 노트", slug: "renamed-notebook" }).where(eq(games.id, seeded.id));
    expect(await getWorkspaceNotebook(owner, "limbus-company")).toEqual(linked);
    expect(await ensureWorkspaceNotebook(owner, "limbus-company")).toEqual(linked);
    expect(await getDb().select().from(games).where(eq(games.userId, owner))).toHaveLength(1);
  });

  it("prefers a canonical name match and otherwise adopts only an unambiguous alias", async () => {
    const owner = await createOwner();
    const [canonical, other, uniqueAlias] = await getDb().insert(games).values([
      { userId: owner, slug: "arknights", name: " ARKNIGHTS " },
      { userId: owner, slug: "other-arknights", name: "명일방주" },
      { userId: owner, slug: "my-rimworld", name: " RimWorld " },
    ]).returning();
    expect((await ensureWorkspaceNotebook(owner, "arknights")).gameId).toBe(canonical.id);
    expect((await ensureWorkspaceNotebook(owner, "rimworld")).gameId).toBe(uniqueAlias.id);
    const [untouched] = await getDb().select().from(games).where(eq(games.id, other.id));
    expect(untouched.metadata).toEqual({});
  });

  it("does not hijack ambiguous names or notebooks marked for another workspace", async () => {
    const owner = await createOwner();
    const existing = await getDb().insert(games).values([
      { userId: owner, slug: "first", name: "명일방주" },
      { userId: owner, slug: "second", name: "Arknights" },
      { userId: owner, slug: "fate-grand-order", name: "Fate/Grand Order", metadata: { gameWorkspaceKey: "rimworld", keep: true } },
      { userId: owner, slug: "wuthering-waves", name: "Wuthering Waves", metadata: { gameWorkspaceKey: "unknown" } },
    ]).returning();
    const arknights = await ensureWorkspaceNotebook(owner, "arknights");
    const fate = await ensureWorkspaceNotebook(owner, "fate-grand-order");
    const wuthering = await ensureWorkspaceNotebook(owner, "wuthering-waves");
    expect(existing.map((row) => row.id)).not.toContain(arknights.gameId);
    expect(existing.map((row) => row.id)).not.toContain(fate.gameId);
    expect(existing.map((row) => row.id)).not.toContain(wuthering.gameId);
    for (const row of existing) {
      const [unchanged] = await getDb().select().from(games).where(eq(games.id, row.id));
      expect(unchanged.metadata).toEqual(row.metadata);
    }
  });

  it("preserves edited home bodies and child pages when repeatedly opening a notebook", async () => {
    const owner = await createOwner();
    const linked = await ensureWorkspaceNotebook(owner, "rimworld");
    const body = { version: 1, blocks: [{ type: "paragraph", content: [{ type: "text", text: "계속 보존할 긴 공략", styles: {} }] }] };
    await getDb().update(documents).set({ body, plainText: "계속 보존할 긴 공략", title: "변경한 메인" }).where(eq(documents.id, linked.homeDocumentId));
    const [child] = await getDb().insert(documents).values({ userId: owner, gameId: linked.gameId, parentId: linked.homeDocumentId, slug: "colony-guide", title: "정착지 계획", body }).returning();
    expect(await ensureWorkspaceNotebook(owner, "rimworld")).toEqual(linked);
    expect(await ensureWorkspaceNotebook(owner, "rimworld")).toEqual(linked);
    const rows = await getDb().select().from(documents).where(eq(documents.userId, owner));
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === linked.homeDocumentId)).toMatchObject({ title: "변경한 메인", body, plainText: "계속 보존할 긴 공략" });
    expect(rows.find((row) => row.id === child.id)).toEqual(child);
  });

  it("reports a missing home without mutating reads and repairs it only on ensure", async () => {
    const owner = await createOwner();
    const [game] = await getDb().insert(games).values({ userId: owner, name: "명일방주", slug: "arknights", metadata: { gameWorkspaceKey: "arknights" } }).returning();
    expect(await getWorkspaceNotebook(owner, "arknights")).toEqual({ gameId: game.id, homeDocumentId: null });
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toEqual([]);
    const repaired = await ensureWorkspaceNotebook(owner, "arknights");
    expect(repaired).toEqual({ gameId: game.id, homeDocumentId: expect.any(String) });
    expect(await getWorkspaceNotebook(owner, "arknights")).toEqual(repaired);
  });

  it("rejects archived linked and legacy notebooks without creating replacements or restoring them", async () => {
    const owner = await createOwner();
    const linked = await ensureWorkspaceNotebook(owner, "limbus-company");
    const archivedAt = new Date();
    await getDb().update(games).set({ archivedAt }).where(eq(games.id, linked.gameId));
    await getDb().insert(games).values({ userId: owner, name: "RimWorld", slug: "rimworld", archivedAt });
    await expect(getWorkspaceNotebook(owner, "limbus-company")).rejects.toMatchObject({ status: 409, code: "GAME_NOTEBOOK_ARCHIVED" });
    for (const key of ["limbus-company", "rimworld"]) await expect(ensureWorkspaceNotebook(owner, key)).rejects.toMatchObject({ status: 409, code: "GAME_NOTEBOOK_ARCHIVED" });
    const rows = await getDb().select().from(games).where(eq(games.userId, owner));
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.archivedAt?.getTime() === archivedAt.getTime())).toBe(true);
    expect(await getDb().select().from(documents).where(eq(documents.userId, owner))).toHaveLength(1);
  });

  it("uses a safe suffix when the reserved slug is owned by an unrelated notebook", async () => {
    const owner = await createOwner();
    const [unrelated] = await getDb().insert(games).values({ userId: owner, slug: "workspace-monster-hunter", name: "개인 자료", metadata: { keep: true } }).returning();
    const linked = await ensureWorkspaceNotebook(owner, "monster-hunter");
    expect(linked.gameId).not.toBe(unrelated.id);
    const [created] = await getDb().select().from(games).where(and(eq(games.userId, owner), eq(games.id, linked.gameId)));
    expect(created.slug).toMatch(/^workspace-monster-hunter-/);
    const [unchanged] = await getDb().select().from(games).where(eq(games.id, unrelated.id));
    expect(unchanged).toEqual(unrelated);
  });

  it("never returns a foreign-owned home and rolls back adoption when home ownership is inconsistent", async () => {
    const owner = await createOwner();
    const stranger = await createOwner();
    const [game] = await getDb().insert(games).values({ userId: owner, slug: "limbus-company", name: "Limbus Company", metadata: { keep: true } }).returning();
    await getDb().insert(documents).values({ userId: stranger, gameId: game.id, slug: "foreign-home", title: "비공개", isHome: true });
    await expect(ensureWorkspaceNotebook(owner, "limbus-company")).rejects.toMatchObject({ status: 409, code: "GAME_NOTEBOOK_HOME_CONFLICT" });
    const [unchanged] = await getDb().select().from(games).where(eq(games.id, game.id));
    expect(unchanged.metadata).toEqual({ keep: true });
    await getDb().update(games).set({ metadata: { gameWorkspaceKey: "limbus-company" } }).where(eq(games.id, game.id));
    expect(await getWorkspaceNotebook(owner, "limbus-company")).toEqual({ gameId: game.id, homeDocumentId: null });
    expect(await getWorkspaceNotebook(stranger, "limbus-company")).toBeUndefined();
  });

  it("leaves structured records intact and includes notebooks and pages in existing backups", async () => {
    const owner = await createOwner();
    const profile = GAME_PROFILES[0];
    const record = await createGameRecord(owner, profile.key, { ...createEmptyGameRecord(profile), title: "장비 구성", notes: "구조화 기록 보존" });
    const linked = await ensureWorkspaceNotebook(owner, profile.key);
    expect(await listGameRecords(owner, profile.key)).toEqual([record]);
    const backup = await buildBackupEnvelope(owner);
    expect(backup.data.games).toContainEqual(expect.objectContaining({ id: linked.gameId, metadata: { gameWorkspaceKey: profile.key } }));
    expect(backup.data.documents).toContainEqual(expect.objectContaining({ id: linked.homeDocumentId, gameId: linked.gameId, isHome: true, body: EMPTY_KNOWLEDGE_BODY }));
    expect(backup.data.collectionRecords).toContainEqual(expect.objectContaining({ id: record.id, title: record.title, values: expect.objectContaining({ notes: record.notes }) }));
  });
});
