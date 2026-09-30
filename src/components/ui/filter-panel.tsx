import * as React from "react"

import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

/**
 * A quiet surface for filter forms: fields flow on one line and wrap as the page narrows.
 * `plain` drops the frame for a single control, and a panel inside a card drops it on its own.
 */
function FilterPanel({
  className,
  variant = "panel",
  ...props
}: React.ComponentProps<"form"> & { variant?: "panel" | "plain" }) {
  return (
    <form
      data-slot="filter-panel"
      data-variant={variant}
      className={cn(
        "flex flex-wrap items-end gap-3",
        variant === "panel" && "rounded-xl border bg-card p-3 sm:p-4 in-data-[slot=card]:rounded-none in-data-[slot=card]:border-0 in-data-[slot=card]:bg-transparent in-data-[slot=card]:p-0!",
        className
      )}
      {...props}
    />
  )
}

function FilterField({
  label,
  htmlFor,
  className,
  children,
}: React.PropsWithChildren<{ label: string; htmlFor: string; className?: string }>) {
  return (
    <div data-slot="filter-field" className={cn("min-w-40 flex-1 space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

function FilterActions({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="filter-actions" className={cn("flex shrink-0 items-center gap-2", className)} {...props} />
}

export { FilterActions, FilterField, FilterPanel }
