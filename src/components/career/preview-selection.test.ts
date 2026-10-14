import { describe, expect, it } from "vitest";
import { emptyCase } from "./case-editor";
import { portfolioPreviewHref, selectSavedCareerCases } from "./preview-selection";
const cases = [{ id: "a", content: { ...emptyCase, title: "첫 사례" } }, { id: "b", content: { ...emptyCase, title: "둘째 사례" } }];
describe("private career preview selection", () => {
  it("uses only the saved selected cases in requested order", () => { expect(selectSavedCareerCases(cases, ["b", "a"])?.map((entry) => entry.content.title)).toEqual(["둘째 사례", "첫 사례"]); });
  it.each([[], ["foreign"], ["a", "a"], Array.from({ length: 31 }, (_, i) => String(i))].map((ids) => [ids]))("rejects empty, missing, repeated or excessive selections: %j", (ids) => { expect(selectSavedCareerCases(cases, ids)).toBeNull(); });
  it("encodes the draft preview selection without targeting public publication", () => { const url = new URL(portfolioPreviewHref(["b", "a"]), "https://example.com"); expect(url.pathname).toBe("/career/portfolio/preview"); expect(url.searchParams.get("caseIds")).toBe("b,a"); });
});
