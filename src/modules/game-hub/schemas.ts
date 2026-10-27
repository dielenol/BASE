import { z } from "zod";

import { RECORD_STATUSES, type GameField, type GameProfile, type GameRecordInput, type GameTable } from "@/modules/game-hub/types";

export const gameRecordIdSchema = z.uuid();
export const expectedUpdatedAtSchema = z.iso.datetime();
export const deleteGameRecordSchema = z.object({ expectedUpdatedAt: expectedUpdatedAtSchema }).strict();

function fieldSchema(field: GameField) {
  const text = z.string().max(4_000).refine((value) => {
    if (field.inputType !== "number" || value.trim() === "") return true;
    if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return false;
    const number = Number(value);
    if (!Number.isFinite(number) || number < (field.min ?? 0) || number > (field.max ?? 1_000_000_000)) return false;
    if (field.step === "any") return true;
    const step = field.step ?? 1;
    const quotient = (number - (field.min ?? 0)) / step;
    return step > 0 && Math.abs(quotient - Math.round(quotient)) < 1e-8;
  }, "숫자 범위와 단위를 확인하세요.");
  return (field.options
    ? text.refine((value) => value === "" || field.options!.includes(value), "목록에 있는 값을 선택하세요.")
    : text).optional();
}

function fieldsSchema(fields: readonly GameField[]) {
  return z.object(Object.fromEntries(fields.map((field) => [field.key, fieldSchema(field)]))).strict()
    .transform((input) => Object.fromEntries(Object.entries(input).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
}

// Retired RimWorld content remains readable and editable with its original bounds.
// Keep these descriptors separate from the active profile so new drafts omit them.
const retiredRimworldFields: readonly GameField[] = [
  { key: "seed", label: "월드 시드 · 정착지" },
  { key: "difficulty", label: "난이도 · 저장 방식" },
  { key: "storyteller", label: "이야기꾼 · 시나리오" },
];
const retiredRimworldTables: ReadonlyArray<Pick<GameTable, "key" | "columns" | "maxRows">> = [
  { key: "journal", maxRows: 40, columns: [{ key: "day", label: "게임 내 날짜" }, { key: "event", label: "사건 · 상황" }, { key: "action", label: "대응 · 결과" }] },
  { key: "colonists", maxRows: 40, columns: [{ key: "name", label: "정착민" }, { key: "role", label: "담당 작업" }, { key: "skills", label: "주요 능력" }, { key: "condition", label: "건강 · 주의 사항" }] },
  { key: "goals", maxRows: 40, columns: [{ key: "target", label: "필요한 준비" }, { key: "state", label: "상태", options: ["필요", "완료"] }] },
];

function recordShape(profile: GameProfile) {
  const fields = profile.key === "rimworld" ? [...profile.fields, ...retiredRimworldFields] : profile.fields;
  const tables = profile.key === "rimworld" ? [...profile.tables, ...retiredRimworldTables] : profile.tables;
  return {
    title: z.string().trim().min(1, "제목을 입력하세요.").max(120),
    status: z.enum(RECORD_STATUSES),
    fields: fieldsSchema(fields),
    tables: z.object(Object.fromEntries(tables.map((table) => [
      table.key,
      z.array(fieldsSchema(table.columns)).max(table.maxRows ?? 40).optional(),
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
