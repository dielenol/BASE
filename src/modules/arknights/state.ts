export type OperatorProgress = {
  elite: number;
  level: number;
  skillLevel: number;
  masteries: Record<string, number>;
  modules: Record<string, number>;
  potential: number;
};

export type TrainingGoal = {
  id: string;
  operatorId: string;
  target: OperatorProgress;
  priority: number;
};

export type FuturePlan = {
  id: string;
  kind: "banner" | "skin";
  title: string;
  date: string;
  certainty: "confirmed" | "estimated";
  pulls: number;
  primeCost: number;
  operatorId?: string;
};

export type ArknightsAccountState = {
  version: 1;
  server: "KR";
  roster: Record<string, OperatorProgress>;
  inventory: Record<string, number>;
  goals: TrainingGoal[];
  budget: {
    orundum: number;
    originium: number;
    tickets: number;
    dailyOrundum: number;
    weeklyOrundum: number;
    monthlyCard: boolean;
  };
  plans: FuturePlan[];
  farm: { strategy: "now" | "wait"; sanityBudget: number };
  dismissedLegacyRecords: string[];
};

export type ArknightsAccount = { state: ArknightsAccountState; updatedAt: string | null };

export function createEmptyOperatorProgress(): OperatorProgress {
  return { elite: 0, level: 1, skillLevel: 1, masteries: {}, modules: {}, potential: 1 };
}

export function createEmptyArknightsAccount(): ArknightsAccountState {
  return {
    version: 1,
    server: "KR",
    roster: {},
    inventory: {},
    goals: [],
    budget: { orundum: 0, originium: 0, tickets: 0, dailyOrundum: 100, weeklyOrundum: 2300, monthlyCard: false },
    plans: [],
    farm: { strategy: "now", sanityBudget: 240 },
    dismissedLegacyRecords: [],
  };
}
