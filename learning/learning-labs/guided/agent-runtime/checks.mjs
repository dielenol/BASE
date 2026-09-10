import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { approve, cleanup, createWorkspace, inspect, readJob, resume } from "./runtime.mjs";

const entry = fileURLToPath(new URL("./runtime.mjs", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [entry, ...args], { encoding: "utf8", timeout: 5000 });
const changeJob = (root, change) => {
  const state = readJob(root);
  change(state);
  writeFileSync(path.join(root, "job.json"), JSON.stringify(state));
};

test("new processes resume persisted checkpoints, including crash after effect without duplicate", () => {
  const initialized = run("init");
  assert.equal(initialized.status, 0, initialized.stderr);
  const root = initialized.stdout.trim();
  try {
    assert.equal(run("resume", root).status, 1);
    assert.equal(inspect(root).effects, 0);
    assert.equal(run("approve", root).status, 0);
    const crashed = run("crash-after-effect", root);
    assert.equal(crashed.status, 70, crashed.stderr);
    const interrupted = inspect(root);
    assert.equal(interrupted.status, "running");
    assert.equal(interrupted.effects, 1);
    const effectBefore = readFileSync(path.join(root, "notes/result.txt"), "utf8");
    const resumed = run("resume", root);
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal(inspect(root).status, "complete");
    assert.equal(inspect(root).effects, 1);
    assert.equal(readFileSync(path.join(root, "notes/result.txt"), "utf8"), effectBefore);
    assert.ok(readJob(root).trace.some((step) => step.event === "effect-reused"));
    const pids = new Set(readJob(root).trace.filter((step) => step.event === "resumed").map((step) => step.pid));
    assert.equal(pids.size, 2, "resume must occur in two different OS processes");
    assert.equal(run("resume", root).status, 0);
    assert.equal(inspect(root).effects, 1);
  } finally { cleanup(root); }
});

test("changed, missing, and expired approval cannot cause a write", async () => {
  for (const mutation of [
    (state) => { state.approval = null; },
    (state) => { state.proposal.text = "different proposal"; },
    (state) => { state.approval.expiresAt = 0; },
  ]) {
    const root = createWorkspace();
    try {
      approve(root);
      changeJob(root, mutation);
      await assert.rejects(resume(root), /APPROVAL_INVALID/);
      assert.equal(inspect(root).effects, 0);
      approve(root);
      await resume(root);
      assert.equal(inspect(root).effects, 1);
    } finally { cleanup(root); }
  }
  const expiringRoot = createWorkspace({ slow: true });
  try {
    approve(expiringRoot, Date.now() - 299_950);
    await assert.rejects(resume(expiringRoot, { timeoutMs: 1000 }), /APPROVAL_INVALID/);
    assert.equal(inspect(expiringRoot).effects, 0, "approval must still be valid after the tool wait");
  } finally { cleanup(expiringRoot); }
});

test("path traversal, absolute paths, unlisted tools and symlink escapes are rejected", async () => {
  for (const proposalChange of [
    { path: "../outside.txt" },
    { path: "/tmp/outside.txt" },
    { tool: "shell" },
  ]) {
    const root = createWorkspace();
    try {
      approve(root);
      changeJob(root, (state) => Object.assign(state.proposal, proposalChange));
      await assert.rejects(resume(root), /PATH_DENIED|TOOL_DENIED/);
      assert.equal(readJob(root).status, "blocked");
    } finally { cleanup(root); }
  }
  for (const targetType of ["directory", "file"]) {
    const root = createWorkspace();
    const outside = mkdtempSync(path.join(tmpdir(), "learning-agent-sentinel-"));
    try {
      writeFileSync(path.join(outside, "result.txt"), "untouched");
      approve(root);
      if (targetType === "directory") {
        rmSync(path.join(root, "notes"), { recursive: true });
        symlinkSync(outside, path.join(root, "notes"));
      } else symlinkSync(path.join(outside, "result.txt"), path.join(root, "notes/result.txt"));
      await assert.rejects(resume(root), /PATH_DENIED|UNSAFE_FILE/);
      assert.equal(readFileSync(path.join(outside, "result.txt"), "utf8"), "untouched");
    } finally {
      cleanup(root);
      rmSync(outside, { recursive: true });
    }
  }
});

test("timeout and cancellation stop the bounded tool before effects; fresh approval permits retry", async () => {
  for (const command of ["resume", "cancel"]) {
    const root = createWorkspace({ slow: true });
    try {
      approve(root);
      const result = run(command, root);
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, command === "cancel" ? /CANCELLED/ : /TIMEOUT/);
      assert.equal(inspect(root).effects, 0);
      assert.equal(readJob(root).trace.at(-1).reason, command === "cancel" ? "CANCELLED" : "TIMEOUT");
      changeJob(root, (state) => { state.proposal.delayMs = 1; });
      approve(root);
      await resume(root);
      assert.equal(inspect(root).effects, 1);
    } finally { cleanup(root); }
  }
});

test("conflicting existing receipt blocks replay instead of overwriting evidence", async () => {
  const root = createWorkspace();
  try {
    approve(root);
    writeFileSync(path.join(root, "notes/result.txt"), "not this approved effect");
    await assert.rejects(resume(root), /EFFECT_CONFLICT/);
    assert.equal(readFileSync(path.join(root, "notes/result.txt"), "utf8"), "not this approved effect");
  } finally { cleanup(root); }
});

test("a slow durable checkpoint does not consume the tool timeout budget", async (t) => {
  const root = createWorkspace();
  const originalWrite = fs.writeFileSync;
  let delayedCheckpoints = 0;
  try {
    approve(root);
    t.mock.method(fs, "writeFileSync", function (filename, data, ...options) {
      if (String(filename).startsWith(path.join(root, "state-"))
        && JSON.parse(String(data)).status === "running") {
        delayedCheckpoints += 1;
        // Deterministically exceed the 100ms tool budget during checkpoint I/O.
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
      }
      return originalWrite.call(this, filename, data, ...options);
    });
    syncBuiltinESMExports();
    await resume(root);
    assert.equal(delayedCheckpoints, 1);
    assert.equal(inspect(root).status, "complete");
    assert.equal(inspect(root).effects, 1);
    await resume(root);
    assert.equal(inspect(root).effects, 1, "checkpoint recovery must not duplicate the effect");
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    cleanup(root);
  }
});

test("checkpoint write failures and pre-aborted attempts cannot create effects", async (t) => {
  for (const failure of ["CHECKPOINT_WRITE_FAILED", "CANCELLED"]) {
    const root = createWorkspace();
    const controller = new AbortController();
    const originalWrite = fs.writeFileSync;
    try {
      approve(root);
      if (failure === "CHECKPOINT_WRITE_FAILED") {
        t.mock.method(fs, "writeFileSync", function (filename, data, ...options) {
          if (String(filename).startsWith(path.join(root, "state-"))
            && JSON.parse(String(data)).status === "running") {
            throw new Error("CHECKPOINT_WRITE_FAILED");
          }
          return originalWrite.call(this, filename, data, ...options);
        });
        syncBuiltinESMExports();
      } else controller.abort();
      await assert.rejects(resume(root, { signal: controller.signal }), new RegExp(failure));
      assert.equal(inspect(root).effects, 0);
      assert.equal(readJob(root).status, "blocked");
      assert.equal(readJob(root).trace.at(-1).reason, failure);
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
      cleanup(root);
    }
  }
});
