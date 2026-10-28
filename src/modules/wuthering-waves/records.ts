import { z } from "zod";

import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";
import { createGameRecordSchema } from "@/modules/game-hub/schemas";
import type { GameRecord, GameRecordInput } from "@/modules/game-hub/types";

export const WUWA_PROFILE = getGameProfile("wuthering-waves")!;
export const wuwaRecordInputSchema = createGameRecordSchema(WUWA_PROFILE);

export function createWuwaBuild(resonator?: { id: string; name: string }, version = ""): GameRecordInput {
  const input = createEmptyGameRecord(WUWA_PROFILE);
  return {
    ...input,
    title: resonator ? `${resonator.name} 빌드` : "새 공명자 빌드",
    fields: { ...input.fields, clientId: crypto.randomUUID(), resonatorId: resonator?.id ?? "", resonator: resonator?.name ?? "", version },
  };
}

/** Copy every declared legacy field and table, without leaking server metadata into a save. */
export function toWuwaRecordInput(record: GameRecordInput): GameRecordInput {
  return {
    title: record.title, status: record.status, notes: record.notes,
    fields: { ...record.fields },
    tables: Object.fromEntries(Object.entries(record.tables).map(([key, rows]) => [key, rows.map((row) => ({ ...row }))])),
  };
}

export function updateWuwaField(input: GameRecordInput, key: string, value: string): GameRecordInput {
  return { ...input, fields: { ...input.fields, [key]: value } };
}

export function updateWuwaTable(input: GameRecordInput, key: string, rows: Array<Record<string, string>>): GameRecordInput {
  return { ...input, tables: { ...input.tables, [key]: rows.map((row) => ({ ...row })) } };
}

const metadataSchema = z.object({ id: z.uuid(), gameKey: z.literal("wuthering-waves"), updatedAt: z.iso.datetime() });

export function readWuwaRecord(value: unknown): GameRecord {
  const metadata = metadataSchema.parse(value);
  const input = { ...value as Record<string, unknown> };
  delete input.id; delete input.gameKey; delete input.updatedAt;
  return { ...wuwaRecordInputSchema.parse(input), ...metadata };
}

export function readWuwaRecords(value: unknown): GameRecord[] {
  return z.object({ records: z.array(z.unknown()) }).parse(value).records.map(readWuwaRecord);
}

export function readWuwaSave(value: unknown): GameRecord {
  return readWuwaRecord(z.object({ record: z.unknown() }).parse(value).record);
}
