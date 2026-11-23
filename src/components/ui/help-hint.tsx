"use client"

import type { ComponentProps, ReactNode } from "react"
import { CircleHelp } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

/**
 * A "?" beside a control that explains it on demand. It opens on click, tap and keyboard,
 * which a hover tooltip cannot do on a touch screen.
 */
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
  align?: ComponentProps<typeof PopoverContent>["align"]
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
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
      </PopoverTrigger>
      <PopoverContent
        align={align}
        aria-label={`${label} 도움말`}
        className="w-72 max-w-[calc(100vw-2rem)] text-sm leading-6 text-pretty break-keep"
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}

export { HelpHint }
