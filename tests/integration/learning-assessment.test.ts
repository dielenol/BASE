import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { learningProfiles, users } from "@/db/schema";
import { buildBackupEnvelope } from "@/modules/backups/service";
import { type CompetencyAssessment } from "@learning/lib/curricula/assessment";
import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";
import { insertCompetencyEvidenceAttempt } from "@learning/lib/db/curriculum-mutations";
import { getCompetencyEvidenceRows } from "@learning/lib/db/curriculum-queries";
import { requireLocalTestDatabaseUrl } from "../../learning/tests/helpers/local-database";

requireLocalTestDatabaseUrl(process.env.DATABASE_URL!);
const owners = [randomUUID(), randomUUID()];
const assessment: CompetencyAssessment = {
  version: 1, kind: "interview", protocolUrl: "https://example.com/protocol", attemptKey: "2026-09-09-first", elapsedMinutes: 40,
  scores: { accuracy: 2, evidence: 2, alternatives: 2, communication: 0 }, completedSections: ["technical", "behavioral", "design", "coding"],
};
beforeAll(async () => {
  await getDb().insert(users).values(owners.map((id) => ({ id, email: `assessment-${id}@life-os.test` })));
  await getDb().insert(learningProfiles).values(owners.map((id) => ({ id })));
});
afterAll(async () => {
  try { await getDb().delete(users).where(inArray(users.id, owners)); } finally { await getPool().end(); }
});

describe("curriculum assessment persistence", () => {
  it("round-trips new results and preserves nullable legacy evidence across query and backup", async () => {
    const evidenceSummary = "평가 이전의 기록은 그대로 보존하고 새 실행의 점수와 시간을 별도로 기록했습니다.";
    const base = { userId: owners[0]!, competencyId: "competency-mock-interview", demonstratedDepth: 3, status: "self_verified" as const, evidenceSummary, evidenceUrl: null };
    expect(await insertCompetencyEvidenceAttempt({ ...base, criteriaVersion: 1, evidenceFingerprint: createEvidenceFingerprint(evidenceSummary, null) })).toBeDefined();
    const current = { ...base, criteriaVersion: 2, assessment, evidenceFingerprint: createEvidenceFingerprint(evidenceSummary, null, assessment) };
    expect(await insertCompetencyEvidenceAttempt(current)).toBeDefined();
    expect(await insertCompetencyEvidenceAttempt(current)).toBeUndefined();
    const rows = await getCompetencyEvidenceRows(owners[0]!);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.criteriaVersion === 1)?.assessment).toBeNull();
    expect(rows.find((row) => row.criteriaVersion === 2)?.assessment).toEqual(assessment);
    expect(await getCompetencyEvidenceRows(owners[1]!)).toEqual([]);
    const backup = await buildBackupEnvelope(owners[0]!);
    expect(backup.data.learningCompetencyEvidence.find((row) => row.criteriaVersion === 2)?.assessment).toEqual(assessment);
  });
});
