"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

export function useNavigationLocation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hash = useSyncExternalStore(
    // Recheck after the router commits its URL as well as native history changes.
    // Next links update history without emitting a native hashchange event.
    (onChange) => {
      window.addEventListener("hashchange", onChange);
      window.addEventListener("popstate", onChange);
      return () => {
        window.removeEventListener("hashchange", onChange);
        window.removeEventListener("popstate", onChange);
      };
    },
    () => window.location.hash,
    () => "",
  );
  const query = searchParams.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}
