import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const marker = "learning-agent-runtime-v1";
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fail = (message) => { throw new Error(message); };

function regularFile(filename) {
  try {
    const stat = lstatSync(filename);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) fail("UNSAFE_FILE");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function workspaceRoot(input) {
  const root = path.resolve(input);
  const parent = realpathSync(tmpdir());
  if (path.dirname(root) !== parent || !/^learning-agent-[a-zA-Z0-9]+$/.test(path.basename(root))) fail("UNOWNED_WORKSPACE");
  if (lstatSync(root).isSymbolicLink() || realpathSync(root) !== root) fail("UNSAFE_WORKSPACE");
  regularFile(path.join(root, ".lab-owner"));
  if (readFileSync(path.join(root, ".lab-owner"), "utf8") !== marker) fail("UNOWNED_WORKSPACE");
  return root;
}

function save(root, state) {
  const destination = path.join(root, "job.json");
  regularFile(destination);
  const temporary = path.join(root, `state-${randomUUID()}.tmp`);
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { flag: "wx", mode: 0o600, flush: true });
  renameSync(temporary, destination);
}

function event(state, name, details = {}) {
  state.trace.push({ sequence: state.trace.length + 1, event: name, pid: process.pid, ...details });
}

export function createWorkspace({ slow = false } = {}) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "learning-agent-")));
  writeFileSync(path.join(root, ".lab-owner"), marker, { flag: "wx", mode: 0o600 });
  mkdirSync(path.join(root, "notes"), { mode: 0o700 });
  const state = {
    id: "job-1",
    status: "awaiting-approval",
    proposal: { tool: "write-note", path: "notes/result.txt", text: "Reviewed learning plan.\n", delayMs: slow ? 200 : 1 },
    approval: null,
    trace: [],
  };
  event(state, "checkpoint-created");
  save(root, state);
  return root;
}

export function readJob(input) {
  const root = workspaceRoot(input);
  regularFile(path.join(root, "job.json"));
  const state = JSON.parse(readFileSync(path.join(root, "job.json"), "utf8"));
  if (state.id !== "job-1" || !Array.isArray(state.trace)) fail("INVALID_CHECKPOINT");
  return state;
}

function permittedTarget(root, proposal) {
  if (proposal.tool !== "write-note") fail("TOOL_DENIED");
  if (proposal.path !== "notes/result.txt") fail("PATH_DENIED");
  if (typeof proposal.text !== "string" || proposal.text.length > 200 || !Number.isInteger(proposal.delayMs) || proposal.delayMs < 0 || proposal.delayMs > 250) fail("INVALID_TOOL_INPUT");
  const directory = path.join(root, "notes");
  if (!lstatSync(directory).isDirectory() || lstatSync(directory).isSymbolicLink() || realpathSync(directory) !== directory) fail("PATH_DENIED");
  const target = path.join(directory, "result.txt");
  regularFile(target);
  return target;
}

export function approve(input, now = Date.now()) {
  const root = workspaceRoot(input);
  const state = readJob(root);
  if (state.status === "complete") fail("ALREADY_COMPLETE");
  permittedTarget(root, state.proposal);
  state.approval = { proposalHash: hash(state.proposal), expiresAt: now + 300_000, actor: "local-learner" };
  state.status = "approved";
  event(state, "approved", { proposalHash: state.approval.proposalHash });
  save(root, state);
  return state;
}

function recordEffect(root, target, state) {
  // An atomic create-if-absent of one deterministic artifact, not an append or external API.
  // This lab permits one runner at a time; it is not a distributed exactly-once protocol.
  const receipt = JSON.stringify({ jobId: state.id, proposalHash: hash(state.proposal), text: state.proposal.text });
  if (existsSync(target)) {
    if (readFileSync(target, "utf8") !== receipt) fail("EFFECT_CONFLICT");
    return "effect-reused";
  }
  const temporary = path.join(root, `effect-${randomUUID()}.tmp`);
  writeFileSync(temporary, receipt, { flag: "wx", mode: 0o600, flush: true });
  try {
    linkSync(temporary, target);
  } finally {
    unlinkSync(temporary);
  }
  return "effect-created";
}

function requireApproval(state) {
  if (!state.approval || state.approval.actor !== "local-learner" || state.approval.proposalHash !== hash(state.proposal) || !Number.isFinite(state.approval.expiresAt) || state.approval.expiresAt <= Date.now()) fail("APPROVAL_INVALID");
}

export async function resume(input, { timeoutMs = 100, signal, afterEffect } = {}) {
  const root = workspaceRoot(input);
  const state = readJob(root);
  if (state.status === "complete") return state;
  const controller = new AbortController();
  const cancel = () => controller.abort("CANCELLED");
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  let timer;
  try {
    const target = permittedTarget(root, state.proposal);
    requireApproval(state);
    state.status = "running";
    event(state, "resumed");
    save(root, state);
    // Bound the cancellable tool wait, not the preceding synchronous disk flush.
    timer = setTimeout(() => controller.abort("TIMEOUT"), timeoutMs);
    await delay(state.proposal.delayMs, undefined, { signal: controller.signal });
    if (controller.signal.aborted) fail(controller.signal.reason);
    requireApproval(state);
    const outcome = recordEffect(root, target, state);
    // The crash command exits this OS process here, before the completion checkpoint.
    afterEffect?.();
    state.status = "complete";
    event(state, outcome);
    event(state, "complete");
    save(root, state);
    return state;
  } catch (error) {
    state.status = "blocked";
    const reason = controller.signal.aborted ? controller.signal.reason : error.message;
    event(state, "blocked", { reason });
    save(root, state);
    throw new Error(reason);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

export function inspect(input) {
  const root = workspaceRoot(input);
  const state = readJob(root);
  const target = permittedTarget(root, state.proposal);
  return { ...state, effects: existsSync(target) ? 1 : 0 };
}

export function cleanup(input) {
  const root = workspaceRoot(input);
  rmSync(root, { recursive: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , command, input] = process.argv;
  try {
    if (command === "init") {
      if (input !== undefined && input !== "slow") fail("USE_INIT_OR_INIT_SLOW");
      console.log(createWorkspace({ slow: input === "slow" }));
    } else if (command === "approve") console.log(JSON.stringify(approve(input)));
    else if (command === "inspect") console.log(JSON.stringify(inspect(input), null, 2));
    else if (command === "cleanup") { cleanup(input); console.log("CLEANED_OWNED_WORKSPACE"); }
    else if (["resume", "crash-after-effect", "cancel"].includes(command)) {
      const controller = new AbortController();
      const cancellationTimer = command === "cancel" ? setTimeout(() => controller.abort(), 5) : undefined;
      try {
        const state = await resume(input, {
          signal: controller.signal,
          afterEffect: command === "crash-after-effect" ? () => process.exit(70) : undefined,
        });
        console.log(JSON.stringify({ status: state.status, effects: inspect(input).effects, pid: process.pid }));
      } finally { clearTimeout(cancellationTimer); }
    } else fail("USAGE: init [slow] | approve|resume|crash-after-effect|cancel|inspect|cleanup WORKSPACE");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
