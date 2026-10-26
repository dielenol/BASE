export type FgoGrailCost = { qp: number; addLvMax: number };
export type FgoTrainingData = {
  expGrowth: number[];
  maxLevel: number;
  ascensionMaxLevels: Record<string, number>;
  grailCosts?: Record<string, FgoGrailCost>;
};
export type FgoServantTraining = { expProgress: number; grails: number; cardRarity: 4 | 5; sameClass: boolean; batchSize: number };
export type FgoEquipTraining = { expProgress: number; limitBreakCount: number; materialExp: number; qpPerFeed: number | null };
export type FgoTrainingRow = {
  id: number; kind: "servant" | "equip"; name: string; from: number; to: number;
  exp: number | null; cards: number | null; levelingQp: number | null;
  grails: number | null; grailQp: number | null; coins: number | null;
  error?: string; estimated: boolean;
};
export const defaultFgoServantTraining = (): FgoServantTraining => ({ expProgress: 0, grails: 0, cardRarity: 5, sameClass: true, batchSize: 20 });
export const defaultFgoEquipTraining = (limitBreak = false): FgoEquipTraining => ({ expProgress: 0, limitBreakCount: limitBreak ? 4 : 0, materialExp: 18000, qpPerFeed: null });
