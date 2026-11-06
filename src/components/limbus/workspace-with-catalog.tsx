import type { ComponentProps } from "react";

import { limbusCatalog } from "@/modules/limbus/catalog";
import { LimbusWorkspace } from "./workspace";

export function LimbusWorkspaceWithCatalog(props: Omit<ComponentProps<typeof LimbusWorkspace>, "catalog">) {
  return <LimbusWorkspace {...props} catalog={limbusCatalog} />;
}
