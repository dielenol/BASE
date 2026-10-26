import { describe, expect, it } from "vitest";
import { createFgoProbabilityDraft, fgoProbabilityDraftSchema } from "./probability-draft";

describe("probability calculator drafts", () => {
  it("keeps manual and JP defaults distinct without inventing guarantee slot rates", () => {
    expect(createFgoProbabilityDraft("KR").source).toBe("manual");
    const draft = createFgoProbabilityDraft("JP");
    expect(draft.source).toBe("JP");
    expect(draft.rarityRateText).toBe("");
    expect(draft.servantRateText).toBe("");
    expect(fgoProbabilityDraftSchema.parse(draft)).toEqual(draft);
  });
  it("stores incomplete raw inputs and rejects unbounded or unknown data", () => {
    const draft = createFgoProbabilityDraft("KR");
    const invalidInput = { ...draft, mode: "eleven", rarityRateText: ".", rawInputs: { "eleven:quartz": { value: 300, text: "" } } };
    expect(fgoProbabilityDraftSchema.parse(invalidInput)).toEqual(invalidInput);
    for (const value of [
      { ...draft, calculated: 42 },
      { ...draft, rateText: "0".repeat(65) },
      { ...draft, slotOrder: "rarity-rarity-ordinary" },
      { ...draft, values: { ...draft.values, quartz: 30_001 } },
      { ...draft, rawInputs: { field: { value: 300, text: "", unknown: true } } },
      { ...draft, rawInputs: Object.fromEntries(Array.from({ length: 201 }, (_, index) => [String(index), { value: 0, text: "" }])) },
    ]) expect(fgoProbabilityDraftSchema.safeParse(value).success).toBe(false);
  });
  it("defaults old snapshots to one guarantee and preserves incomplete extra slot rates", () => {
    const draft = createFgoProbabilityDraft("KR");
    const legacy = JSON.parse(JSON.stringify(draft));
    delete legacy.values.guaranteedDraws;
    delete legacy.extraGuaranteedSlots;
    expect(fgoProbabilityDraftSchema.parse(legacy)).toEqual(draft);
    draft.values.guaranteedDraws = 2;
    draft.extraGuaranteedSlots = [{ id: "first", rateText: "" }];
    expect(fgoProbabilityDraftSchema.parse(draft)).toEqual(draft);
    expect(fgoProbabilityDraftSchema.safeParse({ ...draft, extraGuaranteedSlots: [draft.extraGuaranteedSlots[0], draft.extraGuaranteedSlots[0]] }).success).toBe(false);
  });
});
