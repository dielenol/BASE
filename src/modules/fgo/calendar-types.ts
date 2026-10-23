import type { FgoRegion } from "./types";

export type FgoScheduleEntry = {
  id: string;
  kind: "event" | "pickup";
  title: string;
  startAt: string;
  endAt: string | null;
  confidence: "confirmed" | "estimated";
  source: "atlas" | "manual";
  sourceUrl: string;
  image: string | null;
  servantIds: number[];
  summonType: "stone" | "chargeStone" | "friendPoint" | null;
};

export type FgoCalendarData = {
  region: FgoRegion;
  month: string;
  fetchedAt: string;
  entries: FgoScheduleEntry[];
  notice: string;
};
