import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  assertDifferentDatabases,
  canonicalJson,
  importLearningSnapshot,
  learningImportTables,
  mapLearningSnapshot,
  parseImportDatabaseUrl,
  type LearningSnapshot,
} from "../../scripts/lib/learning-import";
import { requireLocalTestDatabaseUrl } from "../../learning/tests/helpers/local-database";

import { seedLearningFixture } from "../helpers/learning-fixture";

const databaseUrl = requireLocalTestDatabaseUrl(process.env.DATABASE_URL!);
const client = new Client({ connectionString: databaseUrl });
const owner = randomUUID();
const stranger = randomUUID();
let snapshot: LearningSnapshot;

beforeAll(async () => {
  await client.connect();
  await client.query("SET TIME ZONE 'UTC'");
  await client.query("INSERT INTO users (id,email) VALUES ($1,$2),($3,$4)", [
    owner,
    `import-${owner}@life-os.test`,
    stranger,
    `import-${stranger}@life-os.test`,
  ]);
  await seedLearningFixture(client, owner);
  const tables: LearningSnapshot["tables"] = {};
  for (const table of learningImportTables) {
    const key = table.source === "users" ? "id" : "user_id";
    const result = await client.query<{ row: Record<string, unknown> }>(
      `SELECT to_jsonb(t) AS row FROM "${table.target}" t WHERE "${key}"=$1 ORDER BY id`,
      [owner],
    );
    tables[table.source] = result.rows.map(({ row }) => {
      if (table.source === "competency_evidence") {
        const legacy = { ...row };
        delete legacy.assessment;
        return { ...legacy, user_id: "legacy-owner" };
      }
      if (table.source === "users") {
        const profile = { ...row };
        delete profile.legacy_source_user_id;
        return { ...profile, id: "legacy-owner" };
      }
      return { ...row, user_id: "legacy-owner" };
    });
  }
  snapshot = { sourceOwnerId: "legacy-owner", tables };
  await client.query("DELETE FROM learning_profiles WHERE id=$1", [owner]);
});

afterAll(async () => {
  await client.query("ROLLBACK");
  await client.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [[owner, stranger]]);
  await client.end();
});

async function runImport(apply: boolean, targetUserId = owner, sourceSnapshot = snapshot) {
  await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  try {
    const result = await importLearningSnapshot(client, sourceSnapshot, targetUserId, apply);
    await client.query(apply ? "COMMIT" : "ROLLBACK");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

describe("learning import safety and preservation", () => {
  it("rejects equivalent source URLs and hidden connection overrides", () => {
    expect(() =>
      assertDifferentDatabases(
        "postgres://a:one@localhost/db",
        "postgresql://b:two@127.0.0.1:5432/db",
      ),
    ).toThrow("SOURCE_EQUALS_DESTINATION");
    expect(() => parseImportDatabaseUrl("postgres://localhost/db?host=remote")).toThrow(
      "INVALID_DATABASE_URL",
    );
    expect(() => mapLearningSnapshot(snapshot, "local-owner")).toThrow("INVALID_TARGET_USER_UUID");
  });

  it("maps all 14 tables in dry-run without creating a profile", async () => {
    const result = await runImport(false);
    expect(result.status).toBe("ready");
    expect(Object.values(result.counts)).toEqual(Array(14).fill(1));
    expect(
      (await client.query("SELECT id FROM learning_profiles WHERE id=$1", [owner])).rowCount,
    ).toBe(0);
  });

  it("preserves IDs, relationships, JSON scalars/arrays, dates, microseconds and fingerprints; reruns are exact no-ops", async () => {
    expect((await runImport(true)).status).toBe("imported");
    expect((await runImport(true)).status).toBe("already_imported");
    const expected = mapLearningSnapshot(snapshot, owner);
    for (const table of learningImportTables) {
      const key = table.source === "users" ? "id" : "user_id";
      const actual = await client.query<{ row: Record<string, unknown> }>(
        `SELECT to_jsonb(t) AS row FROM "${table.target}" t WHERE "${key}"=$1 ORDER BY id`,
        [owner],
      );
      expect(canonicalJson(actual.rows.map(({ row }) => row))).toBe(
        canonicalJson(expected[table.target]),
      );
    }
    expect((await client.query("SELECT id FROM users WHERE id=$1", [stranger])).rowCount).toBe(1);
  });

  it("rejects mapping the same legacy owner to another Life user before checking child ID collisions", async () => {
    await expect(runImport(false, stranger)).rejects.toThrow("SOURCE_OWNER_ALREADY_MAPPED");
    await expect(runImport(true, stranger)).rejects.toThrow("SOURCE_OWNER_ALREADY_MAPPED");
    expect(
      (await client.query("SELECT id FROM learning_profiles WHERE id=$1", [stranger])).rowCount,
    ).toBe(0);
    expect((await runImport(true)).status).toBe("already_imported");
  });

  it("enforces one mapping for a profile-only owner while allowing multiple unmapped NULL profiles", async () => {
    const firstTarget = randomUUID();
    const secondTarget = randomUUID();
    const thirdTarget = randomUUID();
    const sourceOwnerId = `legacy-profile-only-${randomUUID()}`;
    const profileOnly: LearningSnapshot = {
      sourceOwnerId,
      tables: Object.fromEntries(
        learningImportTables.map(({ source }) => [
          source,
          source === "users" ? [{ ...snapshot.tables.users[0], id: sourceOwnerId }] : [],
        ]),
      ),
    };
    await client.query("INSERT INTO users (id,email) VALUES ($1,$2),($3,$4),($5,$6)", [
      firstTarget,
      `import-${firstTarget}@life-os.test`,
      secondTarget,
      `import-${secondTarget}@life-os.test`,
      thirdTarget,
      `import-${thirdTarget}@life-os.test`,
    ]);
    try {
      expect((await runImport(true, firstTarget, profileOnly)).status).toBe("imported");
      expect((await runImport(true, firstTarget, profileOnly)).status).toBe("already_imported");
      await expect(runImport(false, secondTarget, profileOnly)).rejects.toThrow(
        "SOURCE_OWNER_ALREADY_MAPPED",
      );
      await expect(runImport(true, secondTarget, profileOnly)).rejects.toThrow(
        "SOURCE_OWNER_ALREADY_MAPPED",
      );
      // A caller bypassing the importer must still be rejected by PostgreSQL.
      await expect(
        client.query("INSERT INTO learning_profiles (id,legacy_source_user_id) VALUES ($1,$2)", [
          secondTarget,
          sourceOwnerId,
        ]),
      ).rejects.toMatchObject({
        code: "23505",
        constraint: "learning_profile_legacy_source_user_uidx",
      });
      await client.query("INSERT INTO learning_profiles (id) VALUES ($1),($2)", [
        secondTarget,
        thirdTarget,
      ]);
      expect(
        (
          await client.query("SELECT id FROM learning_profiles WHERE legacy_source_user_id=$1", [
            sourceOwnerId,
          ])
        ).rows,
      ).toEqual([{ id: firstTarget }]);
      expect(
        (
          await client.query(
            "SELECT id FROM learning_profiles WHERE id=ANY($1::uuid[]) AND legacy_source_user_id IS NULL",
            [[secondTarget, thirdTarget]],
          )
        ).rowCount,
      ).toBe(2);
    } finally {
      await client.query("ROLLBACK");
      await client.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [
        [firstTarget, secondTarget, thirdTarget],
      ]);
    }
  });

  it("never overwrites changed destination data or merges another source owner", async () => {
    await client.query(
      "UPDATE learning_lesson_progress SET status='in_progress' WHERE user_id=$1",
      [owner],
    );
    await expect(runImport(true)).rejects.toThrow("DESTINATION_LEARNING_DATA_CONFLICT");
    expect(
      (await client.query("SELECT status FROM learning_lesson_progress WHERE user_id=$1", [owner]))
        .rows[0].status,
    ).toBe("in_progress");
    const other = structuredClone(snapshot);
    other.sourceOwnerId = "another-legacy-owner";
    expect(() => mapLearningSnapshot(other, owner)).toThrow("SOURCE_OWNER_MISMATCH");
  });

  it("rejects a submission whose assignment is outside the selected owner snapshot", () => {
    const invalid = structuredClone(snapshot);
    invalid.tables.submissions[0].assignment_instance_id = randomUUID();
    expect(() => mapLearningSnapshot(invalid, owner)).toThrow("CROSS_OWNER_ASSIGNMENT_REFERENCE");
  });
});
