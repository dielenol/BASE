/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CareerWorkspace as Workspace } from "@/modules/career/repository";
const route = vi.hoisted(() => ({ search: "tab=profile" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(route.search) }));
import { CareerWorkspace } from "./career-workspace";
import { emptyProfile } from "./profile-editor";
import { emptyCase } from "./case-editor";
const data = { profile: { id: null, content: emptyProfile, featuredCaseIds: [] }, cases: [{ id: "a", content: { ...emptyCase, title: "사례 A", slug: "case-a" }, source: null }, { id: "b", content: { ...emptyCase, title: "사례 B", slug: "case-b" }, source: null }], resumes: [], versions: [], applications: [], activities: [], tasks: [], events: [], calendars: [], sources: [], googleConnected: false } as unknown as Workspace;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("career URL navigation", () => {
  it("follows an external tab URL while preserving the unsaved profile editor", () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ publications: [] }), { headers: { "content-type": "application/json" } }))));
    route.search = "tab=profile";
    const view = render(createElement(CareerWorkspace, { initialData: data }));
    const profile = within(screen.getByRole("tabpanel", { name: "경력 자료" }));
    fireEvent.change(profile.getByLabelText("희망 직무"), { target: { value: "미저장 직무" } });
    route.search = "tab=portfolio&caseId=b"; view.rerender(createElement(CareerWorkspace, { initialData: data }));
    const portfolio = within(screen.getByRole("tabpanel", { name: "포트폴리오" }));
    expect(portfolio.getByLabelText("사례 제목")).toHaveValue("사례 B");
    route.search = "tab=profile"; view.rerender(createElement(CareerWorkspace, { initialData: data }));
    expect(within(screen.getByRole("tabpanel", { name: "경력 자료" })).getByLabelText("희망 직무")).toHaveValue("미저장 직무");
  });
  it("opens a different selected case on the same pathname", () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ publications: [] }), { headers: { "content-type": "application/json" } }))));
    route.search = "tab=portfolio&caseId=a";
    const view = render(createElement(CareerWorkspace, { initialData: data }));
    expect(screen.getByLabelText("사례 제목")).toHaveValue("사례 A");
    route.search = "tab=portfolio&caseId=b"; view.rerender(createElement(CareerWorkspace, { initialData: data }));
    expect(screen.getByLabelText("사례 제목")).toHaveValue("사례 B");
  });
});
