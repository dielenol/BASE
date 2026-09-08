export type DiagnosticArea =
  "web" | "javascript" | "typescript-react" | "backend" | "database" | "ai";

export type DiagnosticQuestion = {
  id: string;
  area: DiagnosticArea;
  prompt: string;
  options: readonly { value: string; label: string }[];
  answer: string;
};

const commonOptions = {
  trueFalse: [
    { value: "true", label: "맞다" },
    { value: "false", label: "아니다" },
    { value: "unknown", label: "잘 모르겠다" },
  ],
};

export const diagnosticQuestions: readonly DiagnosticQuestion[] = [
  {
    id: "web-1",
    area: "web",
    prompt: "DNS는 도메인 이름을 서버의 IP 주소와 연결하는 과정에 관여한다.",
    options: commonOptions.trueFalse,
    answer: "true",
  },
  {
    id: "web-2",
    area: "web",
    prompt: "동작을 실행하는 UI는 기본적으로 어떤 HTML 요소가 가장 적합한가요?",
    options: [
      { value: "button", label: "button" },
      { value: "div", label: "div" },
      { value: "span", label: "span" },
    ],
    answer: "button",
  },
  {
    id: "js-1",
    area: "javascript",
    prompt:
      "Promise callback은 일반 timer task보다 먼저 처리되는 microtask queue를 사용한다.",
    options: commonOptions.trueFalse,
    answer: "true",
  },
  {
    id: "js-2",
    area: "javascript",
    prompt: "클로저가 보존하는 것은 무엇인가요?",
    options: [
      { value: "lexical", label: "선언 당시의 렉시컬 환경" },
      { value: "dom", label: "현재 DOM 전체" },
      { value: "thread", label: "별도 JavaScript 스레드" },
    ],
    answer: "lexical",
  },
  {
    id: "ts-react-1",
    area: "typescript-react",
    prompt:
      "외부 JSON 값은 TypeScript interface를 선언하는 것만으로 런타임 검증된다.",
    options: commonOptions.trueFalse,
    answer: "false",
  },
  {
    id: "ts-react-2",
    area: "typescript-react",
    prompt:
      "기존 props에서 계산 가능한 값은 일반적으로 어디에 두는 것이 좋은가요?",
    options: [
      { value: "derive", label: "렌더 중 계산한다" },
      { value: "effect", label: "effect로 별도 state에 복사한다" },
      { value: "global", label: "항상 전역 store에 둔다" },
    ],
    answer: "derive",
  },
  {
    id: "backend-1",
    area: "backend",
    prompt: "로그인 여부만 확인하면 모든 리소스의 인가도 자동으로 해결된다.",
    options: commonOptions.trueFalse,
    answer: "false",
  },
  {
    id: "backend-2",
    area: "backend",
    prompt:
      "Next.js UI에서 발생한 내부 mutation에 우선 고려할 패턴은 무엇인가요?",
    options: [
      { value: "action", label: "Server Action" },
      { value: "get", label: "GET Route Handler" },
      { value: "local", label: "localStorage만 사용" },
    ],
    answer: "action",
  },
  {
    id: "database-1",
    area: "database",
    prompt: "foreign key의 주요 목적은 무엇인가요?",
    options: [
      { value: "integrity", label: "관계의 참조 무결성" },
      { value: "style", label: "컬럼 이름 통일" },
      { value: "cache", label: "브라우저 캐시 생성" },
    ],
    answer: "integrity",
  },
  {
    id: "database-2",
    area: "database",
    prompt: "모든 컬럼에 인덱스를 만들면 읽기와 쓰기가 모두 항상 빨라진다.",
    options: commonOptions.trueFalse,
    answer: "false",
  },
  {
    id: "ai-1",
    area: "ai",
    prompt: "LLM이 높은 확률로 생성한 문장은 반드시 사실이다.",
    options: commonOptions.trueFalse,
    answer: "false",
  },
  {
    id: "ai-2",
    area: "ai",
    prompt:
      "AI에 연결된 도구의 안전성을 높이는 가장 기본적인 원칙은 무엇인가요?",
    options: [
      { value: "least", label: "최소 권한" },
      { value: "prompt", label: "긴 system prompt만 사용" },
      { value: "admin", label: "관리자 권한을 기본 제공" },
    ],
    answer: "least",
  },
];

export function scoreDiagnostic(values: Record<string, string>) {
  const areas = new Map<DiagnosticArea, { correct: number; total: number }>();
  for (const question of diagnosticQuestions) {
    const current = areas.get(question.area) ?? { correct: 0, total: 0 };
    current.total += 1;
    if (values[question.id] === question.answer) current.correct += 1;
    areas.set(question.area, current);
  }

  return Object.fromEntries(
    [...areas.entries()].map(([area, score]) => [
      area,
      Math.round((score.correct / score.total) * 100),
    ]),
  );
}

export function recommendModule(scores: Record<string, number>) {
  if ((scores.web ?? 0) < 80) return "week-01";
  if ((scores.javascript ?? 0) < 80) return "week-03";
  if ((scores["typescript-react"] ?? 0) < 80) return "week-05";
  if ((scores.backend ?? 0) < 80) return "week-08";
  if ((scores.database ?? 0) < 80) return "week-09";
  if ((scores.ai ?? 0) < 80) return "week-13";
  return "week-16";
}
