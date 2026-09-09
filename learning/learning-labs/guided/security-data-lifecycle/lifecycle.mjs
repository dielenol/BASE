import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

// A deliberately tiny training inventory, NOT a live CVE database or full SBOM.
export const trainingInventory = [
  {
    name: "training-parser",
    version: "1",
    license: "MIT",
    source: "training-registry",
  },
];

export function inspectInventory(inventory) {
  return inventory.flatMap((item) => {
    const findings = [];
    if (item.name === "training-parser" && item.version === "1") {
      findings.push({
        component: item.name,
        code: "TRAINING-001",
        severity: "high",
        action: "upgrade-to-2-and-retest",
      });
    }
    if (!["MIT", "Apache-2.0"].includes(item.license)) {
      findings.push({
        component: item.name,
        code: "LICENSE-REVIEW",
        severity: "review",
        action: "obtain-human-review",
      });
    }
    if (item.source !== "training-registry") {
      findings.push({
        component: item.name,
        code: "SOURCE-REVIEW",
        severity: "review",
        action: "verify-origin",
      });
    }
    return findings;
  });
}

export function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function verifyArtifact(content, manifest) {
  // A hash detects a changed file relative to a trusted manifest. It does not
  // authenticate the builder or protect a simultaneously replaced manifest.
  return manifest.sha256 === digest(content);
}

export function minimizeEvent(input) {
  if (
    !/^event-[a-z0-9-]+$/.test(input.id) ||
    !["started", "completed"].includes(input.action)
  ) {
    throw new Error("INVALID_EVENT");
  }
  const timestamp = Date.parse(input.createdAt);
  if (!Number.isFinite(timestamp)) throw new Error("INVALID_DATE");
  return {
    id: input.id,
    action: input.action,
    createdAt: new Date(timestamp).toISOString(),
  };
}

export function applyRetention(events, now, retentionDays) {
  const nowMs = Date.parse(now);
  if (
    !Number.isFinite(nowMs) ||
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 365
  ) {
    throw new Error("INVALID_RETENTION_POLICY");
  }
  const cutoff = nowMs - retentionDays * 86_400_000;
  return events.filter((event) => {
    const time = Date.parse(event.createdAt);
    if (!Number.isFinite(time) || time > nowMs)
      throw new Error("INVALID_EVENT_TIME");
    return time >= cutoff;
  });
}

// Directory is an isolated, caller-owned temporary lab directory, never a
// service DB or a path supplied by a remote user. Only synthetic records enter.
export async function runDataDrill(directory) {
  const events = [
    minimizeEvent({
      id: "event-old",
      action: "started",
      createdAt: "2026-01-01T00:00:00Z",
      email: "synthetic@example.invalid",
    }),
    minimizeEvent({
      id: "event-delete",
      action: "completed",
      createdAt: "2026-02-01T00:00:00Z",
      prompt: "synthetic-private-text",
    }),
    minimizeEvent({
      id: "event-keep",
      action: "completed",
      createdAt: "2026-02-02T00:00:00Z",
    }),
  ];
  const backupFile = `${directory}/backup.json`;
  const dataFile = `${directory}/events.json`;
  const deletionsFile = `${directory}/deletions.json`;
  await writeFile(backupFile, JSON.stringify(events), {
    flag: "wx",
    mode: 0o600,
  });
  const retained = applyRetention(events, "2026-02-03T00:00:00Z", 7);
  const deletedIds = ["event-delete"];
  await writeFile(deletionsFile, JSON.stringify(deletedIds), {
    flag: "wx",
    mode: 0o600,
  });
  const active = retained.filter((event) => !deletedIds.includes(event.id));
  await writeFile(dataFile, JSON.stringify(active), {
    flag: "wx",
    mode: 0o600,
  });
  // Recover from the older backup: retention and deletion records must still
  // be applied, or deleted personal data can reappear.
  const backup = JSON.parse(await readFile(backupFile, "utf8"));
  const tombstones = JSON.parse(await readFile(deletionsFile, "utf8"));
  const restored = applyRetention(backup, "2026-02-03T00:00:00Z", 7).filter(
    (event) => !tombstones.includes(event.id),
  );
  await writeFile(`${directory}/restored.json`, JSON.stringify(restored), {
    flag: "wx",
    mode: 0o600,
  });
  const audit = {
    action: "retention-delete-restore",
    expired: events.length - retained.length,
    erased: retained.length - active.length,
    restored: restored.length,
  };
  await writeFile(`${directory}/audit.json`, JSON.stringify(audit), {
    flag: "wx",
    mode: 0o600,
  });
  return { events, active, restored, audit };
}
