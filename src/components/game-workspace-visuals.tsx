import { Castle, Crosshair, Feather, Flame, Hexagon, Swords, type LucideIcon } from "lucide-react";

import type { GameKey, GameProfile } from "@/modules/game-hub/types";

export const gameIcons: Record<GameKey, LucideIcon> = {
  "monster-hunter": Swords, arknights: Crosshair, "fate-grand-order": Hexagon,
  "limbus-company": Flame, "wuthering-waves": Feather, rimworld: Castle,
};

export const gameAccents: Record<GameProfile["accent"], { text: string; surface: string; border: string }> = {
  amber: { text: "text-amber-800 dark:text-amber-300", surface: "bg-amber-100/70 dark:bg-amber-950/40", border: "border-amber-300/60 dark:border-amber-800/60" },
  cyan: { text: "text-cyan-800 dark:text-cyan-300", surface: "bg-cyan-100/70 dark:bg-cyan-950/40", border: "border-cyan-300/60 dark:border-cyan-800/60" },
  blue: { text: "text-blue-800 dark:text-blue-300", surface: "bg-blue-100/70 dark:bg-blue-950/40", border: "border-blue-300/60 dark:border-blue-800/60" },
  red: { text: "text-red-800 dark:text-red-300", surface: "bg-red-100/70 dark:bg-red-950/40", border: "border-red-300/60 dark:border-red-800/60" },
  teal: { text: "text-teal-800 dark:text-teal-300", surface: "bg-teal-100/70 dark:bg-teal-950/40", border: "border-teal-300/60 dark:border-teal-800/60" },
  green: { text: "text-green-800 dark:text-green-300", surface: "bg-green-100/70 dark:bg-green-950/40", border: "border-green-300/60 dark:border-green-800/60" },
};
