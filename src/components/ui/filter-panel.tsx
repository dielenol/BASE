import * as React from "react"

import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

/** A quiet surface for filter forms: fields flow on one line and wrap as the page narrows. */
function FilterPanel({ className, ...props }: React.ComponentProps<"form">) {
  return (
    <form
      data-slot="filter-panel"
      className={cn("flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 sm:p-4", className)}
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
