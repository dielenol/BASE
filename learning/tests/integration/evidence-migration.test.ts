// @vitest-environment node

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { describe, expect, it } from "vitest";

import { createEvidenceFingerprint } from "@learning/lib/curricula/evidence";

import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

const databaseUrl = process.env.DATABASE_URL
  ? requireLocalTestDatabaseUrl(process.env.DATABASE_URL)
  : undefined;

type EvidenceFixture = {
  id: string;
  user_id: string;
  competency_id: string;
  criteria_version: number;
  demonstrated_depth: number;
  status: string;
  evidence_summary: string;
  evidence_url: string | null;
  completed_at: Date;
  updated_at: Date;
};
type StoredEvidence = EvidenceFixture & { evidence_fingerprint: string };

function makeSql(client: Client) {
  const query = async <Rows extends Record<string, unknown>[] = Record<string, unknown>[]>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<Rows> => {
    const statement = strings.reduce(
      (result, part, index) => result + (index ? `$${index}` : "") + part,
      "",
    );
    return (await client.query(statement, values)).rows as Rows;
  };
  return Object.assign(query, { client });
}
type TestSql = ReturnType<typeof makeSql>;

async function insertFixture(
  sql: TestSql,
  rows: (EvidenceFixture | StoredEvidence)[],
  deduplicate = false,
) {
  const columns = Object.keys(rows[0]);
  const results = [];
  for (const row of rows) {
    results.push(
      ...(
        await sql.client.query(
          `INSERT INTO competency_evidence (${columns.map((column) => `"${column}"`).join(",")}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(",")}) ${deduplicate ? "ON CONFLICT (user_id, competency_id, criteria_version, status, evidence_fingerprint) DO NOTHING RETURNING id" : ""}`,
          columns.map((column) => (row as unknown as Record<string, unknown>)[column]),
        )
      ).rows,
    );
  }
  return results;
}

async function applyMigration(sql: TestSql, tag: string) {
  const source = await readFile(
    path.join(import.meta.dirname, "../../drizzle", `${tag}.sql`),
    "utf8",
  );
  await sql.client.query("BEGIN");
  try {
    for (const statement of source.split("--> statement-breakpoint")) {
      if (statement.trim()) await sql.client.query(statement);
    }
    await sql.client.query("COMMIT");
  } catch (error) {
    await sql.client.query("ROLLBACK");
    throw error;
  }
}

async function withMigrationDatabase(run: (sql: TestSql) => Promise<void>) {
  // Historical source migrations include public.users; never apply them to Life OS.
  // This newly created, uniquely named database is the only database removed here.
  const databaseName = `vitest_evidence_${randomUUID().replaceAll("-", "")}_test`;
  const admin = new Client({ connectionString: databaseUrl! });
  let created = false;
  let isolated: Client | undefined;
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    const isolatedUrl = new URL(databaseUrl!);
    isolatedUrl.pathname = `/${databaseName}`;
    isolated = new Client({ connectionString: isolatedUrl.toString() });
    await isolated.connect();
    await run(makeSql(isolated));
  } finally {
    try {
      await isolated?.end();
      if (created) await admin.query(`DROP DATABASE "${databaseName}"`);
    } finally {
      await admin.end();
    }
  }
}

describe.skipIf(!databaseUrl)("competency evidence migration", () => {
  it("preserves pre-fingerprint history, canonical deduplication, and repeatability", async () => {
    await withMigrationDatabase(async (sql) => {
      const journal = JSON.parse(
        await readFile(path.join(import.meta.dirname, "../../drizzle/meta/_journal.json"), "utf8"),
      ) as { entries: { idx: number; tag: string }[] };
      for (const migration of journal.entries.filter(({ idx }) => idx <= 6)) {
        await applyMigration(sql, migration.tag);
      }

      await sql`INSERT INTO users (id) VALUES ('migration-owner'), ('migration-other')`;
      const summary = "한글 증거 이력을 날짜와 깊이가 달라도 모두 보존합니다.";
      const fixture = (overrides: Partial<EvidenceFixture> = {}): EvidenceFixture => ({
        id: randomUUID(),
        user_id: "migration-owner",
        competency_id: "competency-migration",
        criteria_version: 1,
        demonstrated_depth: 4,
        status: "self_verified",
        evidence_summary: summary,
        evidence_url: null,
        completed_at: new Date("2026-08-01T00:00:00Z"),
        updated_at: new Date("2026-08-01T00:00:00Z"),
        ...overrides,
      });
      const oldest = fixture();
      const representative = fixture({
        id: "ffffffff-ffff-4fff-bfff-ffffffffffff",
        completed_at: new Date("2026-08-03T00:00:00Z"),
        updated_at: new Date("2026-08-04T00:00:00Z"),
      });
      const fixtures = [
        oldest,
        fixture({ completed_at: new Date("2026-08-02T00:00:00Z") }),
        fixture({ completed_at: representative.completed_at }),
        fixture({
          ...representative,
          id: "00000000-0000-4000-8000-000000000001",
        }),
        representative,
        fixture({
          demonstrated_depth: 3,
          completed_at: new Date("2026-08-05T00:00:00Z"),
        }),
      ];
      const canonicalRepresentatives = [representative];

      // The unique key must still distinguish owner, competency, version,
      // status, and URL, even when the summary is identical.
      for (const variation of [
        { user_id: "migration-other" },
        { competency_id: "competency-other" },
        { criteria_version: 2 },
        { status: "submitted" },
        { evidence_url: "https://example.com/증거?attempt=1" },
      ]) {
        const row = fixture(variation);
        fixtures.push(row);
        canonicalRepresentatives.push(row);
      }

      // Cover the complete ECMAScript whitespace set, and nearby characters
      // that PostgreSQL may classify differently from JavaScript.
      const whitespace = [
        0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
        0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
        0xfeff,
      ];
      for (const codePoint of [...whitespace, 0x85, 0x200b]) {
        const character = String.fromCodePoint(codePoint);
        const row = fixture({
          competency_id: `competency-whitespace-${codePoint}`,
          evidence_summary: `${character}${summary.replaceAll(" ", character)}${character}`,
        });
        fixtures.push(row);
        canonicalRepresentatives.push(row);
      }
      await insertFixture(sql, fixtures);
      const before = await sql<EvidenceFixture[]>`
        SELECT * FROM competency_evidence ORDER BY id
      `;

      await applyMigration(sql, "0007_flawless_the_renegades");
      // Reproduce an existing canonical hash on a non-representative row.
      // A single UPDATE can violate the immediate unique index in this case.
      const canonical = createEvidenceFingerprint(summary, null);
      await sql`
        UPDATE competency_evidence SET evidence_fingerprint = ${canonical}
        WHERE id = ${oldest.id}
      `;
      await applyMigration(sql, "0008_backfill_evidence_fingerprints");
      await applyMigration(sql, "0009_smooth_masque");

      const after = await sql<StoredEvidence[]>`
        SELECT * FROM competency_evidence ORDER BY id
      `;
      expect(after).toHaveLength(fixtures.length);
      expect(
        after.map((row) => {
          const { evidence_fingerprint, ...history } = row;
          expect(evidence_fingerprint).toMatch(/^[a-f0-9]{64}$/);
          return history;
        }),
      ).toEqual(before);
      expect(
        new Set(
          after.map((row) =>
            JSON.stringify([
              row.user_id,
              row.competency_id,
              row.criteria_version,
              row.status,
              row.evidence_fingerprint,
            ]),
          ),
        ).size,
      ).toBe(fixtures.length);

      for (const row of canonicalRepresentatives) {
        const fingerprint = createEvidenceFingerprint(row.evidence_summary, row.evidence_url);
        expect(after.find(({ id }) => id === row.id)?.evidence_fingerprint).toBe(fingerprint);
        const duplicate = await insertFixture(
          sql,
          [
            {
              ...row,
              id: randomUUID(),
              evidence_fingerprint: fingerprint,
            },
          ],
          true,
        );
        expect(duplicate).toHaveLength(0);
      }

      await applyMigration(sql, "0008_backfill_evidence_fingerprints");
      expect(await sql`SELECT * FROM competency_evidence ORDER BY id`).toEqual(after);

      // A later legacy import changes the representative. Reapplying must
      // release the old canonical key before assigning it to the new row.
      const imported = fixture({
        completed_at: new Date("2026-08-06T00:00:00Z"),
      });
      await insertFixture(sql, [imported]);
      await applyMigration(sql, "0008_backfill_evidence_fingerprints");
      const final = await sql<StoredEvidence[]>`
        SELECT * FROM competency_evidence ORDER BY id
      `;
      expect(final).toHaveLength(fixtures.length + 1);
      expect(final.find(({ id }) => id === imported.id)?.evidence_fingerprint).toBe(canonical);
      expect(final.find(({ id }) => id === representative.id)?.evidence_fingerprint).not.toBe(
        canonical,
      );
    });
  }, 30_000);
});
