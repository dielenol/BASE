import {
  BookOpen,
  BriefcaseBusiness,
  Code2,
  Dumbbell,
  FolderKanban,
  Gamepad2,
  HeartPulse,
  House,
  Palette,
  Plane,
  Target,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ProjectIconName } from "@/modules/tasks/project-icons";

const PROJECT_ICONS: Record<ProjectIconName, LucideIcon> = {
  folder: FolderKanban,
  target: Target,
  code: Code2,
  briefcase: BriefcaseBusiness,
  health: HeartPulse,
  fitness: Dumbbell,
  game: Gamepad2,
  book: BookOpen,
  home: House,
  travel: Plane,
  money: WalletCards,
  creative: Palette,
};

const PROJECT_ICON_LABELS: Record<ProjectIconName, string> = {
  folder: "기본",
  target: "목표",
  code: "개발",
  briefcase: "업무",
  health: "건강",
  fitness: "운동",
  game: "게임",
  book: "학습",
  home: "생활",
  travel: "여행",
  money: "재정",
  creative: "창작",
};

const PROJECT_ICON_OPTIONS = Object.entries(PROJECT_ICON_LABELS) as Array<
  [ProjectIconName, string]
>;

export function ProjectIcon({
  icon,
  color,
  size = "md",
  className,
}: {
  icon: ProjectIconName;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const Icon = PROJECT_ICONS[icon] ?? FolderKanban;
  return (
    <span
      aria-hidden="true"
      data-project-icon={icon}
      className={cn(
        "inline-flex shrink-0 items-center justify-center border border-border text-foreground",
        size === "sm" && "size-7 rounded-lg [&_svg]:size-3.5",
        size === "md" && "size-10 rounded-xl [&_svg]:size-5",
        size === "lg" && "size-12 rounded-xl [&_svg]:size-6",
        className,
      )}
      style={{
        backgroundColor: `${color}18`,
      }}
    >
      <Icon strokeWidth={1.8} />
    </span>
  );
}

export function ProjectIconPicker({
  value,
  color,
  onValueChange,
  disabled = false,
}: {
  value: ProjectIconName;
  color: string;
  onValueChange: (value: ProjectIconName) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="text-sm font-medium">대표 아이콘</legend>
      <div className="grid grid-cols-6 gap-2">
        {PROJECT_ICON_OPTIONS.map(([icon, label]) => (
          <Button
            key={icon}
            type="button"
            variant="outline"
            className={cn(
              "h-12 w-full px-0",
              value === icon && "border-primary ring-2 ring-primary/30",
            )}
            aria-label={`대표 아이콘: ${label}`}
            aria-pressed={value === icon}
            title={label}
            onClick={() => onValueChange(icon)}
          >
            <ProjectIcon icon={icon} color={color} size="sm" />
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
