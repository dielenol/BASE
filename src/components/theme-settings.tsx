"use client";

import { Laptop, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

export function ThemeSettings() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  return <div className="flex gap-2">{[{ key: "light", label: "밝게", icon: Sun }, { key: "dark", label: "어둡게", icon: Moon }, { key: "system", label: "시스템", icon: Laptop }].map((item) => <Button key={item.key} variant={mounted && theme === item.key ? "default" : "outline"} size="sm" onClick={() => setTheme(item.key)}><item.icon />{item.label}</Button>)}</div>;
}
