import type { GameField, GameProfile, GameRecord, GameRecordInput, GameTable } from "@/modules/game-hub/types";

export type GameUtilityDefinition = {
  fields?: readonly GameField[];
  tables?: readonly GameTable[];
  extendTables?: Readonly<Record<string, { columns?: readonly GameField[]; maxRows?: number }>>;
};

export type GameUtilityProps = {
  profile: GameProfile;
  recordId: string;
  draft: GameRecordInput;
  records: readonly GameRecord[];
  disabled: boolean;
  onChange: (value: GameRecordInput) => void;
};

export function numericValue(value: string | undefined): number | undefined {
  if (value === undefined || !value.trim()) return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

export function normalizedName(value: string | undefined) {
  return (value ?? "").trim().normalize("NFKC").toLocaleLowerCase();
}
