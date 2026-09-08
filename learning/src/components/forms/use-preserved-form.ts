"use client";

import { useCallback } from "react";

export function usePreservedForm() {
  return useCallback((form: HTMLFormElement | null) => {
    if (!form) return;

    // React resets forms after resolved actions, including validation failures.
    // Native capture also prevents input libraries from resetting their state.
    const preserveDraft = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    form.addEventListener("reset", preserveDraft, true);
    return () => form.removeEventListener("reset", preserveDraft, true);
  }, []);
}
