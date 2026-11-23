export const WUWA_INVENTORY_STAT_KEYS = [
  "critRate", "critDamage", "atkPercent", "flatAtk", "efficiency", "basic", "heavy", "skill", "liberation", "hpPercent", "flatHp", "defPercent", "flatDef",
] as const;
export type WuwaInventoryStatKey = typeof WUWA_INVENTORY_STAT_KEYS[number];
export interface WuwaOwnedEcho {
  id: string; echoId: string; setId: string; name: string; main: string; role: string;
  level: number; tuned: number; locked: boolean; stats: Partial<Record<WuwaInventoryStatKey, number>>;
}
export interface WuwaInventoryState { version: 1; echoes: WuwaOwnedEcho[] }
export interface WuwaInventory { state: WuwaInventoryState; updatedAt: string | null }
export function createEmptyWuwaInventory(): WuwaInventoryState { return { version: 1, echoes: [] }; }
