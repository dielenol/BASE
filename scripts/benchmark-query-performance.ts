/** Run: NODE_OPTIONS=--conditions=react-server pnpm exec tsx scripts/benchmark-query-performance.ts */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { writeFile } from "node:fs/promises";
import { config } from "dotenv";
import type { QueryConfig, QueryResult } from "pg";
import { getPool } from "../src/db/client";
import { GAME_PROFILES, createEmptyGameRecord } from "../src/modules/game-hub/catalog";
import { getGameRecord, listGameRecords, listGameRecordSummaries } from "../src/modules/game-hub/repository";
import { createGameRecordSchema } from "../src/modules/game-hub/schemas";
import { listKnowledge } from "../src/modules/knowledge/repository";
import { searchWorkspacePage } from "../src/modules/search/repository";

config({ path: ".env.local", quiet: true });
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !/_(test|e2e)$/.test(new URL(testUrl).pathname)) throw new Error("Dedicated TEST_DATABASE_URL ending in _test or _e2e is required.");
process.env.DATABASE_URL = testUrl;
const pool = getPool();
const client = await pool.connect();
const fixtureId = randomUUID();
const documentsOnly = process.argv.includes("--documents-only");
const fixtureEmail = `query-benchmark-${fixtureId}@life-os.local`;
type ObservedQuery = { text: string; values: unknown[]; rows: number; bytes: number; rawRows: unknown[] };
const queries: ObservedQuery[] = [];
let recording = false;
const originalQuery = pool.query.bind(pool) as (config: QueryConfig, values?: unknown[]) => Promise<QueryResult>;
pool.query = (async (input: string | QueryConfig, values?: unknown[]) => {
  const result = await originalQuery(typeof input === "string" ? { text: input } : input, values);
  const text = typeof input === "string" ? input : input.text;
  if (recording && /^select\b/i.test(text)) queries.push({ text, values: values ?? [], rows: result.rowCount ?? result.rows.length, bytes: 0, rawRows: result.rows });
  return result;
}) as typeof pool.query;
const round = (value: number) => Math.round(value * 100) / 100;
function planSummary(node: Record<string, unknown>): Record<string, unknown> {
  return { node: node["Node Type"], relation: node["Relation Name"], rows: node["Actual Rows"], loops: node["Actual Loops"], rowsRemoved: node["Rows Removed by Filter"], sharedHits: node["Shared Hit Blocks"], sharedReads: node["Shared Read Blocks"], ...(Array.isArray(node.Plans) ? { children: node.Plans.map((child) => planSummary(child)) } : {}) };
}
const report: { context: Record<string, unknown>; measurements: Array<Record<string, unknown>>; assertions: string[] } = { context: { measuredAt: new Date().toISOString(), fixtureOnly: true, repetitions: 3, times: "repository wall time including PostgreSQL + projection/validation; warm local DB; not HTTP/browser time" }, measurements: [], assertions: [] };
async function measure<T>(name: string, operation: () => Promise<T>, assertResult: (value: T) => void) {
  await operation();
  const samples: number[] = [];
  let value!: T;
  queries.length = 0; recording = true;
  try { for (let index = 0; index < 3; index += 1) { const started = performance.now(); value = await operation(); samples.push(performance.now() - started); assertResult(value); } }
  finally { recording = false; }
  const recorded = queries.slice(0, queries.length / 3);
  for (const query of recorded) query.bytes = Buffer.byteLength(JSON.stringify(query.rawRows));
  const plans = await Promise.all(recorded.map(async (query) => {
    const rows = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.text}`, query.values);
    const plan = rows.rows[0]["QUERY PLAN"][0];
    return { projection: query.text.split(/\bfrom\b/i)[0], returnedRows: query.rows, transferredBytes: query.bytes, executionMs: plan["Execution Time"], plan: planSummary(plan.Plan) };
  }));
  const sorted = samples.toSorted((a, b) => a - b);
  const result = { name, samplesMs: samples.map(round), medianMs: round(sorted[1]), maxMs: round(sorted[2]), responseBytes: Buffer.byteLength(JSON.stringify(value)), databaseRows: recorded.reduce((sum, query) => sum + query.rows, 0), databaseBytes: recorded.reduce((sum, query) => sum + query.bytes, 0), plans };
  report.measurements.push(result);
  console.log(JSON.stringify({ name, medianMs: result.medianMs, maxMs: result.maxMs, responseBytes: result.responseBytes, databaseRows: result.databaseRows, databaseBytes: result.databaseBytes }));
  return { result, value };
}
try {
  await client.query("insert into users(id,email) values($1,$2)", [fixtureId, fixtureEmail]);
  if (!documentsOnly) {
  const profile = GAME_PROFILES[0];
  const input = { ...createEmptyGameRecord(profile), title: "Benchmark record", notes: "Long note ".repeat(1500) };
  input.tables.goals = Array.from({ length: 40 }, (_, index) => ({ target: `Goal ${index} ${"x".repeat(500)}`, state: index % 2 ? "필요" : "완료" }));
  createGameRecordSchema(profile).parse(input);
  const collectionId = randomUUID();
  await client.query("insert into collections(id,user_id,name,schema) values($1,$2,$3,$4)", [collectionId, fixtureId, "Benchmark", JSON.stringify({ kind: "game-workspace", version: 1, gameKey: profile.key })]);
  const { title: _title, ...values } = input; void _title;
  await client.query("insert into collection_records(user_id,collection_id,title,values,updated_at) select $1,$2,'Benchmark record '||n,$3::jsonb,now()-n*interval '1 millisecond' from generate_series(1,500) n", [fixtureId, collectionId, JSON.stringify(values)]);
  const summary = await measure("game500:summary", () => listGameRecordSummaries(fixtureId, profile.key), (rows) => { assert.equal(rows.length, 500); assert.ok(rows.every((row) => !("tables" in row) && !("notes" in row))); });
  const detail = await measure("game500:selected-detail", () => getGameRecord(fixtureId, profile.key, summary.value[0].id), (row) => { assert.ok(row); assert.equal(row.notes, input.notes); });
  const full = await measure("game500:full-contract-baseline", () => listGameRecords(fixtureId, profile.key), (rows) => assert.equal(rows.length, 500));
  assert.ok(summary.result.responseBytes + detail.result.responseBytes < full.result.responseBytes / 10);
  report.assertions.push("500 summary rows + one selected detail transfer less than 10% of legacy full-list payload; summary contains no full tables/notes.");
  const reusedSchema = createGameRecordSchema(profile);
  const reusableStart = performance.now(); for (let index = 0; index < 500; index += 1) reusedSchema.parse(input);
  const reusedMs = performance.now() - reusableStart;
  const rebuiltStart = performance.now(); for (let index = 0; index < 500; index += 1) createGameRecordSchema(profile).parse(input);
  report.measurements.push({ name: "game500:pure-schema", reusedSchemaMs: round(reusedMs), rebuiltPerRowMs: round(performance.now() - rebuiltStart), constructionsBefore: 500, constructionsAfter: 1 });
  }
  const previewBytes: number[] = [];
  for (const count of [100, 1000, 5000]) {
    await client.query("delete from documents where user_id=$1", [fixtureId]);
    await client.query("insert into documents(user_id,title,slug,plain_text,body,updated_at) select $1,'Benchmark document '||n,'benchmark-'||n,repeat('large plain text ',2000),jsonb_build_object('text',repeat('large editor body ',2000)),now()-n*interval '1 millisecond' from generate_series(1,$2::int) n", [fixtureId, count]);
    const page = await measure(`knowledge${count}:preview30`, () => listKnowledge(fixtureId, {}, { pageSize: 30, plainText: "preview" }), (value) => { assert.equal(value.documents.length, 30); assert.ok(value.nextCursor); assert.ok(value.documents.every((row) => row.plainText.length === 280 && !("body" in row))); });
    assert.equal(page.result.databaseRows, 31); previewBytes.push(page.result.responseBytes);
    const next = await listKnowledge(fixtureId, {}, { pageSize: 30, plainText: "preview", cursor: page.value.nextCursor! });
    assert.equal(new Set([...page.value.documents, ...next.documents].map((row) => row.id)).size, 60);
  }
  assert.ok(Math.max(...previewBytes) < Math.min(...previewBytes) * 1.1);
  report.assertions.push("100/1,000/5,000 document scopes all return 30 previews, query only 31 document rows, exclude editor body, and keep response bytes within 10%; next cursor has no overlap.");
  if (!documentsOnly) {
  await client.query("insert into tasks(user_id,title,notes,updated_at) select $1,'Benchmark needle '||n,repeat('large task note ',1000),now()-n*interval '1 millisecond' from generate_series(1,10000) n", [fixtureId]);
  const search = await measure("search10000:task-page30", () => searchWorkspacePage(fixtureId, "Benchmark needle", { type: "task", limit: 30 }), (value) => { assert.equal(value.results.length, 30); assert.equal(value.nextOffset, 30); assert.ok(value.results.every((row) => !("notes" in row))); });
  assert.equal(search.result.databaseRows, 31); assert.ok(search.result.databaseBytes < 10000);
  const next = await searchWorkspacePage(fixtureId, "Benchmark needle", { type: "task", limit: 30, offset: 30 });
  assert.equal(new Set([...search.value.results, ...next.results].map((row) => row.id)).size, 60);
  report.assertions.push("10,000 task search scope projects only id/title and transfers 31 DB rows (<10KB), returning 30 links with no body/notes and no overlap on the next page.");
  }
  const outputPath = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
  if (outputPath) await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ pureSchema: report.measurements.find((row) => row.name === "game500:pure-schema"), assertions: report.assertions, outputPath: outputPath ?? null }));
} finally {
  recording = false;
  await client.query("delete from users where id=$1 and email=$2", [fixtureId, fixtureEmail]);
  const remaining = await client.query("select count(*)::int as count from users where id=$1", [fixtureId]);
  assert.equal(remaining.rows[0].count, 0, "Fixture cleanup must remove only the generated user and its cascading records.");
  client.release(); await pool.end();
}
