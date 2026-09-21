import "server-only";

import { and, desc, eq, ilike, isNull, or } from "drizzle-orm";

import { getDb } from "@/db/client";
import { documents, games, projects, tasks } from "@/db/schema";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";
import { searchPattern, type SearchResult } from "@/modules/search/types";

export async function searchWorkspace(userId: string, query: string): Promise<SearchResult[]> {
  if (!query.trim()) return [];
  const pattern = searchPattern(query);
  const db = getDb();
  const [taskRows, projectRows, documentRows] = await Promise.all([
    db.select({ id: tasks.id, title: tasks.title }).from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt), or(ilike(tasks.title, pattern), ilike(tasks.notes, pattern))))
      .orderBy(desc(tasks.updatedAt), tasks.id).limit(12),
    db.select({ id: projects.id, title: projects.name }).from(projects)
      .where(and(eq(projects.userId, userId), isNull(projects.deletedAt), or(ilike(projects.name, pattern), ilike(projects.description, pattern))))
      .orderBy(desc(projects.updatedAt), projects.id).limit(12),
    db.select({ id: documents.id, title: documents.title, gameId: documents.gameId }).from(documents)
      .leftJoin(games, eq(games.id, documents.gameId))
      .where(and(eq(documents.userId, userId), isNull(documents.deletedAt),
        or(isNull(documents.gameId), and(eq(games.userId, userId), isNull(games.archivedAt))),
        or(ilike(documents.title, pattern), ilike(documents.plainText, pattern))))
      .orderBy(desc(documents.updatedAt), documents.id).limit(12),
  ]);
  return [
    ...taskRows.map((row) => ({ ...row, kind: "task" as const, href: `/tasks?taskId=${row.id}` })),
    ...projectRows.map((row) => ({ ...row, kind: "project" as const, href: `/projects/${row.id}` })),
    ...documentRows.map((row) => ({ id: row.id, title: row.title, kind: "document" as const, href: knowledgeDocumentHref(row) })),
  ];
}
