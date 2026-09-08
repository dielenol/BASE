import { and, asc, desc, eq } from "drizzle-orm";

import type { CurriculumId } from "@learning/lib/curricula/schemas";

import { getDb } from "./client";
import { competencyEvidence, curriculumConditionActivations } from "./schema";

/**
 * Returns the owner's complete evidence history. New attempts never replace
 * previous rows; an explicit owner-requested privacy deletion is the only
 * destructive exception.
 */
export async function getCompetencyEvidenceRows(userId: string) {
  return getDb()
    .select()
    .from(competencyEvidence)
    .where(eq(competencyEvidence.userId, userId))
    .orderBy(desc(competencyEvidence.completedAt), desc(competencyEvidence.id));
}

/** Returns active conditional requirement IDs for one owner and route. */
export async function getActiveCurriculumConditionRequirementIds(
  userId: string,
  curriculumId: CurriculumId,
): Promise<string[]> {
  const rows = await getDb()
    .select({ requirementId: curriculumConditionActivations.requirementId })
    .from(curriculumConditionActivations)
    .where(
      and(
        eq(curriculumConditionActivations.userId, userId),
        eq(curriculumConditionActivations.curriculumId, curriculumId),
      ),
    )
    .orderBy(asc(curriculumConditionActivations.requirementId));

  return rows.map((row) => row.requirementId);
}
