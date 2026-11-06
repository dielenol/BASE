import {
  BookOpen,
  Bookmark,
  Bot,
  Brain,
  BriefcaseBusiness,
  CalendarDays,
  Camera,
  ChartNoAxesCombined,
  CodeXml,
  Compass,
  Dumbbell,
  FileText,
  FlaskConical,
  Gamepad2,
  GraduationCap,
  HeartPulse,
  House,
  Lightbulb,
  ListTodo,
  Map as MapIcon,
  Music,
  NotebookPen,
  Palette,
  PenLine,
  Plane,
  Swords,
  Target,
  Trophy,
  Users,
  Utensils,
  Wallet,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";

type KnowledgeIconPreset = {
  value: `svg:${string}`;
  label: string;
  Icon: LucideIcon;
};

// Values are stored in the existing 16-character document icon field.
export const KNOWLEDGE_ICON_PRESETS: readonly KnowledgeIconPreset[] = [
  { value: "svg:file", label: "문서", Icon: FileText },
  { value: "svg:notebook", label: "노트", Icon: NotebookPen },
  { value: "svg:tasks", label: "할 일", Icon: ListTodo },
  { value: "svg:calendar", label: "일정", Icon: CalendarDays },
  { value: "svg:target", label: "목표", Icon: Target },
  { value: "svg:bookmark", label: "북마크", Icon: Bookmark },
  { value: "svg:book", label: "독서", Icon: BookOpen },
  { value: "svg:brain", label: "사고", Icon: Brain },
  { value: "svg:lightbulb", label: "아이디어", Icon: Lightbulb },
  { value: "svg:graduation", label: "학습", Icon: GraduationCap },
  { value: "svg:briefcase", label: "업무", Icon: BriefcaseBusiness },
  { value: "svg:code", label: "개발", Icon: CodeXml },
  { value: "svg:bot", label: "AI", Icon: Bot },
  { value: "svg:flask", label: "실험", Icon: FlaskConical },
  { value: "svg:users", label: "사람", Icon: Users },
  { value: "svg:heart", label: "건강", Icon: HeartPulse },
  { value: "svg:dumbbell", label: "운동", Icon: Dumbbell },
  { value: "svg:food", label: "식사", Icon: Utensils },
  { value: "svg:wallet", label: "재정", Icon: Wallet },
  { value: "svg:chart", label: "통계", Icon: ChartNoAxesCombined },
  { value: "svg:home", label: "생활", Icon: House },
  { value: "svg:map", label: "지도", Icon: MapIcon },
  { value: "svg:compass", label: "탐색", Icon: Compass },
  { value: "svg:plane", label: "여행", Icon: Plane },
  { value: "svg:pen", label: "글쓰기", Icon: PenLine },
  { value: "svg:palette", label: "창작", Icon: Palette },
  { value: "svg:camera", label: "사진", Icon: Camera },
  { value: "svg:music", label: "음악", Icon: Music },
  { value: "svg:gamepad", label: "게임", Icon: Gamepad2 },
  { value: "svg:swords", label: "전투", Icon: Swords },
  { value: "svg:wand", label: "마법", Icon: WandSparkles },
  { value: "svg:trophy", label: "성과", Icon: Trophy },
];

const presetsByValue = new Map<string, KnowledgeIconPreset>(
  KNOWLEDGE_ICON_PRESETS.map((preset) => [preset.value, preset]),
);

export function isKnowledgeIconPresetValue(value?: string | null) {
  return getKnowledgeIconPreset(value) !== undefined;
}

export function getKnowledgeIconPreset(value?: string | null) {
  return value ? presetsByValue.get(value) : undefined;
}
