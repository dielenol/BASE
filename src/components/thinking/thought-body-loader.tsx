"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

export const ThoughtBodyLoader = dynamic(() => import("./thought-body").then((module) => module.ThoughtBody), {
  ssr: false,
  loading: () => <div className="space-y-2" aria-label="원문 불러오는 중"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-3/4" /></div>,
});
