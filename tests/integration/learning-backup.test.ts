import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { learningProfiles, users } from "@/db/schema";
import { encryptSecret, sha256 } from "@/lib/crypto";
import {
  buildBackupEnvelope,
  previewBackupRestore,
  restoreEncryptedBackup,
  verifyEncryptedBackup,
} from "@/modules/backups/service";
import { requireLocalTestDatabaseUrl } from "../../learning/tests/helpers/local-database";
import { seedLearningFixture } from "../helpers/learning-fixture";

const owner = randomUUID();
const stranger = randomUUID();
let original: Awaited<ReturnType<typeof buildBackupEnvelope>>;
const encrypt = (value: unknown) => encryptSecret(JSON.stringify(value), "BACKUP_ENCRYPTION_KEY");

beforeAll(async () => {
  const client = new Client({
    connectionString: requireLocalTestDatabaseUrl(process.env.DATABASE_URL!),
  });
  await client.connect();
  try {
    await client.query("INSERT INTO users (id,email) VALUES ($1,$2),($3,$4)", [
      owner,
      `backup-learning-${owner}@life-os.test`,
      stranger,
      `backup-learning-${stranger}@life-os.test`,
    ]);
    await seedLearningFixture(client, owner);
    await client.query("UPDATE learning_competency_evidence SET assessment=$2::jsonb WHERE user_id=$1", [owner, JSON.stringify({
      version: 1, kind: "practical", protocolUrl: "https://example.com/private-protocol", attemptKey: "backup-practical", elapsedMinutes: 180,
      verifiedCriteria: ["search", "empty", "loading", "error-recovery", "lesson-link", "keyboard", "responsive"],
    })]);
    await client.query(
      "INSERT INTO learning_profiles (id,display_name) VALUES ($1,'Other learner')",
      [stranger],
    );
    original = await buildBackupEnvelope(owner);
  } finally {
    await client.end();
  }
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, owner));
  await getDb().delete(users).where(eq(users.id, stranger));
  await getPool().end();
});

function learnerData(envelope: Awaited<ReturnType<typeof buildBackupEnvelope>>) {
  return Object.fromEntries(
    Object.entries(envelope.data).filter(([name]) => name.startsWith("learning")),
  );
}

describe("learning backup family", () => {
  it("exports and restores all 14 learning datasets without touching the other Life user", async () => {
    expect(Object.keys(learnerData(original))).toHaveLength(14);
    expect(Object.values(learnerData(original)).every((rows) => rows.length === 1)).toBe(true);
    const encrypted = encrypt(original);
    await getDb().delete(learningProfiles).where(eq(learningProfiles.id, owner));
    const preview = await previewBackupRestore(owner, encrypted);
    expect(preview.changes.learningProfiles.create).toBe(1);
    expect(preview.changes.learningSubmissions.create).toBe(1);
    await restoreEncryptedBackup(owner, encrypted, preview.sha256);
    expect(learnerData(await buildBackupEnvelope(owner))).toEqual(learnerData(original));
    expect(original.data.learningCompetencyEvidence[0].assessment).toMatchObject({ kind: "practical", elapsedMinutes: 180 });
    expect(
      (await getDb().select().from(learningProfiles).where(eq(learningProfiles.id, stranger)))[0]
        .displayName,
    ).toBe("Other learner");
  });

  it("preserves current learning records when restoring a legacy Life backup without any learning dataset", async () => {
    const legacy = JSON.parse(JSON.stringify(original)) as { data: Record<string, unknown> };
    for (const key of Object.keys(legacy.data))
      if (key.startsWith("learning")) delete legacy.data[key];
    const encrypted = encrypt(legacy);
    const preview = await previewBackupRestore(owner, encrypted);
    expect(preview.changes.learningProfiles).toEqual({
      create: 0,
      update: 0,
      delete: 0,
      unchanged: 1,
    });
    await restoreEncryptedBackup(owner, encrypted, sha256(encrypted));
    expect(learnerData(await buildBackupEnvelope(owner))).toEqual(learnerData(original));
  });

  it("rejects an incomplete learning family, cross-user profile, and foreign assignment before deleting data", async () => {
    const invalid = () =>
      JSON.parse(JSON.stringify(original)) as { data: Record<string, Record<string, unknown>[]> };
    const partial = invalid();
    delete partial.data.learningLessonProgress;
    expect(() => verifyEncryptedBackup(encrypt(partial), owner)).toThrow("학습 백업에는");
    const foreignOwner = invalid();
    foreignOwner.data.learningProfiles[0].id = stranger;
    expect(() => verifyEncryptedBackup(encrypt(foreignOwner), owner)).toThrow("소유권");
    const foreignAssignment = invalid();
    foreignAssignment.data.learningSubmissions[0].assignmentInstanceId = randomUUID();
    const ciphertext = encrypt(foreignAssignment);
    await expect(restoreEncryptedBackup(owner, ciphertext, sha256(ciphertext))).rejects.toThrow(
      "관계가 백업 범위를 벗어납니다",
    );
    expect(learnerData(await buildBackupEnvelope(owner))).toEqual(learnerData(original));
  });
});
