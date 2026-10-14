import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { careerActivities, careerApplications, careerCases, careerProfiles, careerPublications, careerResumeVersions, careerResumes, tasks, users } from "@/db/schema";
import { encryptSecret, sha256 } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup, verifyEncryptedBackup } from "@/modules/backups/service";
import { emptyCareerProfile } from "@/modules/career/repository";
import { searchWorkspacePage } from "@/modules/search/repository";

const owner = randomUUID(), stranger = randomUUID();
const encrypt = (value: unknown) => encryptSecret(JSON.stringify(value), "BACKUP_ENCRYPTION_KEY");
let original: Awaited<ReturnType<typeof buildBackupEnvelope>>;
let activityId: string, taskId: string;

beforeAll(async () => {
  const db = getDb();
  await db.insert(users).values([{ id: owner, email: `career-backup-${owner}@life-os.test` }, { id: stranger, email: `career-backup-${stranger}@life-os.test` }]);
  const profile = { ...emptyCareerProfile, name: "한글 개발자", headline: "커리어 백업 검색", privateNotes: "나만의 연봉 메모" };
  await db.insert(careerProfiles).values({ userId: owner, content: profile });
  const [entry] = await db.insert(careerCases).values({ userId: owner, content: { title: "검색전용 사례", slug: "case-example", summary: "개선 기록", problem: "문제", role: "역할", constraints: "", alternatives: "", solution: "해결", outcome: "결과", lessons: "배움", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] } }).returning();
  const resumeContent = { name: profile.name, headline: profile.headline, summary: "요약", publicEmail: "", links: [], skills: [], experiences: [], education: [], projects: [] };
  const [resume] = await db.insert(careerResumes).values({ userId: owner, name: "검색전용 이력서", content: resumeContent }).returning();
  const [version] = await db.insert(careerResumeVersions).values({ userId: owner, resumeId: resume.id, name: "제출본 1", content: resumeContent }).returning();
  const [job] = await db.insert(careerApplications).values({ userId: owner, company: "검색전용 회사", role: "엔지니어", stage: "applied", submission: { submittedAt: new Date().toISOString(), resumeVersionId: version.id, resumeName: version.name, resume: version.content, portfolio: null, submittedUrl: "", fileName: "이력서.pdf" } }).returning();
  const [task] = await db.insert(tasks).values({ userId: owner, title: "지원 후속 행동" }).returning(); taskId = task.id;
  const [activity] = await db.insert(careerActivities).values({ userId: owner, applicationId: job.id, title: "다음 행동", kind: "follow_up", taskId }).returning(); activityId = activity.id;
  await db.insert(careerPublications).values({ userId: owner, kind: "portfolio", active: true, snapshot: { kind: "portfolio", profile: { name: profile.name, headline: profile.headline, summary: "", publicEmail: "", links: [], skills: [] }, cases: [entry.content] } });
  await db.insert(careerApplications).values({ userId: stranger, company: "검색전용 다른 사람", role: "비공개" });
  original = await buildBackupEnvelope(owner);
});
afterAll(async () => { await getDb().delete(users).where(eq(users.id, owner)); await getDb().delete(users).where(eq(users.id, stranger)); await getPool().end(); });

describe("career backup and private search", () => {
  it("exports all eight scoped datasets and searches cases, resumes and applications", async () => {
    expect(Object.keys(original.data).filter((key) => key.startsWith("career"))).toHaveLength(8);
    expect(original.data.careerApplications).toHaveLength(1);
    const found = await searchWorkspacePage(owner, "검색전용", { type: "career" });
    expect(found.results).toHaveLength(3);
    expect(found.results.every((entry) => entry.kind === "career" && entry.href.startsWith("/career?"))).toBe(true);
    expect(found.results.some((entry) => entry.title.includes("다른 사람"))).toBe(false);
  });
  it("restores frozen content and links but requires explicit republication", async () => {
    const ciphertext = encrypt(original);
    await getDb().delete(careerCases).where(eq(careerCases.userId, owner));
    const preview = await previewBackupRestore(owner, ciphertext);
    expect(preview.changes.careerCases.create).toBe(1);
    await restoreEncryptedBackup(owner, ciphertext, preview.sha256, preview.currentRevision);
    const restored = await buildBackupEnvelope(owner);
    expect(restored.data.careerResumeVersions).toEqual(original.data.careerResumeVersions);
    expect(restored.data.careerApplications).toEqual(original.data.careerApplications);
    expect(restored.data.careerActivities[0].taskId).toBe(taskId);
    expect(restored.data.careerPublications[0].snapshot).toEqual(original.data.careerPublications[0].snapshot);
    expect(restored.data.careerPublications[0].active).toBe(false);
  });
  it("preserves career data and surviving task links for older backups", async () => {
    const legacy = JSON.parse(JSON.stringify(original)) as { data: Record<string, unknown[]> };
    for (const name of Object.keys(legacy.data)) if (name.startsWith("career")) delete legacy.data[name];
    const ciphertext = encrypt(legacy);
    await restoreEncryptedBackup(owner, ciphertext, sha256(ciphertext));
    const [activity] = await getDb().select().from(careerActivities).where(eq(careerActivities.id, activityId));
    expect(activity.taskId).toBe(taskId);
    expect((await buildBackupEnvelope(owner)).data.careerResumeVersions).toEqual(original.data.careerResumeVersions);
  });
  it("rejects partial datasets, cross-owner rows, bad links and private fields in public snapshots", async () => {
    const copy = () => JSON.parse(JSON.stringify(original)) as { data: Record<string, Array<Record<string, unknown>>> };
    const partial = copy(); delete partial.data.careerCases;
    expect(() => verifyEncryptedBackup(encrypt(partial), owner)).toThrow("모든 커리어 기록");
    const foreign = copy(); foreign.data.careerCases[0].userId = stranger;
    expect(() => verifyEncryptedBackup(encrypt(foreign), owner)).toThrow("소유권");
    const badLink = copy(); badLink.data.careerActivities[0].taskId = randomUUID();
    expect(() => verifyEncryptedBackup(encrypt(badLink), owner)).toThrow("관계가 백업 범위를");
    const privateSnapshot = copy(); (privateSnapshot.data.careerPublications[0].snapshot as { profile: Record<string, unknown> }).profile.privateNotes = "유출 금지";
    const encrypted = encrypt(privateSnapshot);
    await expect(restoreEncryptedBackup(owner, encrypted, sha256(encrypted))).rejects.toThrow("커리어 백업 형식");
    expect((await buildBackupEnvelope(owner)).data.careerResumeVersions).toEqual(original.data.careerResumeVersions);
  });
});
