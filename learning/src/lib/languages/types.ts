export type LanguageId = "english" | "japanese";
export type LanguagePhase = "foundation" | "daily" | "literacy" | "expression";
export type LanguageConceptKind = "foundation" | "grammar" | "practice" | "method";

export type LanguageConcept = {
  title: string;
  explanation: string;
  kind: LanguageConceptKind;
  /** Only practice concepts carry an answer; it stays out of the explanation so the learner can attempt first. */
  answer?: string;
  /** A foundation card's own quick check: the prompt is shown under the card and the answer stays folded. */
  check?: { prompt: string; answer: string };
};

export type LanguageWeek = {
  week: number;
  title: string;
  phase: LanguagePhase;
  goal: string;
  concepts: LanguageConcept[];
  examples: { text: string; meaning: string; reading?: string }[];
  vocabulary: { term: string; meaning: string; reading?: string }[];
  expressions: {
    phrase: string;
    meaning: string;
    usage: string;
    example: string;
    exampleMeaning: string;
    reading?: string;
    exampleReading?: string;
  }[];
  days: { day: number; title: string; task: string; output: string }[];
  assignment: {
    prompt: string;
    template: string;
    example: string;
    checks: string[];
  };
  recovery: string;
};

export type LanguageCourse = {
  id: LanguageId;
  name: string;
  nativeName: string;
  lang: "en" | "ja";
  description: string;
  startingPoint: string;
  outcome: string;
  /** Planned minutes for one study day. */
  dailyMinutes: number;
  /** The daily time split shown with every day's task. */
  routine: string;
  weeks: LanguageWeek[];
  resources: { title: string; url: string; guide: string; weeks: number[] }[];
};

export const languagePhases: { id: LanguagePhase; title: string; description: string }[] = [
  { id: "foundation", title: "기초를 내 말로", description: "1–6주 · 소리와 문장을 익히고 짧게 읽고 씁니다." },
  { id: "daily", title: "일상에서 주고받기", description: "7–12주 · 상황을 이해하고 질문과 답변을 이어 갑니다." },
  { id: "literacy", title: "읽고 쓰는 힘", description: "13–18주 · 글의 요점을 파악하고 내 생각을 문단으로 씁니다." },
  { id: "expression", title: "자유롭게 이해하고 표현하기", description: "19–24주 · 관심 있는 글과 대화를 이해하고 경험과 생각을 자연스럽게 전합니다." },
];
