import Image from "next/image";

import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <Image
      src="/life-os-main-logo-v2.png"
      alt=""
      width={40}
      height={40}
      className={cn("shrink-0 rounded-xl", className)}
    />
  );
}
