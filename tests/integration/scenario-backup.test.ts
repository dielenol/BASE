import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerScenarioWorkspaces, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup, verifyEncryptedBackup } from "@/modules/backups/service";
import { EMPTY_LEDGER_STATE } from "@/modules/ledger/domain";
import { saveScenarioWorkspace } from "@/modules/ledger/scenario-repository";
import { createDefaultScenarios, createScenarioBaseline } from "@/modules/ledger/scenarios";

const owners: string[] = [];
const encrypted = (value: unknown) => encryptSecret(JSON.stringify(value), "BACKUP_ENCRYPTION_KEY");

async function fixture(revision = 3) {
  const [owner] = await getDb().insert(users).values({ email: `scenario-backup-${randomUUID()}@life-os.local` }).returning();
  owners.push(owner.id);
  const baseline = createScenarioBaseline({ ...structuredClone(EMPTY_LEDGER_STATE), cashReserve: 1_000_000,
    entries: [{ id: randomUUID(), title: "동결된 정기 구독", amount: 30_000, kind: "expense", cadence: "fixed", category: "개인 고정지출", date: "2026-01-15", repeat: "monthly", account: "계좌", settled: false, aggregationStatus: "included", source: "manual" }],
  }, [], "2026-10-01", "2026-10-01T00:00:00.000Z");
  const scenarios = createDefaultScenarios();
  scenarios[0].overrides = [{ entryId: baseline.state.entries[0].id, amount: 10_000, effectiveDate: "2026-11-01" }];
  const [workspace] = await getDb().insert(ledgerScenarioWorkspaces).values({ userId: owner.id, baseline, scenarios, revision }).returning();
  return { userId: owner.id, workspace };
}

afterAll(async () => {
  for (const userId of owners) await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("scenario workspace backups", () => {
  it("exports and restores frozen inputs without requiring their live ledger records", async () => {
    const { userId, workspace } = await fixture();
    const envelope = await buildBackupEnvelope(userId);
    expect(envelope.data.ledgerEntries).toEqual([]);
    expect(envelope.data.ledgerScenarioWorkspaces).toEqual([workspace]);
    const ciphertext = encrypted(envelope);
    expect(verifyEncryptedBackup(ciphertext, userId).recordCounts.ledgerScenarioWorkspaces).toBe(1);
    await getDb().update(ledgerScenarioWorkspaces).set({ scenarios: [], revision: 4 }).where(eq(ledgerScenarioWorkspaces.userId, userId));
    const preview = await previewBackupRestore(userId, ciphertext);
    expect(preview.changes.ledgerScenarioWorkspaces).toMatchObject({ update: 1, create: 0, delete: 0 });
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    const [restored] = await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId));
    expect(restored).toEqual({ ...workspace, revisionToken: expect.any(String) });
    expect(restored.revisionToken).not.toBe(workspace.revisionToken);
  });

  it.each([false, true])("rotates restored tokens and rejects an editor with the prior token (legacy snapshot: %s)", async (legacy) => {
    const { userId, workspace } = await fixture();
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { data: { ledgerScenarioWorkspaces: Array<{ revisionToken?: string }> } };
    if (legacy) delete envelope.data.ledgerScenarioWorkspaces[0].revisionToken;
    const ciphertext = encrypted(envelope);
    const preview = await previewBackupRestore(userId, ciphertext);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    const [restored] = await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId));
    expect(restored.revision).toBe(workspace.revision);
    expect(restored.revisionToken).not.toBe(workspace.revisionToken);
    await expect(saveScenarioWorkspace(userId, { expectedRevision: workspace.revision, expectedRevisionToken: workspace.revisionToken, scenarios: [] }, "2026-10-01"))
      .rejects.toMatchObject({ status: 409, code: "SCENARIO_REVISION_CONFLICT" });
    expect((await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId)))[0]).toEqual(restored);
    const fresh = await saveScenarioWorkspace(userId, { expectedRevision: restored.revision, expectedRevisionToken: restored.revisionToken, scenarios: [] }, "2026-10-01");
    expect(fresh.workspace.revision).toBe(restored.revision + 1);
    expect(fresh.workspace.revisionToken).not.toBe(restored.revisionToken);
  });

  it("rejects the old token after clearing and recreating revision one", async () => {
    const { userId, workspace } = await fixture(1);
    const envelope = await buildBackupEnvelope(userId);
    const ciphertext = encrypted({ ...envelope, data: { ...envelope.data, ledgerScenarioWorkspaces: [] } });
    const preview = await previewBackupRestore(userId, ciphertext);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    const recreated = await saveScenarioWorkspace(userId, { expectedRevision: null, expectedRevisionToken: null, scenarios: [], refreshBaseline: true }, "2026-10-01");
    expect(recreated.workspace.revision).toBe(1);
    expect(recreated.workspace.revisionToken).not.toBe(workspace.revisionToken);
    await expect(saveScenarioWorkspace(userId, { expectedRevision: 1, expectedRevisionToken: workspace.revisionToken, scenarios: [] }, "2026-10-01"))
      .rejects.toMatchObject({ status: 409, code: "SCENARIO_REVISION_CONFLICT" });
  });

  it("preserves a workspace when an older backup omits it and clears an explicit empty dataset", async () => {
    const { userId, workspace } = await fixture();
    const older = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { data: Record<string, unknown[]> };
    delete older.data.ledgerScenarioWorkspaces;
    const oldCiphertext = encrypted(older);
    const oldPreview = await previewBackupRestore(userId, oldCiphertext);
    expect(oldPreview.changes.ledgerScenarioWorkspaces).toEqual({ create: 0, update: 0, delete: 0, unchanged: 1 });
    await restoreEncryptedBackup(userId, oldCiphertext, oldPreview.sha256, oldPreview.currentRevision);
    expect(await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId))).toEqual([workspace]);
    const empty = encrypted({ ...older, data: { ...older.data, ledgerScenarioWorkspaces: [] } });
    const emptyPreview = await previewBackupRestore(userId, empty);
    expect(emptyPreview.changes.ledgerScenarioWorkspaces.delete).toBe(1);
    await restoreEncryptedBackup(userId, empty, emptyPreview.sha256, emptyPreview.currentRevision);
    expect(await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId))).toEqual([]);
  });

  it("rejects a stale preview after workspace changes and preserves the newer workspace", async () => {
    const { userId } = await fixture();
    const ciphertext = encrypted(await buildBackupEnvelope(userId));
    const preview = await previewBackupRestore(userId, ciphertext);
    await getDb().update(ledgerScenarioWorkspaces).set({ revision: 4 }).where(eq(ledgerScenarioWorkspaces.userId, userId));
    await expect(restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision)).rejects.toMatchObject({ code: "BACKUP_PREVIEW_STALE" });
    expect((await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId)))[0].revision).toBe(4);
  });

  it("rejects foreign ownership and override references outside the frozen baseline before restore", async () => {
    const { userId } = await fixture();
    const envelope = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { data: { ledgerScenarioWorkspaces: Array<{ userId: string; scenarios: Array<{ overrides: Array<{ entryId: string }> }> }> } };
    const saved = envelope.data.ledgerScenarioWorkspaces[0];
    saved.userId = randomUUID();
    expect(() => verifyEncryptedBackup(encrypted(envelope), userId)).toThrow("소유권");
    saved.userId = userId;
    saved.scenarios[0].overrides[0].entryId = randomUUID();
    expect(() => verifyEncryptedBackup(encrypted(envelope), userId)).toThrow();
    expect((await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, userId)))[0].revision).toBe(3);
  });
});
