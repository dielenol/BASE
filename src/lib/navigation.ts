import {
  BarChart3,
  BookOpenText,
  Briefcase,
  CalendarDays,
  CalendarRange,
  CheckSquare2,
  CircleDollarSign,
  ClipboardCheck,
  Code2,
  Cpu,
  CreditCard,
  FolderKanban,
  Gamepad2,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Landmark,
  Map,
  NotebookPen,
  Repeat2,
  Rocket,
  Settings,
  Sparkles,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type NavigationDestination = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  activePaths?: readonly string[];
};

export type NavigationItem = NavigationDestination & {
  children?: readonly NavigationDestination[];
};

export const learningNavigation = [
  { href: "/learning", label: "학습 홈", icon: LayoutDashboard, exact: true },
  { href: "/learning/start", label: "시작 준비", icon: Rocket, activePaths: ["/learning/diagnostic"] },
  { href: "/learning/roadmap", label: "커리큘럼", icon: Map, activePaths: ["/learning/learn", "/learning/workshops", "/learning/practice"] },
  { href: "/learning/coding-tests", label: "코딩 테스트", icon: Code2 },
  { href: "/learning/glossary", label: "용어 회상", icon: BookOpenText },
  { href: "/learning/assignments", label: "과제", icon: ClipboardCheck },
  { href: "/learning/career", label: "이직 준비", icon: Briefcase },
  { href: "/learning/hardware", label: "컴퓨터 하드웨어", icon: Cpu },
  { href: "/learning/review", label: "주간 회고", icon: NotebookPen },
  { href: "/learning/settings", label: "학습 설정", icon: Settings },
] as const satisfies readonly NavigationDestination[];

export const ledgerNavigation = [
  { href: "/ledger", label: "원장·분석", icon: BarChart3, exact: true },
  { href: "/ledger/recurring", label: "고정 항목", icon: Repeat2 },
  { href: "/ledger/loans", label: "대출", icon: Landmark },
  { href: "/ledger/cards", label: "신용카드", icon: CreditCard },
  { href: "/ledger/cashflow", label: "가용현금", icon: CalendarRange },
] as const satisfies readonly NavigationDestination[];

const items = {
  today: { href: "/today", label: "Today", icon: LayoutDashboard },
  inbox: { href: "/inbox", label: "인박스", icon: Inbox },
  tasks: { href: "/tasks", label: "할 일", icon: CheckSquare2 },
  projects: { href: "/projects", label: "프로젝트", icon: FolderKanban },
  calendar: { href: "/calendar", label: "캘린더", icon: CalendarDays },
  ledger: { href: "/ledger", label: "가계", icon: CircleDollarSign, children: ledgerNavigation },
  knowledge: { href: "/knowledge", label: "지식", icon: BookOpenText },
  games: { href: "/games", label: "게임", icon: Gamepad2 },
  tools: { href: "/tools", label: "도구", icon: Wrench },
  review: { href: "/review", label: "주간 리뷰", icon: Sparkles },
  learning: { href: "/learning", label: "학습", icon: GraduationCap, children: learningNavigation },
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

export function isNavigationDestinationActive(pathname: string, item: NavigationDestination) {
  return (item.exact ? pathname === item.href : isNavigationItemActive(pathname, item.href))
    || (item.activePaths?.some((path) => isNavigationItemActive(pathname, path)) ?? false);
}
