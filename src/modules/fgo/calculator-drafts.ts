import { z } from "zod";
import { fgoBattleDraftSchema } from "./battle-draft";
import { fgoEventDraftSchema } from "./event-draft";
import { fgoProbabilityDraftSchema } from "./probability-draft";

export const fgoCalculatorDraftsSchema = z.object({
  battle: fgoBattleDraftSchema.nullable(),
  event: fgoEventDraftSchema.nullable(),
  probability: fgoProbabilityDraftSchema.nullable(),
}).strict();

export type FgoCalculatorDrafts = z.infer<typeof fgoCalculatorDraftsSchema>;
export const emptyFgoCalculatorDrafts = (): FgoCalculatorDrafts => ({ battle: null, event: null, probability: null });
