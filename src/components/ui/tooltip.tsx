"use client"

import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

function TooltipProvider({
  delayDuration = 0,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  )
}

function Tooltip({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 0,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 inline-flex w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

function HelpTooltip({
  trigger,
  children,
  ...contentProps
}: React.ComponentProps<typeof TooltipContent> & { trigger: React.ReactElement }) {
  const [open, setOpen] = React.useState(false)
  const nextTouchOpen = React.useRef<boolean | null>(null)

  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        asChild
        onPointerDown={(event) => {
          // The outside press can dismiss the tooltip before click. Capture the intended toggle now.
          nextTouchOpen.current = event.pointerType === "touch" ? !open : null
          // Leave keyboard focus available even when a touch turns into a scroll and gets cancelled.
          if (nextTouchOpen.current !== null) event.preventDefault()
        }}
        onPointerCancel={() => { nextTouchOpen.current = null }}
        onClick={(event) => {
          const next = nextTouchOpen.current
          nextTouchOpen.current = null
          if (next === null && event.detail !== 0) return
          event.preventDefault()
          setOpen(next ?? true)
        }}
      >
        {trigger}
      </TooltipTrigger>
      <TooltipContent sideOffset={6} collisionPadding={12} {...contentProps}>
        {children}
      </TooltipContent>
    </Tooltip>
  )
}

export { HelpTooltip, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
