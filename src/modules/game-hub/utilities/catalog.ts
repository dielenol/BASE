import type { GameKey, GameProfile } from "@/modules/game-hub/types";
import { ARKNIGHTS_UTILITY } from "@/modules/game-hub/utilities/arknights";
import { FGO_UTILITY } from "@/modules/game-hub/utilities/fate-grand-order";
import { LIMBUS_UTILITY } from "@/modules/game-hub/utilities/limbus-company";
import { MONSTER_HUNTER_UTILITY } from "@/modules/game-hub/utilities/monster-hunter";
import { RIMWORLD_UTILITY } from "@/modules/game-hub/utilities/rimworld";
import type { GameUtilityDefinition } from "@/modules/game-hub/utilities/types";
import { WUWA_UTILITY } from "@/modules/game-hub/utilities/wuthering-waves";

export const GAME_UTILITY_DEFINITIONS: Record<GameKey, GameUtilityDefinition> = {
  "limbus-company": LIMBUS_UTILITY,
  "monster-hunter": MONSTER_HUNTER_UTILITY,
  arknights: ARKNIGHTS_UTILITY,
  "fate-grand-order": FGO_UTILITY,
  "wuthering-waves": WUWA_UTILITY,
  rimworld: RIMWORLD_UTILITY,
};

export function withGameUtilities(profile: GameProfile): GameProfile {
  const definition = GAME_UTILITY_DEFINITIONS[profile.key];
  return {
    ...profile,
    fields: [...profile.fields, ...(definition.fields ?? [])],
    tables: [
      ...profile.tables.map((table) => {
        const extension = definition.extendTables?.[table.key];
        return extension ? { ...table, ...(extension.maxRows ? { maxRows: extension.maxRows } : {}), columns: [...table.columns, ...(extension.columns ?? [])] } : table;
      }),
      ...(definition.tables ?? []),
    ],
  };
}
