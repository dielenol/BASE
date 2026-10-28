import snapshot from "./data/catalog.json";
import type { WuwaCatalog } from "./catalog-types";

// Generated and structurally/image validated by catalog.test.ts. JSON inference
// represents disjoint item-cost keys as optional undefined properties.
export const wutheringWavesCatalog = snapshot as unknown as WuwaCatalog;
export const wuwaCatalog = wutheringWavesCatalog;
export { WUWA_ELEMENTS, WUWA_WEAPON_TYPES } from "./catalog-labels";
