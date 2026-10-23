import snapshot from "./data/catalog.json";
import type { LimbusCatalog } from "./types";

/** Offline, revision-pinned catalog; regenerate with scripts/import-limbus-data.ts. */
export const limbusCatalog = snapshot as LimbusCatalog;
export const identities = limbusCatalog.identities;
export const egos = limbusCatalog.egos;
export const gifts = limbusCatalog.gifts;
export const themePacks = limbusCatalog.themePacks;
export const choiceEvents = limbusCatalog.choiceEvents;
export const catalogMetadata = limbusCatalog.metadata;
export const growthData = limbusCatalog.growth;
