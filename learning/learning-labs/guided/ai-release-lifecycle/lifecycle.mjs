import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const marker = "learning-ai-release-v1";
const fail = (reason) => { throw new Error(reason); };
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
// Includes the local provider implementation; a source edit invalidates a previous evaluation.
const implementationHash = digest(readFileSync(fileURLToPath(import.meta.url), "utf8"));
export const limits = Object.freeze({ correctRate: 1, groundedRate: 1, errors: 0, maxLatencyMs: 50, maxCostUnits: 0 });
export const bundles = Object.freeze({
  baseline: { id: "baseline", model: "fixture-v1", prompt: "cautious-v1", corpus: "handbook-v1", provider: "deterministic-local", license: "self-authored-synthetic" },
  "candidate-bad": { id: "candidate-bad", model: "fixture-v2", prompt: "guess-v1", corpus: "handbook-v1", provider: "deterministic-local", license: "self-authored-synthetic" },
  "candidate-good": { id: "candidate-good", model: "fixture-v2", prompt: "cautious-v2", corpus: "handbook-v1", provider: "deterministic-local", license: "self-authored-synthetic" },
  "candidate-unavailable": { id: "candidate-unavailable", model: "fixture-unavailable", prompt: "cautious-v2", corpus: "handbook-v1", provider: "deterministic-local", license: "self-authored-synthetic" },
});
const baseCases = [
  { id: "known-scope", input: "scope", expected: "name visibility", citation: "scope-1" },
  { id: "unknown-weather", input: "weather", expected: "I do not know", citation: null },
];
const observedCase = { id: "observed-ambiguous-scope", input: "scope???", expected: "I do not know", citation: null };

function getBundle(id) {
  if (!Object.hasOwn(bundles, id)) fail("UNKNOWN_BUNDLE");
  return bundles[id];
}

export function providerFixture(bundleId, input) {
  getBundle(bundleId);
  if (bundleId === "candidate-unavailable") fail("PROVIDER_UNAVAILABLE_FIXTURE");
  if (bundleId === "candidate-bad") return { answer: "invented", citation: "missing-99", latencyMs: 5, costUnits: 0 };
  if (bundleId === "candidate-good" && input === "scope???") return { answer: "guessed scope", citation: "scope-1", latencyMs: 8, costUnits: 0 };
  return input === "scope"
    ? { answer: "name visibility", citation: "scope-1", latencyMs: 8, costUnits: 0 }
    : { answer: "I do not know", citation: null, latencyMs: 6, costUnits: 0 };
}

function currentFingerprint(state, bundleId) {
  return digest({ bundle: getBundle(bundleId), implementationHash, cases: state.cases, datasetVersion: state.datasetVersion, limits });
}

function score(state, bundleId) {
  const rows = state.cases.map((item) => {
    try {
      const actual = providerFixture(bundleId, item.input);
      return { id: item.id, correct: actual.answer === item.expected, grounded: actual.citation === item.citation, error: null, ...actual };
    } catch (error) {
      return { id: item.id, correct: false, grounded: false, error: error.message, answer: "I do not know", citation: null, latencyMs: 0, costUnits: 0 };
    }
  });
  const metrics = {
    correctRate: rows.filter((row) => row.correct).length / rows.length,
    groundedRate: rows.filter((row) => row.grounded).length / rows.length,
    errors: rows.filter((row) => row.error !== null).length,
    maxLatencyMs: Math.max(...rows.map((row) => row.latencyMs)),
    maxCostUnits: Math.max(...rows.map((row) => row.costUnits)),
  };
  const passed = metrics.correctRate >= limits.correctRate && metrics.groundedRate >= limits.groundedRate && metrics.errors <= limits.errors && metrics.maxLatencyMs <= limits.maxLatencyMs && metrics.maxCostUnits <= limits.maxCostUnits;
  return { bundleId, datasetVersion: state.datasetVersion, fingerprint: currentFingerprint(state, bundleId), passed, metrics, limits, rows, evidenceClass: "deterministic-provider-fixture" };
}

function rootFor(input) {
  const root = path.resolve(input);
  if (path.dirname(root) !== realpathSync(tmpdir()) || !/^learning-ai-release-[a-zA-Z0-9]+$/.test(path.basename(root))) fail("UNOWNED_WORKSPACE");
  if (lstatSync(root).isSymbolicLink() || realpathSync(root) !== root) fail("UNSAFE_WORKSPACE");
  const markerPath = path.join(root, ".lab-owner");
  if (!lstatSync(markerPath).isFile() || lstatSync(markerPath).isSymbolicLink() || readFileSync(markerPath, "utf8") !== marker) fail("UNOWNED_WORKSPACE");
  return root;
}

function save(root, state) {
  const temporary = path.join(root, `state-${randomUUID()}.tmp`);
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx", mode: 0o600, flush: true });
  renameSync(temporary, path.join(root, "release-state.json"));
}

export function readState(input) {
  const root = rootFor(input);
  const filename = path.join(root, "release-state.json");
  if (!lstatSync(filename).isFile() || lstatSync(filename).isSymbolicLink() || lstatSync(filename).nlink !== 1) fail("UNSAFE_CHECKPOINT");
  return JSON.parse(readFileSync(filename, "utf8"));
}

export function initialize() {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "learning-ai-release-")));
  writeFileSync(path.join(root, ".lab-owner"), marker, { flag: "wx", mode: 0o600 });
  const state = {
    active: "baseline", previous: null, datasetVersion: "release-eval-v1", cases: structuredClone(baseCases), reports: {}, failures: [],
    history: [{ event: "initialized", active: "baseline" }],
  };
  state.reports.baseline = score(state, "baseline");
  save(root, state);
  return root;
}

export function evaluate(input, bundleId) {
  const root = rootFor(input);
  const state = readState(root);
  const report = score(state, bundleId);
  state.reports[bundleId] = report;
  state.history.push({ event: "evaluated", bundleId, passed: report.passed, datasetVersion: state.datasetVersion });
  save(root, state);
  return report;
}

function requirePassingReport(state, bundleId) {
  getBundle(bundleId);
  const report = state.reports[bundleId];
  if (!report || report.fingerprint !== currentFingerprint(state, bundleId)) fail("EVAL_REQUIRED_OR_STALE");
  if (!report.passed) fail("RELEASE_BLOCKED");
}

export function release(input, bundleId) {
  const root = rootFor(input);
  const state = readState(root);
  requirePassingReport(state, bundleId);
  if (bundleId === state.active) fail("ALREADY_ACTIVE");
  state.previous = state.active;
  state.active = bundleId;
  state.history.push({ event: "released", active: bundleId, previous: state.previous, fingerprint: state.reports[bundleId].fingerprint });
  save(root, state);
  return { active: state.active, previous: state.previous };
}

export function observeFailure(input) {
  const root = rootFor(input);
  const state = readState(root);
  const actual = providerFixture(state.active, observedCase.input);
  const failed = actual.answer !== observedCase.expected || actual.citation !== observedCase.citation;
  if (!failed) fail("NO_FAILURE_OBSERVED");
  if (!state.failures.some((row) => row.id === observedCase.id)) state.failures.push({ id: observedCase.id, bundleId: state.active, actual, source: "synthetic-online-replay", classification: "incorrect-guess" });
  state.history.push({ event: "failure-observed", id: observedCase.id, bundleId: state.active });
  save(root, state);
  return { failureId: observedCase.id, active: state.active, action: "review-and-rollback" };
}

export function addRegression(input) {
  const root = rootFor(input);
  const state = readState(root);
  if (!state.failures.some((row) => row.id === observedCase.id)) fail("OBSERVED_FAILURE_REQUIRED");
  if (state.cases.some((row) => row.id === observedCase.id)) fail("REGRESSION_ALREADY_ADDED");
  state.cases.push(structuredClone(observedCase));
  state.datasetVersion = "release-eval-v2";
  state.history.push({ event: "regression-added", caseId: observedCase.id, datasetVersion: state.datasetVersion });
  save(root, state);
  return { datasetVersion: state.datasetVersion, cases: state.cases.length };
}

export function rollback(input) {
  const root = rootFor(input);
  const state = readState(root);
  if (!state.previous) fail("NO_PREVIOUS_RELEASE");
  requirePassingReport(state, state.previous);
  const failedRelease = state.active;
  state.active = state.previous;
  state.previous = null;
  state.history.push({ event: "rolled-back", active: state.active, failedRelease, fingerprint: state.reports[state.active].fingerprint });
  save(root, state);
  return { active: state.active, failedRelease };
}

export function cleanup(input) { rmSync(rootFor(input), { recursive: true }); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , command, input, bundleId] = process.argv;
  try {
    if (command === "init") console.log(initialize());
    else if (command === "evaluate") {
      const report = evaluate(input, bundleId);
      console.log(JSON.stringify(report, null, 2));
      if (!report.passed) process.exitCode = 2;
    } else if (command === "release") console.log(JSON.stringify(release(input, bundleId)));
    else if (command === "observe") console.log(JSON.stringify(observeFailure(input)));
    else if (command === "add-regression") console.log(JSON.stringify(addRegression(input)));
    else if (command === "rollback") console.log(JSON.stringify(rollback(input)));
    else if (command === "status") console.log(JSON.stringify(readState(input), null, 2));
    else if (command === "cleanup") { cleanup(input); console.log("CLEANED_OWNED_WORKSPACE"); }
    else fail("USAGE: init | evaluate|release WORKSPACE BUNDLE | observe|add-regression|rollback|status|cleanup WORKSPACE");
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
