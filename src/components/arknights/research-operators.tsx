import Image from "next/image";

import { getResearchOperatorPortrait } from "@/modules/arknights/research-portraits";

type ResearchOperatorsProps = {
  names: readonly string[];
  variant?: "featured" | "compact";
  label: string;
};

export function ResearchOperators({ names, variant = "compact", label }: ResearchOperatorsProps) {
  const featured = variant === "featured";
  const size = featured ? 64 : 32;

  return <ul aria-label={label} className={featured ? "flex flex-wrap gap-x-4 gap-y-3" : "flex flex-wrap gap-x-4 gap-y-2"}>
    {names.map((name) => {
      const portrait = getResearchOperatorPortrait(name);
      return <li key={name} className={featured ? "flex w-24 max-w-full flex-col items-center gap-1.5" : "flex min-w-0 max-w-full items-center gap-2"}>
        {portrait && <Image src={portrait.src} width={size} height={size} alt="" style={{ objectPosition: portrait.objectPosition }} className={featured ? "size-16 shrink-0 rounded-lg bg-muted/60 object-cover" : "size-8 shrink-0 rounded-md bg-muted/60 object-cover"} />}
        <span className={featured ? "w-full text-center text-xs leading-relaxed break-words text-cyan-700 dark:text-cyan-400" : "min-w-0 text-xs leading-relaxed break-words text-muted-foreground"}>{name}</span>
      </li>;
    })}
  </ul>;
}

export function MixedResearchOperators({ operators }: { operators: string }) {
  const selectionNote = operators.match(/ 중 \d+명 선택$/)?.[0].trim();
  const names = (selectionNote ? operators.slice(0, -selectionNote.length).trimEnd() : operators).split(" · ");

  return <div className="mt-2 space-y-2">
    <ResearchOperators names={names} label="혼합 픽업 오퍼레이터" />
    {selectionNote && <p className="text-xs leading-relaxed text-muted-foreground">{selectionNote}</p>}
  </div>;
}
