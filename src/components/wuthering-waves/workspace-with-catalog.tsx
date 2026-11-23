import type { ComponentProps } from "react";

import { wuwaCatalog } from "@/modules/wuthering-waves/catalog";
import { WuwaWorkspace } from "./workspace";

export function WuwaWorkspaceWithCatalog(props: Omit<ComponentProps<typeof WuwaWorkspace>, "catalog">) {
  return <WuwaWorkspace {...props} catalog={wuwaCatalog} />;
}
