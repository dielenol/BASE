"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect } from "react";

import {
  stageForRoadmapHash,
  type RoadmapStageAnchors,
} from "@learning/lib/curricula/navigation";

/** Keep bookmarked fragments working without sending inactive card content. */
export function RoadmapStageLocation({
  selectedStageId,
  stages,
}: {
  selectedStageId: string;
  stages: readonly RoadmapStageAnchors[];
}) {
  const router = useRouter();
  const search = useSearchParams().toString();

  // Normalize before hydration replays a Link click. A passive effect can run
  // after that navigation starts and replace it with the initial stage.
  useLayoutEffect(() => {
    function synchronizeStage() {
      const url = new URL(window.location.href);
      // A popstate event can arrive before this page unmounts or receives the
      // other curriculum's props. Leave that navigation to the App Router.
      if (
        url.pathname !== "/learning/roadmap" ||
        url.searchParams.get("route") !== new URLSearchParams(search).get("route")
      ) return;
      const requested = url.searchParams.getAll("stage");
      const requestedStage = requested.length === 1 ? requested[0] : undefined;
      const anchorStage = stageForRoadmapHash(stages, url.hash);

      if (anchorStage && anchorStage !== requestedStage) {
        url.searchParams.set("stage", anchorStage);
        router.replace(`${url.pathname}${url.search}${url.hash}`);
      } else if (!stages.some((stage) => stage.id === requestedStage)) {
        // Let the router own the pinned query even when its native-history
        // integration has not mounted yet, so evidence saves retain this stage.
        url.searchParams.set("stage", selectedStageId);
        router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
      }
    }

    synchronizeStage();
    window.addEventListener("hashchange", synchronizeStage);
    window.addEventListener("popstate", synchronizeStage);
    return () => {
      window.removeEventListener("hashchange", synchronizeStage);
      window.removeEventListener("popstate", synchronizeStage);
    };
  }, [router, search, selectedStageId, stages]);

  return null;
}
