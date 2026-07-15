import { describe, expect, it } from "vitest";

import { pageGuideKeys, pageGuides } from "@/content/page-guides";

const expectedGuideKeys = [
  "today",
  "inbox",
  "tasks",
  "projects",
  "projectDetail",
  "calendar",
  "ledger",
  "ledgerRecurring",
  "ledgerCashflow",
  "knowledge",
  "knowledgeGame",
  "knowledgeDocument",
  "knowledgeCollection",
  "tools",
  "review",
  "settings",
] as const;

describe("page guide catalog", () => {
  it("contains every supported feature page guide", () => {
    expect(pageGuideKeys).toEqual(expectedGuideKeys);
    expect(Object.keys(pageGuides)).toEqual(expectedGuideKeys);
  });

  it("provides exactly three complete steps for every guide", () => {
    for (const key of expectedGuideKeys) {
      const guide = pageGuides[key];

      expect(guide.summary.trim(), `${key} summary`).not.toBe("");
      expect(guide.steps, `${key} steps`).toHaveLength(3);
      for (const [index, step] of guide.steps.entries()) {
        expect(step.title.trim(), `${key} step ${index + 1} title`).not.toBe("");
        expect(step.description.trim(), `${key} step ${index + 1} description`).not.toBe("");
      }
      if ("note" in guide) expect(guide.note?.trim(), `${key} note`).not.toBe("");
    }
  });
});
