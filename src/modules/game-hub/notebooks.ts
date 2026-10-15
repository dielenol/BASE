import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, eq, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { documents, games } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getGameProfile } from "@/modules/game-hub/catalog";
import type { GameKey, GameProfile } from "@/modules/game-hub/types";
import { EMPTY_KNOWLEDGE_BODY } from "@/modules/knowledge/domain";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type NotebookRow = typeof games.$inferSelect;

export type WorkspaceNotebook = { gameId: string; homeDocumentId: string | null };
export type ReadyWorkspaceNotebook = { gameId: string; homeDocumentId: string };

export function getNotebookWorkspaceKey(metadata: Record<string, unknown>): GameKey | undefined {
  const key = metadata.gameWorkspaceKey;
  return typeof key === "string" ? getGameProfile(key)?.key : undefined;
}

function requireProfile(gameKey: string) {
  const profile = getGameProfile(gameKey);
  if (!profile) throw new PublicHttpError(404, "GAME_WORKSPACE_NOT_FOUND", "게임 작업 공간을 찾을 수 없습니다.");
  return profile;
}

function assertActive(game: NotebookRow) {
  if (game.archivedAt) {
    throw new PublicHttpError(409, "GAME_NOTEBOOK_ARCHIVED", "연결된 게임 노트북이 보관되어 있습니다. 게임 노트북에서 복원한 뒤 다시 열어 주세요.");
  }
}

function selectExisting(rows: NotebookRow[], profile: GameProfile) {
  const linked = rows.filter((row) => getNotebookWorkspaceKey(row.metadata) === profile.key);
  if (linked.length > 1) {
    throw new PublicHttpError(409, "GAME_NOTEBOOK_AMBIGUOUS", "같은 게임에 연결된 노트북이 여러 개입니다. 게임 노트북에서 연결을 확인해 주세요.");
  }
  if (linked[0]) return linked[0];
  const names = new Set([profile.name, profile.englishName].map((name) => name.trim().toLowerCase()));
  const candidates = rows.filter((row) =>
    (row.metadata.gameWorkspaceKey === undefined || row.metadata.gameWorkspaceKey === profile.key)
    && names.has(row.name.trim().toLowerCase()),
  );
  const canonical = candidates.filter((row) => row.slug === profile.key);
  if (canonical.length === 1) return canonical[0];
  return candidates.length === 1 ? candidates[0] : undefined;
}

export async function getWorkspaceNotebook(userId: string, gameKey: string): Promise<WorkspaceNotebook | undefined> {
  const profile = requireProfile(gameKey);
  const rows = await getDb().select().from(games)
    .where(and(eq(games.userId, userId), sql`${games.metadata}->>'gameWorkspaceKey' = ${profile.key}`))
    .orderBy(asc(games.id));
  const game = selectExisting(rows, profile);
  if (!game) return undefined;
  assertActive(game);
  const [home] = await getDb().select({ id: documents.id }).from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.gameId, game.id), eq(documents.isHome, true))).limit(1);
  return { gameId: game.id, homeDocumentId: home?.id ?? null };
}

async function createNotebook(tx: Transaction, userId: string, profile: GameProfile) {
  const reservedSlug = `workspace-${profile.key}`;
  // A reserved slug can already belong to an unrelated notebook; never adopt it.
  for (;;) {
    const [game] = await tx.insert(games).values({
      userId, name: `${profile.name} 노트`, slug: reservedSlug,
      metadata: { gameWorkspaceKey: profile.key },
    }).onConflictDoNothing({ target: [games.userId, games.slug] }).returning();
    if (game) return game;
    const [suffixed] = await tx.insert(games).values({
      userId, name: `${profile.name} 노트`, slug: `${reservedSlug}-${randomUUID()}`,
      metadata: { gameWorkspaceKey: profile.key },
    }).onConflictDoNothing({ target: [games.userId, games.slug] }).returning();
    if (suffixed) return suffixed;
  }
}

async function ensureHome(tx: Transaction, userId: string, game: NotebookRow) {
  const scope = and(eq(documents.userId, userId), eq(documents.gameId, game.id), eq(documents.isHome, true));
  const [existing] = await tx.select({ id: documents.id }).from(documents).where(scope).limit(1);
  if (existing) return existing.id;
  await tx.insert(documents).values({
    userId, gameId: game.id, title: game.name, slug: `workspace-home-${randomUUID()}`,
    icon: game.icon, iconAssetId: game.iconAssetId, coverAssetId: game.coverAssetId, coverPosition: game.coverPosition,
    isHome: true, status: "published", body: EMPTY_KNOWLEDGE_BODY, plainText: "", position: 0,
  }).onConflictDoNothing();
  const [home] = await tx.select({ id: documents.id }).from(documents).where(scope).limit(1);
  if (!home) throw new PublicHttpError(409, "GAME_NOTEBOOK_HOME_CONFLICT", "게임 노트북의 메인 페이지를 확인할 수 없습니다. 게임 노트북에서 확인해 주세요.");
  return home.id;
}

export async function ensureWorkspaceNotebook(userId: string, gameKey: string): Promise<ReadyWorkspaceNotebook> {
  const profile = requireProfile(gameKey);
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`game-workspace-notebook:${userId}:${profile.key}`}, 0))`);
    const rows = await tx.select().from(games).where(eq(games.userId, userId)).orderBy(asc(games.id)).for("update");
    let game = selectExisting(rows, profile);
    if (game) {
      assertActive(game);
      if (getNotebookWorkspaceKey(game.metadata) !== profile.key) {
        [game] = await tx.update(games).set({ metadata: { ...game.metadata, gameWorkspaceKey: profile.key }, updatedAt: new Date() })
          .where(and(eq(games.userId, userId), eq(games.id, game.id))).returning();
      }
    } else {
      game = await createNotebook(tx, userId, profile);
    }
    return { gameId: game.id, homeDocumentId: await ensureHome(tx, userId, game) };
  });
}
