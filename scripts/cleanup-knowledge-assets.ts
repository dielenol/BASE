import { del } from "@vercel/blob";

import { getPool } from "@/db/client";
import { PublicHttpError } from "@/lib/errors";
import { requireEnv } from "@/lib/env";
import {
  deleteUnusedKnowledgeAsset,
  getUnusedKnowledgeAsset,
  listKnowledgeAssetCleanupCandidates,
} from "@/modules/knowledge/assets";

const apply = process.argv.includes("--apply");
const days = readPositiveInteger("--days", 7);
const limit = readPositiveInteger("--limit", 100);
const olderThan = new Date(Date.now() - days * 24 * 60 * 60 * 1_000);

try {
  const candidates = await listKnowledgeAssetCleanupCandidates({ olderThan, limit });
  let unused = 0;
  let deleted = 0;
  for (const candidate of candidates) {
    try {
      await getUnusedKnowledgeAsset(candidate.userId, candidate.id);
      unused += 1;
      if (apply) {
        await deleteUnusedKnowledgeAsset(candidate.userId, candidate.id, async (pathname) => {
          await del(pathname, { token: requireEnv("BLOB_READ_WRITE_TOKEN") });
        });
        deleted += 1;
      }
    } catch (error) {
      if (
        error instanceof PublicHttpError &&
        (error.code === "ASSET_IN_USE" || error.code === "ASSET_NOT_FOUND")
      ) continue;
      throw error;
    }
  }
  console.log(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    days,
    scanned: candidates.length,
    unused,
    deleted,
  }, null, 2));
} finally {
  await getPool().end();
}

function readPositiveInteger(flag: string, fallback: number) {
  const index = process.argv.indexOf(flag);
  if (index < 0) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${flag}에는 양의 정수가 필요합니다.`);
  return value;
}
