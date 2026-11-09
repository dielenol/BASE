import { describe, expect, it } from "vitest";

import { getCurrentNavigationDestination, getNavigationGroups, isNavigationItemActive, navigationShortcuts, navigationUtilities, resolveNavigationHref, type NavigationItem } from "./navigation";

const allItems: NavigationItem[] = [...navigationShortcuts, ...getNavigationGroups([{ id: "game-id", name: "나의 게임" }]).flatMap((group) => group.items), ...navigationUtilities];

describe("navigation destinations", () => {
  it.each([
    ["/learning", "/learning/languages", "언어 학습"],
    ["/learning", "/learning/languages/english/1", "언어 학습"],
    ["/learning", "/learning/languages/japanese/24", "언어 학습"],
    ["/career", "/career", "개요"],
    ["/career", "/career?tab=profile", "경력 자료"],
    ["/career", "/career?tab=resumes", "이력서"],
    ["/career", "/career?tab=portfolio", "포트폴리오"],
    ["/career", "/career?tab=applications", "지원 현황"],
    ["/tasks", "/tasks", "전체"],
    ["/tasks", "/tasks?view=today&tagId=tag", "오늘"],
    ["/tasks", "/tasks?view=routines&page=2", "루틴"],
    ["/tasks", "/tasks?view=invalid", "전체"],
    ["/calendar", "/calendar?date=2026-09-22", "주"],
    ["/calendar", "/calendar?date=2026-09-22&view=month", "월"],
    ["/ledger", "/ledger/reports", "공유 가계부"],
    ["/projects", "/projects?attention=review&q=work", "검토 필요"],
    ["/projects", "/projects/a-project", "전체 프로젝트"],
    ["/knowledge", "/knowledge?scope=general", "일반 문서"],
    ["/knowledge", "/knowledge?scope=games&trash=1", "휴지통"],
    ["/knowledge", "/knowledge/pages/a-document", "전체 문서"],
    ["/games", "/games", "게임 허브"],
    ["/games", "/games/notebooks", "게임 노트북"],
    ["/games", "/games/workspaces/monster-hunter", "몬스터 헌터"],
    ["/games", "/games/workspaces/arknights", "명일방주"],
    ["/games", "/games/workspaces/fate-grand-order", "페이트 그랜드 오더"],
    ["/games", "/games/workspaces/limbus-company", "림버스 컴퍼니"],
    ["/games", "/games/workspaces/wuthering-waves", "명조"],
    ["/games", "/games/workspaces/rimworld", "림월드"],
    ["/games", "/games/game-id/pages/a-document", "나의 게임"],
    ["/today", "/today#today-calendar", "오늘 일정"],
    ["/review", "/review#review-history-title", "최근 리뷰"],
    ["/settings", "/settings#settings-security", "보안"],
    ["/tools", "/tools", "Toolbox · Image"],
  ])("selects a single child in %s for %s", (parent, location, label) => {
    const item = allItems.find((item) => item.href === parent)!;
    expect(getCurrentNavigationDestination(location, item.children!)?.label).toBe(label);
  });

  it("requires a complete path segment even when queries and anchors are present", () => {
    expect(isNavigationItemActive("/tasks-other?view=all", "/tasks")).toBe(false);
    expect(isNavigationItemActive("/tasks?view=all#top", "/tasks")).toBe(true);
  });

  it("keeps dedicated game destinations separate from the notebook list and existing UUID links", () => {
    const children = allItems.find((item) => item.href === "/games")!.children!;
    expect(children.map((child) => child.href)).toEqual([
      "/games",
      "/games/workspaces/monster-hunter",
      "/games/workspaces/arknights",
      "/games/workspaces/fate-grand-order",
      "/games/workspaces/limbus-company",
      "/games/workspaces/wuthering-waves",
      "/games/workspaces/rimworld",
      "/games/notebooks",
      "/games/game-id",
    ]);
    expect(getCurrentNavigationDestination("/games/workspaces/missing", children)).toBeUndefined();
    expect(getCurrentNavigationDestination("/games/notebooks-other", children)).toBeUndefined();
  });

  it("preserves filters only for section jumps within the current page", () => {
    expect(resolveNavigationHref("/inbox?sort=title&page=2", "/inbox#inbox-guide")).toBe("/inbox?sort=title&page=2#inbox-guide");
    expect(resolveNavigationHref("/inbox?sort=title&page=2", "/settings#settings-security")).toBe("/settings#settings-security");
    expect(resolveNavigationHref("/tasks?view=routines", "/tasks?view=all")).toBe("/tasks?view=all");
  });
});
