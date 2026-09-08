import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const directory = fileURLToPath(new URL("..", import.meta.url));
const args = [
  "compose",
  "-f",
  path.join(directory, "docker-compose.yml"),
  "-p",
  "guided-cache-queue",
  "exec",
  "-T",
  "postgres",
];
const run = (command, input) =>
  execFileSync("docker", [...args, ...command], {
    input,
    encoding: "utf8",
    timeout: 30000,
  });
const query = (database, sql) =>
  run([
    "psql",
    "-U",
    "lab",
    "-d",
    database,
    "-At",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    sql,
  ]).trim();
const snapshotSql =
  "SELECT json_build_object('products', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.id), '[]'::json) FROM products t),'processed_jobs', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.id), '[]'::json) FROM processed_jobs t),'job_effects', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t.job_id), '[]'::json) FROM job_effects t))::text";
const restored = "restore_" + Date.now();
const artifact = path.join(directory, "artifacts", "backup.dump");
let created = false;
let probeCreated = false;
const probe = "recovery_probe_" + Date.now();
try {
  const before = query("operations_lab", snapshotSql);
  const start = performance.now();
  const dump = execFileSync(
    "docker",
    [
      ...args,
      "pg_dump",
      "-U",
      "lab",
      "-d",
      "operations_lab",
      "--format=custom",
      "--no-owner",
      "--no-acl",
    ],
    { timeout: 30000 },
  );
  await mkdir(path.dirname(artifact), { recursive: true });
  await writeFile(artifact, dump, { mode: 0o600 });
  run(["createdb", "-U", "lab", restored]);
  created = true;
  // A write AFTER the backup must be absent from its restored snapshot.
  query(
    "operations_lab",
    `CREATE TABLE ${probe}(id integer PRIMARY KEY); INSERT INTO ${probe} VALUES(1)`,
  );
  probeCreated = true;
  const restoreStart = performance.now();
  execFileSync(
    "docker",
    [
      ...args,
      "pg_restore",
      "-U",
      "lab",
      "-d",
      restored,
      "--no-owner",
      "--no-acl",
      "--exit-on-error",
    ],
    { input: await readFile(artifact), timeout: 30000 },
  );
  const restoreMs = performance.now() - restoreStart;
  const after = query(restored, snapshotSql);
  assert.equal(after, before);
  assert.equal(query(restored, `SELECT to_regclass('${probe}') IS NULL`), "t");
  console.log(
    JSON.stringify(
      {
        source: "operations_lab",
        restored,
        before: JSON.parse(before),
        after: JSON.parse(after),
        postBackupWritesAbsent: 1,
        restoreMs,
        totalMs: performance.now() - start,
        artifact,
        passed: true,
      },
      null,
      2,
    ),
  );
} finally {
  if (probeCreated) query("operations_lab", `DROP TABLE ${probe}`);
  if (created) run(["dropdb", "-U", "lab", restored]);
}
