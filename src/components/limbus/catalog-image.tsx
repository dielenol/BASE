import Image from "next/image";

import { cn } from "@/lib/utils";

export function CatalogImage({ src, alt, className, sizes = "(max-width: 640px) 50vw, 240px" }: { src: string; alt: string; className?: string; sizes?: string }) {
  return <span className={cn("relative block aspect-[4/3] overflow-hidden rounded-lg bg-muted", className)}><Image src={src} alt={alt} fill sizes={sizes} className="object-contain" /></span>;
}
