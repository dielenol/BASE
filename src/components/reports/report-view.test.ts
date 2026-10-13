import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { describe, expect, it } from "vitest";
import { ReportView } from "./report-view";
import { getReportPeriods } from "@/modules/reports/domain";
import type { PeriodReport, ProgressReport } from "@/modules/reports/types";
function emptyPeriod(): PeriodReport {
  const metrics = { completedTasks: 0, estimatedTaskMinutes: 0, unestimatedTasks: 0, progressedProjects: 0, completedProjects: 0, studyMinutes: 0, habitDays: 0, income: 0, expense: 0 };
  const availability = { completedTasks: false, estimatedTaskMinutes: false, unestimatedTasks: false, progressedProjects: false, completedProjects: false, studyMinutes: false, habitDays: false, income: false, expense: false };
  return { metrics, availability, sources: { tasks: [], projects: [], study: [], habits: [], ledger: [] } };
}
describe("report evidence presentation", () => {
  it("shows missing evidence as unavailable, suppresses deltas and keeps recorded zero numeric", () => {
    const report: ProgressReport = { period: getReportPeriods("weekly", new Date("2026-10-13T03:00:00Z"), "Asia/Seoul"), current: emptyPeriod(), previous: emptyPeriod() };
    report.current.availability.income = true;
    const $ = load(renderToStaticMarkup(createElement(ReportView, { report })));
    expect($('[data-report-metric="studyMinutes"]').text()).toBe("기록 없음 · 계산 불가");
    expect($('[data-report-metric="income"]').text()).not.toContain("계산 불가");
    expect($('[data-report-metric="income"]').text()).toContain("0");
    expect($('[data-report-metric="income"]').parent().find("td").last().text()).toBe("—");
  });
});
