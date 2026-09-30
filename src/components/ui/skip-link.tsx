"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Lets keyboard users jump past repeated navigation. It moves focus itself instead of following
 * the hash: a native fragment navigation adds a history entry the App Router ignores on Back.
 */
function SkipLink({
  targetId,
  className,
  onClick,
  ...props
}: Omit<React.ComponentProps<"a">, "href"> & { targetId: string }) {
  return (
    <a
      data-slot="skip-link"
      href={`#${targetId}`}
      className={cn(
        "fixed top-3 left-4 z-[90] -translate-y-[calc(100%+1rem)] rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground outline-none transition-transform focus:translate-y-0 focus:shadow-lg focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background motion-reduce:transition-none",
        className
      )}
      onClick={(event) => {
        onClick?.(event)
        const target = document.getElementById(targetId)
        if (event.defaultPrevented || !target) return
        event.preventDefault()
        // Landmarks are not focusable; borrow a tabindex only until focus moves on.
        if (!target.hasAttribute("tabindex")) {
          target.setAttribute("tabindex", "-1")
          target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true })
        }
        target.focus()
      }}
      {...props}
    />
  )
}

export { SkipLink }
