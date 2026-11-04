export type StudyActivityValue = "theory" | "practice" | "project" | "review";

export type StudyActivityOption = { value: StudyActivityValue; label: string };

/** Default activity choices for the coding curriculum; the first option is the default for a new log. */
export const studyActivityOptions: StudyActivityOption[] = [
  { value: "theory", label: "이론" },
  { value: "practice", label: "독립 실습" },
  { value: "project", label: "앱 구현" },
  { value: "review", label: "테스트·회고" },
];

/** Activity choices for a language week; the stored values stay the same, only the wording changes. */
export const languageStudyActivityOptions: StudyActivityOption[] = [
  { value: "theory", label: "개념·예문" },
  { value: "practice", label: "말하기·쓰기 연습" },
  { value: "review", label: "복습·점검" },
];

/** Falls back to the generic label so a stored value outside the given set (e.g. `project` on a language week) still reads as a label. */
export function studyActivityLabel(value: string, options: StudyActivityOption[] = studyActivityOptions) {
  return options.find((option) => option.value === value)?.label
    ?? studyActivityOptions.find((option) => option.value === value)?.label
    ?? value;
}
