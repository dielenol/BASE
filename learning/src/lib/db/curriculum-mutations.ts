import { and, eq } from "drizzle-orm";

import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import type { CompetencyAssessment } from "@learning/lib/curricula/assessment";
import type { CurriculumId } from "@learning/lib/curricula/schemas";

import { getDb } from "./client";
import {
  competencyEvidence,
  curriculumConditionActivations,
  users,
} from "./schema";

export type NewCompetencyEvidenceAttempt = {
  userId: string;
  competencyId: string;
  criteriaVersion: number;
  demonstratedDepth: number;
  status: "submitted" | "self_verified";
  evidenceSummary: string;
  evidenceUrl: string | null;
  evidenceFingerprint: string;
  assessment?: CompetencyAssessment | null;
};

export type ConditionalEvidenceInsertResult =
  | { status: "inserted"; id: string }
  | { status: "inactive" }
  | { status: "duplicate" };

export async function updatePrimaryCurriculum(
  userId: string,
  curriculumId: CurriculumId,
) {
  const [updated] = await getDb()
    .update(users)
    .set({ primaryCurriculumId: curriculumId, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return updated;
}

export async function insertCompetencyEvidenceAttempt(
  attempt: NewCompetencyEvidenceAttempt,
) {
  const database = getDb();
  if (await hasMatchingEvidence(database, attempt)) return undefined;
  const [inserted] = await database
    .insert(competencyEvidence)
    .values(attempt)
    .onConflictDoNothing()
    .returning({ id: competencyEvidence.id });
  return inserted;
}

export async function insertConditionalCompetencyEvidenceAttempt(
  attempt: NewCompetencyEvidenceAttempt,
  condition: {
    curriculumId: CurriculumId;
    requirementId: string;
  },
): Promise<ConditionalEvidenceInsertResult> {
  return getDb().transaction(async (transaction) => {
    const [activation] = await transaction
      .select({ id: curriculumConditionActivations.id })
      .from(curriculumConditionActivations)
      .where(
        and(
          eq(curriculumConditionActivations.userId, attempt.userId),
          eq(
            curriculumConditionActivations.curriculumId,
            condition.curriculumId,
          ),
          eq(
            curriculumConditionActivations.requirementId,
            condition.requirementId,
          ),
        ),
      )
      .for("update");

    if (!activation) return { status: "inactive" };
    if (await hasMatchingEvidence(transaction, attempt)) {
      return { status: "duplicate" };
    }

    const [inserted] = await transaction
      .insert(competencyEvidence)
      .values(attempt)
      .onConflictDoNothing()
      .returning({ id: competencyEvidence.id });

    return inserted
      ? { status: "inserted", id: inserted.id }
      : { status: "duplicate" };
  });
}

async function hasMatchingEvidence(
  database: Pick<ReturnType<typeof getDb>, "select">,
  attempt: NewCompetencyEvidenceAttempt,
) {
  // Historical duplicate rows keep row-specific fingerprints after migration.
  // Compare their content, too, so deleting the canonical row cannot reopen
  // the same submission. The unique index still arbitrates concurrent inserts.
  const candidates = await database
    .select({
      summary: competencyEvidence.evidenceSummary,
      url: competencyEvidence.evidenceUrl,
      assessment: competencyEvidence.assessment,
    })
    .from(competencyEvidence)
    .where(
      and(
        eq(competencyEvidence.userId, attempt.userId),
        eq(competencyEvidence.competencyId, attempt.competencyId),
        eq(competencyEvidence.criteriaVersion, attempt.criteriaVersion),
        eq(competencyEvidence.status, attempt.status),
      ),
    );
  const fingerprint = createEvidenceFingerprint(
    attempt.evidenceSummary,
    attempt.evidenceUrl,
    attempt.assessment,
  );
  return candidates.some(
    (row) => createEvidenceFingerprint(row.summary, row.url, row.assessment) === fingerprint,
  );
}

export async function deleteOwnedCompetencyEvidence(
  userId: string,
  evidenceId: string,
) {
  const [deleted] = await getDb()
    .delete(competencyEvidence)
    .where(
      and(
        eq(competencyEvidence.id, evidenceId),
        eq(competencyEvidence.userId, userId),
      ),
    )
    .returning({ id: competencyEvidence.id });
  return deleted;
}

export async function activateCurriculumCondition(
  userId: string,
  curriculumId: CurriculumId,
  requirementId: string,
) {
  const [inserted] = await getDb()
    .insert(curriculumConditionActivations)
    .values({ userId, curriculumId, requirementId })
    .onConflictDoNothing({
      target: [
        curriculumConditionActivations.userId,
        curriculumConditionActivations.curriculumId,
        curriculumConditionActivations.requirementId,
      ],
    })
    .returning({ id: curriculumConditionActivations.id });
  return inserted;
}

export async function deactivateCurriculumCondition(
  userId: string,
  curriculumId: CurriculumId,
  requirementId: string,
) {
  const [deleted] = await getDb()
    .delete(curriculumConditionActivations)
    .where(
      and(
        eq(curriculumConditionActivations.userId, userId),
        eq(curriculumConditionActivations.curriculumId, curriculumId),
        eq(curriculumConditionActivations.requirementId, requirementId),
      ),
    )
    .returning({ id: curriculumConditionActivations.id });
  return deleted;
}
