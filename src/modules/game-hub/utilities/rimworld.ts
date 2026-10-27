import { z } from "zod";
import type { GameRecordInput } from "@/modules/game-hub/types";
import { normalizedName, type GameUtilityDefinition } from "./types";

export const RIMWORLD_UTILITY: GameUtilityDefinition = { extendTables: { mods: { columns: [{ key: "packageId", label: "Package ID", placeholder: "author.modname" }], maxRows: 500 } } };
export const MAX_MOD_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_MODS = 500;
export const MAX_RECORD_BYTES = 150_000;
export type ModRow = Record<string, string>;
export type EnvironmentImport = { mods: ModRow[]; settings?: Record<string, string> };
export const ENVIRONMENT_KEYS = ["version", "dlc"] as const;
const text = z.string().max(4000);
const modSchema = z.object({ packageId: text, name: text.optional(), version: text.optional(), order: text.optional(), notes: text.optional() }).strict();
// Version 1 imports may contain retired colony settings; validate but never apply them.
const settingsSchema = z.object({ version: text.optional(), dlc: text.optional(), seed: text.optional(), difficulty: text.optional(), storyteller: text.optional() }).strict();
const environmentSchema = z.object({ format: z.literal("life-os-rimworld-environment"), version: z.literal(1), settings: settingsSchema, mods: z.array(modSchema).max(MAX_MODS) }).strict();
const activeSettings = (settings: Record<string, string | undefined>): Record<string, string> => Object.fromEntries(
  ENVIRONMENT_KEYS.flatMap((key) => settings[key] === undefined ? [] : [[key, settings[key]]]),
);
const byteLength = (value: string) => new TextEncoder().encode(value).length;
const packageIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/;
const keyOf = (row: ModRow) => normalizedName(row.packageId) ? `id:${normalizedName(row.packageId)}` : normalizedName(row.name) ? `name:${normalizedName(row.name)}` : "";

function validateMods(rows: ModRow[]): ModRow[] {
  if (!rows.length) throw new Error("모드 목록이 비어 있습니다. 활성 모드의 Package ID를 입력하세요.");
  if (rows.length > MAX_MODS) throw new Error(`모드는 최대 ${MAX_MODS}개까지 가져올 수 있습니다. 목록을 나눠 주세요.`);
  const seen = new Set<string>();
  const result = rows.map((row, index) => {
    const packageId = row.packageId?.trim();
    if (!packageId || packageId.length > 4000 || !packageIdPattern.test(packageId)) throw new Error(`${index + 1}번째 모드의 Package ID가 올바르지 않습니다. 영문·숫자·점·밑줄·하이픈으로 입력하세요.`);
    const key = normalizedName(packageId);
    if (seen.has(key)) throw new Error(`중복 Package ID: ${packageId}. 대소문자와 중복 항목을 확인하세요.`);
    seen.add(key);
    return { ...row, packageId, name: row.name || packageId, order: String(index + 1) };
  });
  if (byteLength(JSON.stringify(result)) > MAX_RECORD_BYTES) throw new Error("모드 목록의 저장 용량이 150KB를 넘습니다. 긴 메모를 줄여 주세요.");
  return result;
}

function parseXml(source: string): ModRow[] {
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(source)) throw new Error("DOCTYPE·ENTITY가 있는 XML은 가져올 수 없습니다. ModsConfig.xml의 활성 모드 목록만 사용하세요.");
  if (typeof DOMParser === "undefined") throw new Error("XML 가져오기는 브라우저에서 지원됩니다.");
  const xml = new DOMParser().parseFromString(source, "application/xml");
  if (xml.querySelector("parsererror") || xml.documentElement.tagName !== "ModsConfigData") throw new Error("올바른 ModsConfig.xml이 아닙니다. ModsConfigData 루트와 XML 문법을 확인하세요.");
  const lists = Array.from(xml.documentElement.children).filter((node) => node.tagName === "activeMods");
  if (lists.length !== 1) throw new Error("XML에 activeMods 목록이 정확히 하나 있어야 합니다.");
  const list = lists[0];
  if (Array.from(list.childNodes).some((node) => node.nodeType === 3 && node.textContent?.trim())) throw new Error("activeMods에는 li 항목만 넣어 주세요.");
  return Array.from(list.children).map((node) => {
    if (node.tagName !== "li" || node.children.length || node.attributes.length) throw new Error("activeMods 항목은 속성 없는 li 텍스트여야 합니다.");
    return { packageId: node.textContent ?? "" };
  });
}

export function parseModImport(source: string): EnvironmentImport {
  if (byteLength(source) > MAX_MOD_FILE_BYTES) throw new Error("파일이 2MiB를 넘습니다. ModsConfig.xml 또는 작은 모드 목록을 선택하세요.");
  const trimmed = source.trim().replace(/^\uFEFF/, "");
  if (!trimmed) throw new Error("가져올 내용이 없습니다. 파일을 선택하거나 Package ID 목록을 붙여넣으세요.");
  if (trimmed.startsWith("<")) return { mods: validateMods(parseXml(trimmed)) };
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let json: unknown;
    try { json = JSON.parse(trimmed); } catch { throw new Error("JSON 문법이 올바르지 않습니다. 괄호·쉼표·따옴표를 확인하세요."); }
    if (Array.isArray(json)) {
      const parsed = z.array(z.union([text.transform((packageId) => ({ packageId })), modSchema])).max(MAX_MODS).safeParse(json);
      if (!parsed.success) throw new Error("JSON 배열은 Package ID 문자열 또는 packageId/name/version/notes 모드 객체만 포함해야 합니다 (최대 500개, 값당 4000자).");
      return { mods: validateMods(parsed.data) };
    }
    const parsed = environmentSchema.safeParse(json);
    if (!parsed.success) throw new Error("지원하는 환경 JSON이 아닙니다. Life OS 환경 형식 버전 1, settings, mods를 확인하세요.");
    return { mods: validateMods(parsed.data.mods), settings: activeSettings(parsed.data.settings) };
  }
  return { mods: validateMods(trimmed.split(/\r?\n/).filter((line) => line.trim()).map((packageId) => ({ packageId }))) };
}

export function applyEnvironmentImport(draft: GameRecordInput, imported: EnvironmentImport): GameRecordInput {
  const mods = validateMods(imported.mods);
  const settings = imported.settings ? settingsSchema.safeParse(imported.settings) : undefined;
  if (settings && !settings.success) throw new Error("환경 설정의 값 또는 필드가 올바르지 않습니다.");
  const next = { ...draft, fields: { ...draft.fields, ...(settings?.success ? activeSettings(settings.data) : {}) }, tables: { ...draft.tables, mods } };
  if (byteLength(JSON.stringify(next)) > MAX_RECORD_BYTES) throw new Error("적용 후 기록이 150KB를 넘습니다. 기존 메모나 모드 목록을 줄여 주세요.");
  return next;
}
export function exportEnvironment(draft: GameRecordInput): string {
  const bundle = { format: "life-os-rimworld-environment" as const, version: 1 as const, settings: Object.fromEntries(ENVIRONMENT_KEYS.map((key) => [key, draft.fields[key] ?? ""])), mods: validateMods(draft.tables.mods ?? []) };
  if (!environmentSchema.safeParse(bundle).success) throw new Error("환경 설정이나 모드 필드가 올바르지 않습니다. 값당 4000자 제한을 확인하세요.");
  return JSON.stringify(bundle, null, 2);
}
const xmlEscape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
export function exportModsXml(rows: ModRow[], version = ""): string {
  const mods = validateMods(rows);
  return `<?xml version="1.0" encoding="utf-8"?>\n<ModsConfigData>\n  <version>${xmlEscape(version)}</version>\n  <activeMods>\n${mods.map((row) => `    <li>${xmlEscape(row.packageId)}</li>`).join("\n")}\n  </activeMods>\n</ModsConfigData>\n`;
}
export function exportModList(rows: ModRow[]): string { return validateMods(rows).map((row) => row.packageId).join("\n"); }

export function compareModLists(current: readonly ModRow[], other: readonly ModRow[]) {
  const warnings: string[] = [];
  function index(rows: readonly ModRow[], label: string) {
    const counts = new Map<string, number>();
    rows.forEach((row) => { const key = keyOf(row); counts.set(key, (counts.get(key) ?? 0) + 1); });
    const map = new Map<string, { row: ModRow; position: number }>();
    rows.forEach((row, position) => {
      const key = keyOf(row);
      if (!row.packageId?.trim()) warnings.push(`${label} ${position + 1}번: Package ID 없음. 기존 이름으로만 비교하며 동일 모드임을 보장하지 않습니다.`);
      if (!key || counts.get(key)! > 1) { warnings.push(`${label} ${position + 1}번: 식별자 누락·중복으로 비교에서 제외했습니다.`); return; }
      map.set(key, { row, position: position + 1 });
    });
    return map;
  }
  const left = index(current, "현재");
  const right = index(other, "비교 환경");
  const added: ModRow[] = [];
  const removed: ModRow[] = [];
  const moved: { name: string; from: number; to: number }[] = [];
  const versions: { name: string; from: string; to: string }[] = [];
  left.forEach((entry, key) => {
    const previous = right.get(key);
    if (!previous) { added.push(entry.row); return; }
    const name = entry.row.packageId || entry.row.name;
    if (entry.position !== previous.position) moved.push({ name, from: previous.position, to: entry.position });
    if (!entry.row.version?.trim() || !previous.row.version?.trim()) warnings.push(`${name}: 버전 미입력으로 버전 동일 여부를 확인할 수 없습니다.`);
    else if (entry.row.version !== previous.row.version) versions.push({ name, from: previous.row.version, to: entry.row.version });
  });
  right.forEach((entry, key) => { if (!left.has(key)) removed.push(entry.row); });
  return { added, removed, moved, versions, warnings };
}
