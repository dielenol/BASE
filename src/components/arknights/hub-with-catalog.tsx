import type { ComponentProps } from "react";

import { ArknightsHub } from "@/components/arknights-hub";
import { ARKNIGHTS_CATALOG } from "@/modules/arknights/catalog";

export function ArknightsHubWithCatalog(props: Omit<ComponentProps<typeof ArknightsHub>, "catalog">) {
  return <ArknightsHub {...props} catalog={ARKNIGHTS_CATALOG} />;
}
