import type { GameRecord, GameRecordInput } from "@/modules/game-hub/types";
import type { WuwaCatalog } from "./catalog-types";
import { WUWA_INVENTORY_STAT_KEYS, type WuwaOwnedEcho } from "./inventory-state";

/** A build owns a copy: later warehouse changes never silently rewrite a saved build. */
export function copyOwnedEchoToBuild(catalog: WuwaCatalog, build: GameRecordInput, owned: WuwaOwnedEcho): GameRecordInput {
  const echo = catalog.echoes.find((entry) => entry.id === owned.echoId);
  const set = catalog.sonatas.find((entry) => entry.id === owned.setId);
  if (!echo || !set || !echo.sonataIds.includes(set.id)) throw new Error("도감 에코와 소나타를 확인하세요.");
  const candidates = build.tables.echoCandidates ?? [];
  const id = `warehouse_${owned.id}`;
  if (candidates.some((row) => row.id === id)) throw new Error("이미 이 창고 에코의 사본이 있습니다. 빌드에서 기존 후보를 제거한 뒤 다시 가져오세요.");
  if (candidates.length >= 100) throw new Error("한 빌드에는 후보를 100개까지 보관할 수 있습니다.");
  const row = { id, echoId: echo.id, setId: set.id, name: owned.name || echo.name, slot: String(echo.cost), set: set.name, main: owned.main, role: owned.role,
    ...Object.fromEntries(WUWA_INVENTORY_STAT_KEYS.map((key) => [key, owned.stats[key] === undefined ? "" : String(owned.stats[key])])) };
  return { ...build, tables: { ...build.tables, echoCandidates: [...candidates, row] } };
}

/** Import opens an editor: historic records have no reliable level/tuning information. */
export async function legacyEchoForInventory(record: GameRecord, index: number): Promise<WuwaOwnedEcho> {
  const row = record.tables.echoCandidates?.[index];
  if (!row) throw new Error("가져올 후보가 없습니다.");
  const stats: WuwaOwnedEcho["stats"] = {};
  for (const key of WUWA_INVENTORY_STAT_KEYS) {
    const raw = row[key]?.trim();
    if (!raw) continue;
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(Number(raw)) || Number(raw) > 100_000) {
      throw new Error("기존 후보의 부 옵션 수치를 먼저 수정하세요.");
    }
    stats[key] = Number(raw);
  }
  // A real candidate identity survives deletes/reordering and changing its options.
  // Pre-ID legacy rows use their content: identical legacy rows are treated as the
  // same import until assigned distinct IDs by the existing build editor.
  const uniqueId = row.id && record.tables.echoCandidates.filter((entry) => entry.id === row.id).length === 1;
  const identity = uniqueId ? ["id", row.id] : ["content", Object.entries(row).sort(([a], [b]) => a.localeCompare(b))];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([record.id, identity])));
  const id = `legacy_${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  return { id, echoId: row.echoId ?? "", setId: row.setId ?? "", name: row.name ?? "", main: row.main ?? "", role: row.role ?? "", level: 0, tuned: 0, locked: false, stats };
}
