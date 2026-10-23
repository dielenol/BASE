import { z } from "zod";
import {
  fgoRegionSchema,
  saveFgoAccountSchema,
  FGO_ACCOUNT_MAX_BYTES,
} from "@/modules/fgo/schemas";
import type { FgoAccount, FgoRegion } from "@/modules/fgo/types";

const draftSchema = z
  .object({
    version: z.literal(1),
    userId: z.string().min(1),
    region: fgoRegionSchema,
    payload: saveFgoAccountSchema,
  })
  .strict();

export const fgoDraftKey = (userId: string, region: FgoRegion) =>
  `life-os:fgo-draft:v1:${encodeURIComponent(userId)}:${region}`;

export function readFgoDraft(
  userId: string,
  region: FgoRegion,
): FgoAccount | null {
  const raw = sessionStorage.getItem(fgoDraftKey(userId, region));
  if (raw === null) return null;
  if (raw.length > FGO_ACCOUNT_MAX_BYTES)
    throw new Error("임시 기록이 너무 커서 불러올 수 없어요.");
  const parsed = draftSchema.safeParse(JSON.parse(raw));
  if (
    !parsed.success ||
    parsed.data.userId !== userId ||
    parsed.data.region !== region
  ) {
    throw new Error(
      "임시 기록의 형식 또는 계정 정보가 올바르지 않아 불러오지 않았어요.",
    );
  }
  return {
    region,
    updatedAt: parsed.data.payload.expectedUpdatedAt,
    data: parsed.data.payload.data,
  };
}

export function writeFgoDraft(userId: string, account: FgoAccount) {
  const draft = draftSchema.parse({
    version: 1,
    userId,
    region: account.region,
    payload: { data: account.data, expectedUpdatedAt: account.updatedAt },
  });
  sessionStorage.setItem(
    fgoDraftKey(userId, account.region),
    JSON.stringify(draft),
  );
}

export function clearFgoDraft(userId: string, region: FgoRegion) {
  sessionStorage.removeItem(fgoDraftKey(userId, region));
}
