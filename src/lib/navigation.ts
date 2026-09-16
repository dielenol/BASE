import {
  BookOpenText,
  CalendarDays,
  CheckSquare2,
  CircleDollarSign,
  FolderKanban,
  Gamepad2,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Settings,
  Sparkles,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type NavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

const items = {
  today: { href: "/today", label: "Today", icon: LayoutDashboard },
  inbox: { href: "/inbox", label: "인박스", icon: Inbox },
  tasks: { href: "/tasks", label: "할 일", icon: CheckSquare2 },
  projects: { href: "/projects", label: "프로젝트", icon: FolderKanban },
  calendar: { href: "/calendar", label: "캘린더", icon: CalendarDays },
  ledger: { href: "/ledger", label: "가계", icon: CircleDollarSign },
  knowledge: { href: "/knowledge", label: "지식", icon: BookOpenText },
  games: { href: "/games", label: "게임", icon: Gamepad2 },
  tools: { href: "/tools", label: "도구", icon: Wrench },
  review: { href: "/review", label: "주간 리뷰", icon: Sparkles },
  learning: { href: "/learning", label: "학습", icon: GraduationCap },
  settings: { href: "/settings", label: "설정", icon: Settings },
} as const satisfies Record<string, NavigationItem>;

export const navigationShortcuts = [items.today, items.inbox] as const;

export const navigationGroups = [
  { id: "work", label: "일과 일정", items: [items.tasks, items.projects, items.calendar, items.review] },
  { id: "growth", label: "지식과 성장", items: [items.knowledge, items.learning] },
  { id: "life", label: "생활과 취미", items: [items.ledger, items.games] },
] as const;

export type NavigationGroup = (typeof navigationGroups)[number];
export const navigationUtilities = [items.tools, items.settings] as const;
export const mobilePrimaryItems = [items.today, items.inbox, items.tasks, items.calendar] as const;

export function isNavigationItemActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
