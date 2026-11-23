"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/**
 * The answer stays out of the DOM until the learner opens it, so an attempt comes first.
 * `describedBy` points at the prompt so the many identical "정답·이유 보기" buttons on a page stay distinguishable.
 */
export function PracticeAnswer({ answer, describedBy }: { answer: string; describedBy?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-describedby={describedBy}>{open ? "정답 숨기기" : "정답·이유 보기"}</Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 rounded-lg bg-muted/50 p-4 text-sm leading-7 whitespace-pre-wrap text-foreground">
        {answer}
      </CollapsibleContent>
    </Collapsible>
  );
}
