import "server-only";

import { getLessonBySlug, lessons } from "@learning/lib/content/registry";
import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { documents, games, knowledgeLinks, projects } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";
import { searchPattern } from "@/modules/search/types";

export const knowledgeEntitySchema = z.discriminatedUnion("entityType", [
  z.object({ entityType: z.literal("document"), entityId: z.string().uuid() }),
  z.object({ entityType: z.literal("project"), entityId: z.string().uuid() }),
  z.object({ entityType: z.literal("lesson"), entityId: z.string().min(1).max(200) }),
]);
export const knowledgeLinkInputSchema = z.object({
  documentId: z.string().uuid(),
  target: z.discriminatedUnion("entityType", [
    z.object({ entityType: z.literal("project"), entityId: z.string().uuid() }),
    z.object({ entityType: z.literal("lesson"), entityId: z.string().min(1).max(200) }),
  ]),
});
type Entity = z.infer<typeof knowledgeEntitySchema>;
type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

async function requireEntity(userId: string, entity: Entity, tx: Transaction | ReturnType<typeof getDb> = getDb()) {
  if (entity.entityType === "lesson") {
    if (!getLessonBySlug(entity.entityId)) throw new PublicHttpError(404, "LESSON_NOT_FOUND", "수업을 찾을 수 없습니다.");
    return;
  }
  const table = entity.entityType === "project" ? projects : documents;
  const [row] = await tx.select({ id: table.id }).from(table)
    .where(and(eq(table.id, entity.entityId), eq(table.userId, userId), isNull(table.deletedAt))).for("share");
  if (!row) throw new PublicHttpError(404, "LINK_TARGET_NOT_FOUND", "연결할 항목을 찾을 수 없습니다.");
}

export async function addKnowledgeLink(userId: string, input: z.infer<typeof knowledgeLinkInputSchema>) {
  return getDb().transaction(async (tx) => {
    await requireEntity(userId, { entityType: "document", entityId: input.documentId }, tx);
    await requireEntity(userId, input.target, tx);
    await tx.insert(knowledgeLinks).values({
      userId, documentId: input.documentId,
      projectId: input.target.entityType === "project" ? input.target.entityId : null,
      lessonSlug: input.target.entityType === "lesson" ? input.target.entityId : null,
    }).onConflictDoNothing();
  });
}

export async function removeKnowledgeLink(userId: string, id: string) {
  const rows = await getDb().delete(knowledgeLinks).where(and(eq(knowledgeLinks.id, id), eq(knowledgeLinks.userId, userId))).returning({ id: knowledgeLinks.id });
  if (!rows.length) throw new PublicHttpError(404, "LINK_NOT_FOUND", "연결을 찾을 수 없습니다.");
}

export async function getKnowledgeLinks(userId: string, entity: Entity, query = "", targetType: "project" | "lesson" = "project") {
  await requireEntity(userId, entity);
  const db = getDb();
  const condition = entity.entityType === "document" ? eq(knowledgeLinks.documentId, entity.entityId)
    : entity.entityType === "project" ? eq(knowledgeLinks.projectId, entity.entityId) : eq(knowledgeLinks.lessonSlug, entity.entityId);
  const rows = await db.select({
    id: knowledgeLinks.id, documentId: documents.id, documentTitle: documents.title, gameId: documents.gameId,
    projectId: knowledgeLinks.projectId, projectName: projects.name, projectUserId: projects.userId,
    projectDeletedAt: projects.deletedAt, lessonSlug: knowledgeLinks.lessonSlug,
  }).from(knowledgeLinks).innerJoin(documents, eq(documents.id, knowledgeLinks.documentId))
    .leftJoin(projects, eq(projects.id, knowledgeLinks.projectId))
    .where(and(eq(knowledgeLinks.userId, userId), eq(documents.userId, userId), isNull(documents.deletedAt), condition))
    .orderBy(asc(knowledgeLinks.createdAt), asc(knowledgeLinks.id));
  const links = rows.flatMap((row) => {
    if (entity.entityType !== "document") return [{ id: row.id, title: row.documentTitle, href: knowledgeDocumentHref({ id: row.documentId, gameId: row.gameId }) }];
    if (row.projectId && row.projectUserId === userId && !row.projectDeletedAt) return [{ id: row.id, title: row.projectName!, href: `/projects/${row.projectId}` }];
    const lesson = row.lessonSlug ? getLessonBySlug(row.lessonSlug) : undefined;
    return lesson ? [{ id: row.id, title: lesson.metadata.title, href: `/learning/learn/${lesson.metadata.slug}` }] : [];
  });
  if (entity.entityType !== "document") {
    const options = await db.select({ id: documents.id, title: documents.title }).from(documents)
      .leftJoin(games, eq(documents.gameId, games.id))
      .where(and(eq(documents.userId, userId), isNull(documents.deletedAt), ilike(documents.title, searchPattern(query)),
        or(isNull(documents.gameId), and(eq(games.userId, userId), isNull(games.archivedAt)))))
      .orderBy(asc(documents.title), asc(documents.id)).limit(30);
    return { links, options: options.filter((option) => !rows.some((row) => row.documentId === option.id)) };
  }
  if (targetType === "lesson") {
    return { links, options: lessons.filter((lesson) => lesson.metadata.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) && !rows.some((row) => row.lessonSlug === lesson.metadata.slug))
      .slice(0, 30).map((lesson) => ({ id: lesson.metadata.slug, title: lesson.metadata.title })) };
  }
  const options = await db.select({ id: projects.id, title: projects.name }).from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt), ilike(projects.name, searchPattern(query))))
    .orderBy(asc(projects.name), asc(projects.id)).limit(30);
  return { links, options: options.filter((option) => !rows.some((row) => row.projectId === option.id)) };
}
