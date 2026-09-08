import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const directory = fileURLToPath(new URL("..", import.meta.url));
const database = "migration_" + Date.now();
const docker = [
  "compose",
  "-f",
  path.join(directory, "docker-compose.yml"),
  "-p",
  "guided-data-reliability",
  "exec",
  "-T",
  "postgres",
];
const run = (args) =>
  execFileSync("docker", [...docker, ...args], {
    encoding: "utf8",
    timeout: 30000,
  });
const query = (sql) =>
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
const file = (name) =>
  execFileSync(
    "docker",
    [...docker, "psql", "-U", "lab", "-d", database, "-v", "ON_ERROR_STOP=1"],
    {
      input: readFileSync(path.join(directory, name)),
      encoding: "utf8",
      timeout: 30000,
    },
  );
let created = false;
const phases = [];
try {
  run(["createdb", "-U", "lab", database]);
  created = true;
  file("sql/00-schema.sql");
  const has = (column) =>
    query(
      `SELECT count(*) FROM information_schema.columns WHERE table_name='transfers' AND column_name='${column}'`,
    );
  file("migrations/001_add_external_ref.up.sql");
  assert.equal(has("external_ref"), "1");
  phases.push("up: external_ref exists");
  file("migrations/001_add_external_ref.down.sql");
  assert.equal(has("external_ref"), "0");
  phases.push("down: external_ref absent (empty lab only)");
  file("migrations/001_add_external_ref.up.sql");
  query(
    "SELECT lab_transfer('migration-transfer','alice','bob',30); UPDATE transfers SET external_ref='external-001' WHERE id='migration-transfer'",
  );
  file("migrations/002_forward_fix_transfer_state.sql");
  assert.equal(
    query(
      "SELECT external_ref||':'||state FROM transfers WHERE id='migration-transfer'",
    ),
    "external-001:posted",
  );
  phases.push("forward: existing external_ref preserved, state posted");
  console.log(JSON.stringify({ database, phases, passed: true }, null, 2));
} finally {
  if (created) run(["dropdb", "-U", "lab", database]);
}
