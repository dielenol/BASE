"use client";

import { useEffect } from "react";

import { flushOfflineTasks } from "@/lib/offline-queue";

export function PwaProvider() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const flush = () => {
      void flushOfflineTasks();
    };
    if (navigator.onLine) flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);
  return null;
}
