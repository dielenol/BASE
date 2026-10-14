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
  "ledgerLoans",
  "ledgerCards",
  "ledgerCashflow",
  "knowledge",
  "games",
  "gameNotebooks",
  "knowledgeGame",
  "knowledgeDocument",
  "knowledgeCollection",
  "career",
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
        expect(Object.keys(guide.flow.roles), `${key} flow roles`).toEqual(["inbox", "tasks", "projects", "today"]);
        for (const [roleKey, role] of Object.entries(guide.flow.roles)) {
          expect(role.title.trim(), `${key} ${roleKey} role title`).not.toBe("");
          expect(role.badge.trim(), `${key} ${roleKey} role badge`).not.toBe("");
          expect(role.description.trim(), `${key} ${roleKey} role description`).not.toBe("");
        }
        expect(guide.flow.steps, `${key} flow steps`).toHaveLength(5);
        expect(guide.flow.example.title.trim(), `${key} flow example title`).not.toBe("");
        expect(guide.flow.example.description.trim(), `${key} flow example description`).not.toBe("");
        expect(guide.flow.note.trim(), `${key} flow note`).not.toBe("");
        expect(guide.flow.usage.title.trim(), `${key} flow usage title`).not.toBe("");
        expect(guide.flow.usage.description.trim(), `${key} flow usage description`).not.toBe("");
        expect(guide.flow.usage.principles, `${key} flow usage principles`).toHaveLength(5);
        for (const [index, principle] of guide.flow.usage.principles.entries()) {
          expect(principle.title.trim(), `${key} principle ${index + 1} title`).not.toBe("");
          expect(principle.badge.trim(), `${key} principle ${index + 1} badge`).not.toBe("");
          expect(principle.description.trim(), `${key} principle ${index + 1} description`).not.toBe("");
        }
        expect(guide.flow.usage.cautions, `${key} flow usage cautions`).toHaveLength(4);
        for (const [index, caution] of guide.flow.usage.cautions.entries()) {
          expect(caution.title.trim(), `${key} caution ${index + 1} title`).not.toBe("");
          expect(caution.description.trim(), `${key} caution ${index + 1} description`).not.toBe("");
        }
        expect(guide.flow.usage.example.title.trim(), `${key} flow usage example title`).not.toBe("");
        expect(guide.flow.usage.example.description.trim(), `${key} flow usage example description`).not.toBe("");
      }
      if ("note" in guide) expect(guide.note?.trim(), `${key} note`).not.toBe("");
    }
  });

  it("shares the same work system model across Today, Inbox, Tasks, and Projects", () => {
    expect(pageGuides.today.flow).toBe(pageGuides.inbox.flow);
    expect(pageGuides.inbox.flow).toBe(pageGuides.tasks.flow);
    expect(pageGuides.tasks.flow).toBe(pageGuides.projects.flow);
    expect(pageGuides.projects.flow).toBe(pageGuides.projectDetail.flow);
    expect(Object.values(pageGuides.today.flow.roles).map((role) => role.title)).toEqual(["인박스", "할 일", "프로젝트", "Today"]);
    expect(pageGuides.today.flow.roles.projects.badge).toBe("선택 묶음");
    expect(pageGuides.today.flow.steps.map((step) => step.title)).toContain("Today에서 완료하거나 재계획");
    expect(pageGuides.today.flow.usage.principles.map((principle) => principle.title)).toEqual(["마감일", "계획일", "검토 주기", "반복", "언젠가"]);
  });
});
