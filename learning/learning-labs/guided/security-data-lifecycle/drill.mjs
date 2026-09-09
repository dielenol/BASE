import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  digest,
  inspectInventory,
  runDataDrill,
  trainingInventory,
  verifyArtifact,
} from "./lifecycle.mjs";

const directory = await mkdtemp(path.join(tmpdir(), "learning-security-data-"));
try {
  const before = inspectInventory(trainingInventory);
  assert.equal(before[0].code, "TRAINING-001");
  const after = inspectInventory(
    trainingInventory.map((item) => ({ ...item, version: "2" })),
  );
  assert.deepEqual(after, []);
  const bytes = await readFile(new URL("./lifecycle.mjs", import.meta.url));
  const manifest = {
    artifact: "lifecycle.mjs",
    sha256: digest(bytes),
    builder: "local-training-only",
  };
  assert.equal(verifyArtifact(bytes, manifest), true);
  assert.equal(
    verifyArtifact(Buffer.concat([bytes, Buffer.from("changed")]), manifest),
    false,
  );
  const result = await runDataDrill(directory);
  assert.deepEqual(result.active, result.restored);
  assert.deepEqual(
    result.restored.map((event) => event.id),
    ["event-keep"],
  );
  assert.equal(
    JSON.stringify(result).includes("synthetic-private-text"),
    false,
  );
  console.log(
    JSON.stringify({
      scope: "synthetic-local-training",
      findingsBefore: before.length,
      findingsAfter: after.length,
      tamperRejected: true,
      manifest,
      ...result.audit,
    }),
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
