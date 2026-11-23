"use client";

import dynamic from "next/dynamic";

import { RouteLoadingSkeleton } from "@/components/route-loading-skeleton";

function WorkspaceLoading() {
  return <RouteLoadingSkeleton />;
}

export const LimbusWorkspaceLoader = dynamic(
  () => import("./limbus/workspace-with-catalog").then((module) => module.LimbusWorkspaceWithCatalog),
  { loading: WorkspaceLoading },
);

export const WuwaWorkspaceLoader = dynamic(
  () => import("./wuthering-waves/workspace-with-catalog").then((module) => module.WuwaWorkspaceWithCatalog),
  { loading: WorkspaceLoading },
);

export const ArknightsHubLoader = dynamic(
  () => import("./arknights/hub-with-catalog").then((module) => module.ArknightsHubWithCatalog),
  { loading: WorkspaceLoading },
);
