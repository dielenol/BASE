import { describe, expect, it } from "vitest";

import { getCurrentNavigationDestination, getNavigationGroups, isNavigationItemActive, navigationShortcuts, navigationUtilities, resolveNavigationHref } from "./navigation";

const allItems = [...navigationShortcuts, ...getNavigationGroups([{ id: "game-id", name: "나의 게임" }]).flatMap((group) => group.items), ...navigationUtilities];

describe("navigation destinations", () => {
  it.each([
    ["/tasks", "/tasks", "전체"],
    ["/tasks", "/tasks?view=today&tagId=tag", "오늘"],
    ["/tasks", "/tasks?view=routines&page=2", "루틴"],
    ["/tasks", "/tasks?view=invalid", "전체"],
    ["/calendar", "/calendar?date=2026-09-22", "주"],
    ["/calendar", "/calendar?date=2026-09-22&view=month", "월"],
    ["/projects", "/projects?attention=review&q=work", "검토 필요"],
    ["/projects", "/projects/a-project", "전체 프로젝트"],
    ["/knowledge", "/knowledge?scope=general", "일반 문서"],
    ["/knowledge", "/knowledge?scope=games&trash=1", "휴지통"],
    ["/knowledge", "/knowledge/pages/a-document", "전체 문서"],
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

  it("preserves filters only for section jumps within the current page", () => {
    expect(resolveNavigationHref("/inbox?sort=title&page=2", "/inbox#inbox-guide")).toBe("/inbox?sort=title&page=2#inbox-guide");
    expect(resolveNavigationHref("/inbox?sort=title&page=2", "/settings#settings-security")).toBe("/settings#settings-security");
    expect(resolveNavigationHref("/tasks?view=routines", "/tasks?view=all")).toBe("/tasks?view=all");
  });
});
