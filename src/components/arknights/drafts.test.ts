import { describe, expect, it } from "vitest";

import { arknightsDraftKey, readArknightsDraft, removeArknightsDraft } from "@/components/arknights/drafts";
import { createEmptyArknightsAccount, createEmptyOperatorProgress } from "@/modules/arknights/state";

describe("Arknights session draft contract", () => {
  it("round trips all editable state, including unfinished values exceeding save limits", () => {
    const state = createEmptyArknightsAccount();
    state.roster.char_test = createEmptyOperatorProgress();
    state.inventory["4001"] = 1_000_000_001;
    state.goals = [{ id: "goal", operatorId: "char_test", target: createEmptyOperatorProgress(), priority: 1 }];
    state.budget.orundum = 18000;
    state.plans = [{ id: "plan", kind: "banner", title: "계획", date: "2026-11-01", certainty: "estimated", pulls: 60, primeCost: 0 }];
    state.farm = { strategy: "wait", sanityBudget: 300 };
    state.dismissedLegacyRecords = ["old-note"];
    const draft = { version: 1, id: "edit-1", state, baseUpdatedAt: "2026-10-22T00:00:00.000Z" };
    expect(readArknightsDraft(JSON.stringify(draft))).toEqual(draft);
  });
  it("rejects corrupt envelopes, unsafe shapes, and unsupported versions", () => {
    const draft = { version: 1, id: "edit-1", state: createEmptyArknightsAccount(), baseUpdatedAt: null };
    for (const raw of ["invalid", JSON.stringify({ ...draft, version: 2 }), JSON.stringify({ ...draft, baseUpdatedAt: "yesterday" }), JSON.stringify({ ...draft, state: { ...draft.state, budget: {} } })]) {
      expect(() => readArknightsDraft(raw)).toThrow();
    }
  });
  it("isolates user keys and only removes the expected edit snapshot", () => {
    expect(arknightsDraftKey("doctor-1")).not.toBe(arknightsDraftKey("doctor-2"));
    const values = new Map([["key", "new-edit"]]);
    const storage = { getItem: (key: string) => values.get(key) ?? null, removeItem: (key: string) => { values.delete(key); } };
    removeArknightsDraft(storage, "key", "old-edit");
    expect(values.get("key")).toBe("new-edit");
    removeArknightsDraft(storage, "key", "new-edit");
    expect(values.has("key")).toBe(false);
  });
});
