import { z } from "zod";

import { RECORD_STATUSES, type GameField, type GameProfile, type GameRecordInput } from "@/modules/game-hub/types";

export const gameRecordIdSchema = z.uuid();
export const expectedUpdatedAtSchema = z.iso.datetime();
export const deleteGameRecordSchema = z.object({ expectedUpdatedAt: expectedUpdatedAtSchema }).strict();

function fieldSchema(field: GameField) {
  const text = z.string().max(4_000);
  return (field.options
    ? text.refine((value) => value === "" || field.options!.includes(value), "목록에 있는 값을 선택하세요.")
    : text).optional();
}

function fieldsSchema(fields: readonly GameField[]) {
  return z.object(Object.fromEntries(fields.map((field) => [field.key, fieldSchema(field)]))).strict()
    .transform((input) => Object.fromEntries(Object.entries(input).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
}

function recordShape(profile: GameProfile) {
  return {
    title: z.string().trim().min(1, "제목을 입력하세요.").max(120),
    status: z.enum(RECORD_STATUSES),
    fields: fieldsSchema(profile.fields),
    tables: z.object(Object.fromEntries(profile.tables.map((table) => [
      table.key,
      z.array(fieldsSchema(table.columns)).max(40).optional(),
    ]))).strict().transform((input) => Object.fromEntries(Object.entries(input).filter((entry): entry is [string, Array<Record<string, string>>] => Array.isArray(entry[1])))),
    notes: z.string().max(20_000),
  };
}

function checkTextBudget(input: GameRecordInput, context: z.RefinementCtx) {
  const { title, status, fields, tables, notes } = input;
  const size = JSON.stringify({ title, status, fields, tables, notes }).length;
  if (size > 150_000) context.addIssue({ code: "custom", message: "기록이 너무 큽니다. 표의 행이나 메모를 줄여주세요." });
}

export function createGameRecordSchema(profile: GameProfile): z.ZodType<GameRecordInput> {
  return z.object(recordShape(profile)).strict().superRefine(checkTextBudget);
}

export function createGameRecordUpdateSchema(profile: GameProfile): z.ZodType<GameRecordInput & { expectedUpdatedAt: string }> {
  return z.object({ ...recordShape(profile), expectedUpdatedAt: expectedUpdatedAtSchema }).strict().superRefine(checkTextBudget);
}
