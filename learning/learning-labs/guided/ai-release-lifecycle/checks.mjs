import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { cleanup, readState } from "./lifecycle.mjs";

const entry = fileURLToPath(new URL("./lifecycle.mjs", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: "utf8", timeout: 5000 });

test("persisted fixture lifecycle blocks bad release and turns observed failure into regression before rollback", () => {
  const initialized = run("init");
  assert.equal(initialized.status, 0, initialized.stderr);
  const root = initialized.stdout.trim();
  try {
    assert.equal(readState(root).active, "baseline");
    assert.equal(run("release", root, "candidate-good").status, 1);
    const bad = run("evaluate", root, "candidate-bad");
    assert.equal(bad.status, 2, bad.stderr);
    assert.equal(JSON.parse(bad.stdout).passed, false);
    assert.match(run("release", root, "candidate-bad").stderr, /RELEASE_BLOCKED/);
    assert.equal(readState(root).active, "baseline");
    assert.equal(run("evaluate", root, "candidate-good").status, 0);
    assert.equal(run("release", root, "candidate-good").status, 0);
    assert.equal(readState(root).active, "candidate-good");
    assert.equal(run("observe", root).status, 0);
    assert.equal(run("add-regression", root).status, 0);
    const updated = readState(root);
    assert.equal(updated.failures[0].classification, "incorrect-guess");
    assert.equal(updated.cases.length, 3);
    assert.equal(updated.datasetVersion, "release-eval-v2");
    assert.match(run("release", root, "candidate-good").stderr, /EVAL_REQUIRED_OR_STALE/);
    assert.match(run("rollback", root).stderr, /EVAL_REQUIRED_OR_STALE/);
    const regression = run("evaluate", root, "candidate-good");
    assert.equal(regression.status, 2);
    assert.equal(JSON.parse(regression.stdout).rows.find((row) => row.id === "observed-ambiguous-scope").correct, false);
    assert.equal(run("evaluate", root, "baseline").status, 0);
    assert.equal(run("rollback", root).status, 0);
    const final = readState(root);
    assert.equal(final.active, "baseline");
    assert.equal(final.previous, null);
    assert.equal(final.history.at(-1).event, "rolled-back");
    assert.equal(final.reports.baseline.datasetVersion, "release-eval-v2");
    assert.equal(final.reports.baseline.evidenceClass, "deterministic-provider-fixture");
    assert.equal(run("observe", root).status, 1, "baseline must abstain on the new input");
  } finally { cleanup(root); }
});

test("failure capture and regression promotion have explicit preconditions", () => {
  const root = run("init").stdout.trim();
  try {
    assert.match(run("evaluate", root, "unknown").stderr, /UNKNOWN_BUNDLE/);
    const unavailable = run("evaluate", root, "candidate-unavailable");
    assert.equal(unavailable.status, 2);
    assert.equal(JSON.parse(unavailable.stdout).metrics.errors, 2);
    assert.equal(JSON.parse(unavailable.stdout).rows[0].answer, "I do not know");
    assert.match(run("release", root, "candidate-unavailable").stderr, /RELEASE_BLOCKED/);
    assert.match(run("rollback", root).stderr, /NO_PREVIOUS_RELEASE/);
    assert.match(run("add-regression", root).stderr, /OBSERVED_FAILURE_REQUIRED/);
    assert.match(run("observe", root).stderr, /NO_FAILURE_OBSERVED/);
    assert.equal(readState(root).active, "baseline");
  } finally { cleanup(root); }
});
