// @vitest-environment node

import { createHash, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import { getDb } from "@learning/lib/db/client";
import { getPool } from "@/db/client";
import { users as lifeUsers } from "@/db/schema";
import {
  activateCurriculumCondition,
  deleteOwnedCompetencyEvidence,
  insertCompetencyEvidenceAttempt,
  insertConditionalCompetencyEvidenceAttempt,
  type NewCompetencyEvidenceAttempt,
} from "@learning/lib/db/curriculum-mutations";
import { ensureUser } from "@learning/lib/db/queries";
import { competencyEvidence, users } from "@learning/lib/db/schema";
import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

const configured = Boolean(process.env.DATABASE_URL);
if (configured) {
  process.env.DATABASE_URL = requireLocalTestDatabaseUrl(process.env.DATABASE_URL!);
}
const ownerIds = [crypto.randomUUID(), crypto.randomUUID()];
const condition = {
  curriculumId: "frontend-career" as const,
  requirementId: "requirement-legacy-test",
};

function makeAttempt(
  overrides: Partial<NewCompetencyEvidenceAttempt> = {},
): NewCompetencyEvidenceAttempt {
  const attempt = {
    userId: ownerIds[0]!,
    competencyId: "competency-legacy-test",
    criteriaVersion: 1,
    demonstratedDepth: 3,
    status: "self_verified" as const,
    evidenceSummary: "과거의 같은 증거가 남아 있다면 대표 기록을 지워도 중복 제출을 차단합니다.",
    evidenceUrl: null,
    ...overrides,
  };
  return {
    ...attempt,
    evidenceFingerprint: createEvidenceFingerprint(attempt.evidenceSummary, attempt.evidenceUrl),
  };
}

describe.skipIf(!configured)("legacy evidence deduplication", () => {
  beforeAll(async () => {
    await getDb()
      .insert(lifeUsers)
      .values(ownerIds.map((id) => ({ id, email: `learning-${id}@life-os.test` })));
    await getDb().delete(users).where(inArray(users.id, ownerIds));
    for (const id of ownerIds) await ensureUser(id);
    await activateCurriculumCondition(
      ownerIds[0]!,
      condition.curriculumId,
      condition.requirementId,
    );
  });
  afterAll(async () => {
    try {
      await getDb().delete(lifeUsers).where(inArray(lifeUsers.id, ownerIds));
    } finally {
      await getPool().end();
    }
  });

  it.each([false, true])(
    "blocks resubmission after deleting only the canonical row (conditional: %s)",
    async (conditional) => {
      const attempt = makeAttempt({
        competencyId: `competency-legacy-${conditional}`,
      });
      const [canonical] = await getDb().insert(competencyEvidence).values(attempt).returning();
      const legacyId = randomUUID();
      const legacyFingerprint = createHash("sha256")
        .update(Buffer.from("0000", "hex"))
        .update(Buffer.from(legacyId.replaceAll("-", ""), "hex"))
        .digest("hex");
      await getDb()
        .insert(competencyEvidence)
        .values({
          ...attempt,
          id: legacyId,
          evidenceSummary: `\uFEFF${attempt.evidenceSummary.replaceAll(" ", "\u00a0 ")}\uFEFF`,
          evidenceFingerprint: legacyFingerprint,
        });
      await deleteOwnedCompetencyEvidence(attempt.userId, canonical!.id);

      const result = conditional
        ? await insertConditionalCompetencyEvidenceAttempt(attempt, condition)
        : await insertCompetencyEvidenceAttempt(attempt);
      if (conditional) expect(result).toEqual({ status: "duplicate" });
      else expect(result).toBeUndefined();
      const remaining = await getDb()
        .select()
        .from(competencyEvidence)
        .where(eq(competencyEvidence.competencyId, attempt.competencyId));
      expect(remaining).toHaveLength(1);
      expect(remaining[0]?.id).toBe(legacyId);

      // Once all copies are explicitly deleted, the same content may be saved again.
      await deleteOwnedCompetencyEvidence(attempt.userId, legacyId);
      const saved = conditional
        ? await insertConditionalCompetencyEvidenceAttempt(attempt, condition)
        : await insertCompetencyEvidenceAttempt(attempt);
      if (conditional) expect(saved).toMatchObject({ status: "inserted" });
      else expect(saved).toEqual({ id: expect.any(String) });
    },
  );

  it("keeps owner, competency, criteria, status, summary and URL boundaries distinct", async () => {
    const attempt = makeAttempt();
    await getDb()
      .insert(competencyEvidence)
      .values({ ...attempt, evidenceFingerprint: "f".repeat(64) });
    for (const override of [
      { userId: ownerIds[1] },
      { competencyId: "competency-legacy-different" },
      { criteriaVersion: 2 },
      { status: "submitted" as const },
      {
        evidenceSummary: `${attempt.evidenceSummary} 새로운 시도에서 수정한 검증 결과를 추가합니다.`,
      },
      { evidenceUrl: "https://example.com/new-evidence" },
    ]) {
      expect(await insertCompetencyEvidenceAttempt(makeAttempt(override))).toBeDefined();
    }
  });
});
