import { readFileSync } from "node:fs";

export function loadSourceRevision(): string {
  try {
    const value = readFileSync(new URL("./source-revision", import.meta.url), "utf8").trim();
    return value || "development";
  } catch {
    return process.env.SOURCE_REVISION?.trim() || "development";
  }
}

export const WORKER_SOURCE_REVISION = loadSourceRevision();
