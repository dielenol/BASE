import snapshot from "./data/catalog.json";
import type { ArknightsCatalog } from "./catalog-types";

export const ARKNIGHTS_CATALOG = snapshot as ArknightsCatalog;
export type { ArknightsCatalog, ArknightsOperator, ArknightsItem, ArknightsStage, ArknightsCost } from "./catalog-types";
