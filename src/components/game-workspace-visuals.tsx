import Image from "next/image";

import { cn } from "@/lib/utils";
import type { GameKey, GameProfile } from "@/modules/game-hub/types";

// Keep a consistent backdrop in both themes so the original logo colors stay legible.
export const gameLogoSurfaces: Record<GameKey, string> = {
  "monster-hunter": "bg-[#26241f] text-amber-100",
  arknights: "bg-[#18252d] text-cyan-100",
  "fate-grand-order": "bg-[#e8eef8] text-blue-900",
  "limbus-company": "bg-[#ede5d6] text-red-950",
  "wuthering-waves": "bg-[#1d302e] text-teal-100",
  rimworld: "bg-[#202b25] text-green-100",
};

export function GameLogo({ gameKey, className, sizes = "160px", framed = false }: {
  gameKey: GameKey;
  className?: string;
  sizes?: string;
  framed?: boolean;
}) {
  return (
    <span className={cn("relative block h-16 w-40 shrink-0", framed && ["rounded-lg", gameLogoSurfaces[gameKey]], className)}>
      <Image
        src={`/images/games/${gameKey}.png`}
        alt=""
        fill
        // Serve bundled logos directly; cancelled optimizer requests can stall later loads.
        unoptimized
        sizes={sizes}
        className={cn("object-contain", framed && "p-1.5")}
        data-game-logo={gameKey}
      />
    </span>
  );
}

export function GameIcon({ gameKey, className, sizes = "24px" }: {
  gameKey: GameKey;
  className?: string;
  sizes?: string;
}) {
  return (
    <span className={cn("relative block size-6 shrink-0 overflow-hidden rounded-md", gameLogoSurfaces[gameKey], className)}>
      <Image
        src={`/images/games/icons/${gameKey}.png`}
        alt=""
        fill
        unoptimized
        sizes={sizes}
        className="object-contain"
        data-game-icon={gameKey}
      />
    </span>
  );
}

export const gameAccents: Record<GameProfile["accent"], { text: string; surface: string; border: string }> = {
  amber: { text: "text-amber-800 dark:text-amber-300", surface: "bg-amber-100/70 dark:bg-amber-950/40", border: "border-amber-300/60 dark:border-amber-800/60" },
  cyan: { text: "text-cyan-800 dark:text-cyan-300", surface: "bg-cyan-100/70 dark:bg-cyan-950/40", border: "border-cyan-300/60 dark:border-cyan-800/60" },
  blue: { text: "text-blue-800 dark:text-blue-300", surface: "bg-blue-100/70 dark:bg-blue-950/40", border: "border-blue-300/60 dark:border-blue-800/60" },
  red: { text: "text-red-800 dark:text-red-300", surface: "bg-red-100/70 dark:bg-red-950/40", border: "border-red-300/60 dark:border-red-800/60" },
  teal: { text: "text-teal-800 dark:text-teal-300", surface: "bg-teal-100/70 dark:bg-teal-950/40", border: "border-teal-300/60 dark:border-teal-800/60" },
  green: { text: "text-green-800 dark:text-green-300", surface: "bg-green-100/70 dark:bg-green-950/40", border: "border-green-300/60 dark:border-green-800/60" },
};
