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
      if ("flow" in guide && guide.flow) {
        expect(guide.flow.title.trim(), `${key} flow title`).not.toBe("");
        expect(guide.flow.description.trim(), `${key} flow description`).not.toBe("");
        expect(guide.flow.items, `${key} flow items`).toHaveLength(3);
        expect(guide.flow.connectors, `${key} flow connectors`).toHaveLength(2);
      }
      if ("note" in guide) expect(guide.note?.trim(), `${key} note`).not.toBe("");
    }
  });

  it("shares the same task relationship model across Inbox, Tasks, and Projects", () => {
    expect(pageGuides.inbox.flow).toBe(pageGuides.tasks.flow);
    expect(pageGuides.tasks.flow).toBe(pageGuides.projects.flow);
    expect(pageGuides.projects.flow.items.map((item) => item.title)).toEqual(["인박스", "할 일", "프로젝트"]);
    expect(pageGuides.projects.flow.items[2].badge).toBe("선택 연결");
  });
});
