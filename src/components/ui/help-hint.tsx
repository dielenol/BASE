"use client"

import type { ComponentProps, ReactNode } from "react"
import { CircleHelp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { HelpTooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

function HelpHint({
  label,
  children,
  className,
  align = "start",
}: {
  /** Names what is explained; the trigger is announced as "<label> 도움말". */
  label: string
  children: ReactNode
  className?: string
  align?: ComponentProps<typeof HelpTooltip>["align"]
}) {
  return (
    <HelpTooltip
      align={align}
      className="z-[80] w-72 max-w-[calc(100vw-2rem)] py-2 text-sm leading-6 text-pretty break-keep"
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          data-slot="help-hint"
          aria-label={`${label} 도움말`}
          className={cn("text-muted-foreground", className)}
        >
          <CircleHelp aria-hidden="true" />
        </Button>
      }
    >
      {children}
    </HelpTooltip>
  )
}

export { HelpHint }
