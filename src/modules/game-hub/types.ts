export const GAME_KEYS = ["monster-hunter", "arknights", "fate-grand-order", "limbus-company", "wuthering-waves", "rimworld"] as const;
export type GameKey = (typeof GAME_KEYS)[number];
export const RECORD_STATUSES = ["planned", "active", "complete", "archived"] as const;
export type GameRecordStatus = (typeof RECORD_STATUSES)[number];
export const RECORD_STATUS_LABELS: Record<GameRecordStatus, string> = {
  planned: "준비 중", active: "사용 중", complete: "완성", archived: "보관",
};

export type GameField = {
  key: string;
  label: string;
  placeholder?: string;
  options?: readonly string[];
  multiline?: boolean;
  inputType?: "number";
  min?: number;
  max?: number;
  step?: number | "any";
  initialValue?: string;
};

export type GameTable = {
  key: string;
  label: string;
  description: string;
  rowLabel: string;
  columns: readonly GameField[];
  initialRows?: ReadonlyArray<Readonly<Record<string, string>>>;
  maxRows?: number;
};

export type GameProfile = {
  key: GameKey;
  name: string;
  englishName: string;
  category: string;
  description: string;
  recordLabel: string;
  recordPlural: string;
  titlePlaceholder: string;
  accent: "amber" | "cyan" | "blue" | "red" | "teal" | "green";
  fields: readonly GameField[];
  tables: readonly GameTable[];
  primaryTable: string;
  secondaryTable?: string;
  tips: readonly string[];
};

export type GameRecordInput = {
  title: string;
  status: GameRecordStatus;
  fields: Record<string, string>;
  tables: Record<string, Array<Record<string, string>>>;
  notes: string;
};

export type GameRecord = GameRecordInput & {
  id: string;
  gameKey: GameKey;
  updatedAt: string;
};

export type GameReference = {
  id: string;
  label: string;
  description: string;
  sourceLabel: string;
  sourceUrl: string;
  sourceDate: string;
  sources: ReadonlyArray<{ label: string; url: string }>;
  cautions: readonly string[];
  record: GameRecordInput;
};

export type GameRecordSummary = Pick<GameRecord, "id" | "title" | "status" | "gameKey" | "updatedAt"> & {
  searchText: string;
  goalCount: number;
  completedGoalCount: number;
};
export function summarizeGameRecord(record: GameRecord): GameRecordSummary {
  const goals = (record.tables.goals ?? []).filter((row) => row.target?.trim());
  return { id: record.id, title: record.title, status: record.status, gameKey: record.gameKey, updatedAt: record.updatedAt,
    searchText: Object.values(record.fields).join(" "), goalCount: goals.length, completedGoalCount: goals.filter((row) => row.state === "완료").length };
}
