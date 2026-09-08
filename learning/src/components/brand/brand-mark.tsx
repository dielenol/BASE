import Link from "next/link";

import { cn } from "@/lib/utils";

export function BrandMark({
  className,
  iconOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
}) {
  return (
    <Link
      href="/"
      aria-label={iconOnly ? "AX Learning OS 홈" : undefined}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        className,
      )}
    >
      <span className="grid size-8 place-items-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground shadow-[0_0_24px_-8px_var(--primary)]">
        AX
      </span>
      {iconOnly ? null : (
        <span className="text-sm font-semibold tracking-tight">
          Learning OS
        </span>
      )}
    </Link>
  );
}
