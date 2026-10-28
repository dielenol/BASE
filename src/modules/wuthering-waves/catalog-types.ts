/** Offline Korean client snapshot. Costs are item ID → quantity. */
export type WuwaCost = Record<string, number>;
export interface WuwaEntity { id: string; name: string; englishName?: string; icon: string; description: string }
export interface WuwaAscension { phase: number; maxLevel: number; cost: WuwaCost }
export interface WuwaSkill { id: string; name: string; description: string; /** Index zero is the upgrade from level 1 to 2. */ levelCosts: WuwaCost[] }
export interface WuwaCharacter extends WuwaEntity { rarity: number; elementId: number; weaponType: number; ascensions: WuwaAscension[]; skills: WuwaSkill[]; nodeCosts?: { id: string; name: string; cost: WuwaCost }[] }
export interface WuwaWeapon extends WuwaEntity { rarity: number; weaponType: number; baseAttack: number; ascensions: WuwaAscension[] }
export interface WuwaEcho extends WuwaEntity { cost: number; sonataIds: string[] }
export interface WuwaSonata extends WuwaEntity { effects: { pieces: number; description: string }[] }
export interface WuwaItem extends WuwaEntity { rarity: number }
export interface WuwaCatalog { schemaVersion: 1; version: string; resourceVersion: string; fetchedAt: string; sourceUpdatedAt: string; sources: { id: string; url: string; revision: string; note: string }[]; characters: WuwaCharacter[]; weapons: WuwaWeapon[]; echoes: WuwaEcho[]; sonatas: WuwaSonata[]; items: WuwaItem[]; limitations: string[]; images: { count: number; manifest: { path: string; source: string; sha256: string; width: number; height: number }[] } }
