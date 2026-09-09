import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applyRetention,
  digest,
  inspectInventory,
  minimizeEvent,
  runDataDrill,
  trainingInventory,
  verifyArtifact,
} from "./lifecycle.mjs";

test("training advisory, license and source are independent release blockers", () => {
  assert.equal(inspectInventory(trainingInventory)[0].code, "TRAINING-001");
  assert.deepEqual(
    inspectInventory([{ ...trainingInventory[0], version: "2" }]),
    [],
  );
  assert.deepEqual(
    inspectInventory([
      {
        ...trainingInventory[0],
        version: "2",
        source: "unknown",
        license: "unknown",
      },
    ]).map((finding) => finding.code),
    ["LICENSE-REVIEW", "SOURCE-REVIEW"],
  );
});

test("artifact corruption is detected without claiming trusted provenance", () => {
  const manifest = { sha256: digest("artifact-a") };
  assert.equal(verifyArtifact("artifact-a", manifest), true);
  assert.equal(verifyArtifact("artifact-b", manifest), false);
});

test("minimization rejects malformed input and strips unneeded sensitive fields", () => {
  assert.deepEqual(
    minimizeEvent({
      id: "event-a",
      action: "started",
      createdAt: "2026-02-01",
      email: "private",
      prompt: "secret",
    }),
    { id: "event-a", action: "started", createdAt: "2026-02-01T00:00:00.000Z" },
  );
  assert.throws(
    () => minimizeEvent({ id: "a", action: "write" }),
    /INVALID_EVENT/,
  );
  assert.throws(
    () =>
      minimizeEvent({ id: "event-a", action: "started", createdAt: "invalid" }),
    /INVALID_DATE/,
  );
});

test("retention has an explicit cutoff and refuses invalid/future time", () => {
  const events = ["2026-01-26", "2026-01-27", "2026-02-03"].map(
    (createdAt, index) => ({ id: `event-${index}`, createdAt }),
  );
  assert.deepEqual(
    applyRetention(events, "2026-02-03", 7).map((event) => event.id),
    ["event-1", "event-2"],
  );
  assert.throws(
    () => applyRetention(events, "2026-02-03", 0),
    /INVALID_RETENTION_POLICY/,
  );
  assert.throws(
    () => applyRetention([{ createdAt: "2026-02-04" }], "2026-02-03", 7),
    /INVALID_EVENT_TIME/,
  );
});

test("real file backup restore does not resurrect deleted or expired records", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "learning-data-test-"));
  try {
    const result = await runDataDrill(directory);
    assert.deepEqual(result.active, result.restored);
    assert.deepEqual(result.audit, {
      action: "retention-delete-restore",
      expired: 1,
      erased: 1,
      restored: 1,
    });
    assert.deepEqual(
      JSON.parse(await readFile(`${directory}/restored.json`, "utf8")).map(
        (event) => event.id,
      ),
      ["event-keep"],
    );
    assert.equal(
      (await readFile(`${directory}/backup.json`, "utf8")).includes(
        "synthetic@example.invalid",
      ),
      false,
    );
    await assert.rejects(runDataDrill(directory), { code: "EEXIST" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
