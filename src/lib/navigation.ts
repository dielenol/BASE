import {
  BarChart3,
  Bell,
  BookOpenText,
  Briefcase,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  CheckSquare2,
  CircleDollarSign,
  ClipboardCheck,
  Clock3,
  Code2,
  Cpu,
  CreditCard,
  FileText,
  FolderKanban,
  Gamepad2,
  GraduationCap,
  History,
  Image,
  Inbox,
  Landmark,
  Languages,
  LayoutDashboard,
  ListTodo,
  Map,
  MessageCircle,
  NotebookPen,
  Palette,
  Repeat2,
  Rocket,
  Settings,
  Shield,
  Smile,
  Sparkles,
  Trash2,
  Target,
  ArchiveRestore,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { GAME_PROFILES } from "@/modules/game-hub/catalog";
import type { GameKey } from "@/modules/game-hub/types";

export type NavigationDestination = {
  href: string;
  label: string;
  icon: LucideIcon;
  gameKey?: GameKey;
  exact?: boolean;
  activePaths?: readonly string[];
  default?: boolean;
};

export type NavigationItem = NavigationDestination & {
  children?: readonly NavigationDestination[];
};

export const learningNavigation = [
  { href: "/learning", label: "학습 홈", icon: LayoutDashboard, exact: true },
  { href: "/learning/start", label: "시작 준비", icon: Rocket, activePaths: ["/learning/diagnostic"] },
  { href: "/learning/roadmap", label: "커리큘럼", icon: Map, activePaths: ["/learning/learn", "/learning/workshops", "/learning/practice"] },
  { href: "/learning/coding-tests", label: "코딩 테스트", icon: Code2 },
  { href: "/learning/languages", label: "언어 학습", icon: Languages },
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
  { href: "/ledger/reports", label: "공유 가계부", icon: ClipboardCheck },
] as const satisfies readonly NavigationDestination[];

export const taskNavigation = [
  { href: "/tasks?view=all", label: "전체", icon: ListTodo, default: true },
  { href: "/tasks?view=today", label: "오늘", icon: LayoutDashboard },
  { href: "/tasks?view=upcoming", label: "예정", icon: CalendarDays },
  { href: "/tasks?view=waiting", label: "대기", icon: Clock3 },
  { href: "/tasks?view=someday", label: "언젠가", icon: Sparkles },
  { href: "/tasks?view=routines", label: "루틴", icon: Repeat2 },
  { href: "/tasks?view=completed", label: "완료", icon: CheckCircle2 },
  { href: "/tasks?view=trash", label: "휴지통", icon: Trash2 },
] as const satisfies readonly NavigationDestination[];

export const calendarNavigation = [
  { href: "/calendar?view=day", label: "일", icon: CalendarDays },
  { href: "/calendar?view=week", label: "주", icon: CalendarRange, default: true },
  { href: "/calendar?view=month", label: "월", icon: CalendarDays },
] as const satisfies readonly NavigationDestination[];

const items = {
  today: { href: "/today", label: "Today", icon: LayoutDashboard, children: [
    { href: "/today#today-capacity", label: "오늘의 용량", icon: BarChart3, default: true },
    { href: "/today#today-actions", label: "오늘의 다음 행동", icon: CheckSquare2 },
    { href: "/today#today-learning", label: "학습 요약", icon: GraduationCap },
    { href: "/today#today-calendar", label: "오늘 일정", icon: CalendarDays },
    { href: "/today#today-ledger", label: "가계 스냅샷", icon: CircleDollarSign },
  ] },
  inbox: { href: "/inbox", label: "인박스", icon: Inbox, children: [
    { href: "/inbox#inbox-capture", label: "바로 추가", icon: Inbox, default: true },
    { href: "/inbox#inbox-guide", label: "정리 질문", icon: ClipboardCheck },
  ] },
  chat: { href: "/chat", label: "BASE 대화", icon: MessageCircle },
  tasks: { href: "/tasks", label: "할 일", icon: CheckSquare2, children: taskNavigation },
  planning: { href: "/planning", label: "계획 지원", icon: CalendarRange },
  goals: { href: "/goals", label: "목표", icon: Target },
  habits: { href: "/habits", label: "습관", icon: Repeat2 },
  reports: { href: "/reports", label: "생활 리포트", icon: BarChart3 },
  projects: { href: "/projects", label: "프로젝트", icon: FolderKanban, children: [
    { href: "/projects", label: "전체 프로젝트", icon: FolderKanban, default: true },
    { href: "/projects?attention=review", label: "검토 필요", icon: ClipboardCheck },
    { href: "/projects?attention=no-next-action", label: "다음 행동 없음", icon: ListTodo },
  ] },
  calendar: { href: "/calendar", label: "캘린더", icon: CalendarDays, children: calendarNavigation },
  ledger: { href: "/ledger", label: "가계", icon: CircleDollarSign, children: ledgerNavigation },
  knowledge: { href: "/knowledge", label: "지식", icon: BookOpenText, children: [
    { href: "/knowledge", label: "전체 문서", icon: BookOpenText, default: true },
    { href: "/knowledge?scope=general", label: "일반 문서", icon: FileText },
    { href: "/knowledge?scope=games", label: "게임 문서", icon: Gamepad2 },
    { href: "/knowledge?trash=1", label: "휴지통", icon: Trash2 },
  ] },
  games: { href: "/games", label: "게임", icon: Gamepad2, children: [
    { href: "/games", label: "게임 허브", icon: Gamepad2, exact: true },
    ...GAME_PROFILES.map((game) => ({ href: `/games/workspaces/${game.key}`, label: game.name, icon: Gamepad2, gameKey: game.key })),
    { href: "/games/notebooks", label: "게임 노트북", icon: BookOpenText, exact: true },
  ] },
  tools: { href: "/tools", label: "도구", icon: Wrench, children: [
    { href: "/tools#tools-image", label: "Toolbox · Image", icon: Image, default: true },
    { href: "/tools#tools-projects", label: "사이드 프로젝트", icon: Code2 },
  ] },
  review: { href: "/review", label: "주간 리뷰", icon: Sparkles, children: [
    { href: "/review#review-current", label: "이번 주 리뷰", icon: ClipboardCheck, default: true },
    { href: "/review#review-history-title", label: "최근 리뷰", icon: History },
  ] },
  career: { href: "/career", label: "커리어", icon: Briefcase, children: [
    { href: "/career", label: "개요", icon: LayoutDashboard, default: true },
    { href: "/career?tab=profile", label: "경력 자료", icon: Briefcase },
    { href: "/career?tab=resumes", label: "이력서", icon: FileText },
    { href: "/career?tab=portfolio", label: "포트폴리오", icon: Code2 },
    { href: "/career?tab=applications", label: "지원 현황", icon: ClipboardCheck },
  ] },
  learning: { href: "/learning", label: "학습", icon: GraduationCap, children: learningNavigation },
  settings: { href: "/settings", label: "설정", icon: Settings, children: [
    { href: "/settings#settings-calendar", label: "Google Calendar", icon: CalendarDays, default: true },
    // Same order as the page, which lays its cards out as a left then a right column.
    { href: "/settings#settings-day-window", label: "활동 시간", icon: Clock3 },
    { href: "/settings#settings-time-zone-section", label: "시간대", icon: CalendarRange },
    { href: "/settings#settings-appearance", label: "화면", icon: Palette },
    { href: "/settings#settings-emoji", label: "커스텀 이모지", icon: Smile },
    { href: "/settings#settings-notifications", label: "알림", icon: Bell },
    { href: "/settings#settings-backup", label: "백업", icon: History },
    { href: "/settings/recovery", label: "복구함", icon: ArchiveRestore, exact: true },
    { href: "/settings#settings-security", label: "보안", icon: Shield },
  ] },
} as const satisfies Record<string, NavigationItem>;

export const navigationShortcuts = [items.today, items.inbox, items.chat] as const;

export const navigationGroups = [
  { id: "work", label: "일과 일정", items: [items.tasks, items.projects, items.calendar, items.planning, items.review] },
  { id: "growth", label: "지식과 성장", items: [items.goals, items.habits, items.knowledge, items.learning, items.career] },
  { id: "life", label: "생활과 취미", items: [items.reports, items.ledger, items.games] },
] as const;

export type NavigationGroup = Omit<(typeof navigationGroups)[number], "items"> & { items: readonly NavigationItem[] };
export type NavigationGame = { id: string; name: string };

export function getNavigationGroups(games: readonly NavigationGame[]): NavigationGroup[] {
  return navigationGroups.map((group) => ({
    ...group,
    items: group.items.map((item) => item.href === "/games" ? {
      ...item,
      children: [...item.children, ...games.map((game) => ({ href: `/games/${game.id}`, label: game.name, icon: BookOpenText }))],
    } : item),
  }));
}
export const navigationUtilities = [items.tools, items.settings] as const;
export const mobilePrimaryItems = [items.today, items.inbox, items.tasks, items.calendar] as const;

export function isNavigationItemActive(location: string, href: string) {
  const pathname = location.split(/[?#]/, 1)[0];
  const target = href.split(/[?#]/, 1)[0];
  return pathname === target || pathname.startsWith(`${target}/`);
}

export function isNavigationDestinationActive(location: string, item: NavigationDestination) {
  const current = new URL(location, "https://life-os.local");
  const target = new URL(item.href, current.origin);
  const pathMatches = item.exact ? current.pathname === target.pathname : isNavigationItemActive(current.pathname, target.pathname);
  return (pathMatches
    && (!target.hash || current.hash === target.hash)
    && [...target.searchParams].every(([key, value]) => current.searchParams.get(key) === value))
    || (item.activePaths?.some((path) => isNavigationItemActive(current.pathname, path)) ?? false);
}

export function getCurrentNavigationDestination(location: string, items: readonly NavigationDestination[]) {
  // Specific query/anchor destinations take precedence over their page overview.
  const matches = items.filter((item) => isNavigationDestinationActive(location, item));
  return matches.findLast((item) => /[?#]/.test(item.href))
    ?? matches[0]
    ?? items.find((item) => item.default && isNavigationItemActive(location, item.href));
}

export function resolveNavigationHref(location: string, href: string) {
  const current = new URL(location, "https://life-os.local");
  const target = new URL(href, current.origin);
  // Jump within the current page without resetting its sorting or pagination.
  if (target.hash && !target.search && current.pathname === target.pathname) {
    return `${target.pathname}${current.search}${target.hash}`;
  }
  return href;
}
