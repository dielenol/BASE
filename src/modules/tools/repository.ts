import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, ne, sql } from "drizzle-orm";
import type { z } from "zod";

import { getDb } from "@/db/client";
import { sideProjects } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type { sideProjectInputSchema, sideProjectUpdateSchema } from "@/modules/tools/schemas";

export async function createSideProject(userId: string, input: z.infer<typeof sideProjectInputSchema>) {
  const [row] = await getDb().insert(sideProjects).values({ ...input, url: input.url || null, userId, slug: `project-${randomUUID()}` }).returning();
  return row;
}

export async function updateSideProject(userId: string, id: string, input: z.infer<typeof sideProjectUpdateSchema>) {
  const { baseUpdatedAt, ...values } = input;
  const [row] = await getDb().update(sideProjects).set({ ...values, url: values.url || null, updatedAt: sql`greatest(clock_timestamp(), ${sideProjects.updatedAt} + interval '1 millisecond')` })
    .where(and(eq(sideProjects.userId, userId), eq(sideProjects.id, id), ne(sideProjects.slug, "toolbox"),
      sql`date_trunc('milliseconds', ${sideProjects.updatedAt}) = ${new Date(baseUpdatedAt)}`)).returning();
  if (!row) throw new PublicHttpError(409, "CATALOG_CONFLICT", "항목이 변경되었거나 삭제됐습니다. 새로고침 후 다시 시도해주세요.");
  return row;
}

export async function deleteSideProject(userId: string, id: string, baseUpdatedAt: string) {
  const rows = await getDb().delete(sideProjects).where(and(eq(sideProjects.userId, userId), eq(sideProjects.id, id), ne(sideProjects.slug, "toolbox"),
    sql`date_trunc('milliseconds', ${sideProjects.updatedAt}) = ${new Date(baseUpdatedAt)}`)).returning({ id: sideProjects.id });
  if (!rows.length) throw new PublicHttpError(409, "CATALOG_CONFLICT", "항목이 변경되었거나 삭제됐습니다. 새로고침 후 다시 시도해주세요.");
}
