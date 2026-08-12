export const PROJECT_ICON_NAMES = [
  "folder",
  "target",
  "code",
  "briefcase",
  "health",
  "fitness",
  "game",
  "book",
  "home",
  "travel",
  "money",
  "creative",
] as const;

export type ProjectIconName = (typeof PROJECT_ICON_NAMES)[number];

export const DEFAULT_PROJECT_ICON: ProjectIconName = "folder";
