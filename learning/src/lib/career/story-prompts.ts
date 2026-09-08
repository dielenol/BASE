import { careerStoryPromptSchema, type CareerStoryPrompt } from "./schemas";

const EVIDENCE_UNIT = "career-unit-evidence-bank";

function prompt(
  id: string,
  question: string,
  intent: string,
  evidenceHints: readonly string[],
): CareerStoryPrompt {
  return careerStoryPromptSchema.parse({
    id,
    unitId: EVIDENCE_UNIT,
    question,
    intent,
    evidenceHints,
  });
}

export const careerStoryPrompts: readonly CareerStoryPrompt[] = [
  prompt(
    "career-prompt-hardest-problem",
    "지금까지 다룬 문제 중 가장 어려웠던 것은 무엇이고 어떻게 해결했나요?",
    "문제를 어떻게 좁히고 어떤 증거로 원인을 특정하는지 봅니다. 난이도 자랑이 아니라 진단 절차를 확인합니다.",
    [
      "과제 제출의 구현 요약과 회고",
      "레슨 진단 연습에서 정상/실패 기록을 비교한 부분",
      "주간 회고의 장애물 항목",
    ],
  ),
  prompt(
    "career-prompt-tradeoff-decision",
    "기술 선택에서 트레이드오프를 두고 고민했던 경험을 말해 주세요.",
    "버린 대안에 이유가 붙어 있는지, 선택 기준이 상황과 연결되는지 봅니다.",
    [
      "레슨 독립 실습의 판정과 '가장 작은 개선안'",
      "제출 회고의 대안 검토 기록",
      "코딩 테스트 풀이의 자료구조 선택 근거",
    ],
  ),
  prompt(
    "career-prompt-performance-fix",
    "성능 문제를 발견하고 개선한 경험이 있나요?",
    "측정 없이 최적화하지 않는지, 개선을 같은 조건에서 재검증했는지 봅니다.",
    [
      "성능·접근성 레슨의 측정값과 릴리스 기준",
      "복잡도 레슨의 array·Map 비용 비교 기록",
      "코딩 테스트 풀이의 시간·공간 복잡도",
    ],
  ),
  prompt(
    "career-prompt-accessibility",
    "접근성을 고려해 구현을 바꾼 경험이 있나요?",
    "자동 검사 통과가 아니라 실제 사용 흐름을 확인했는지 봅니다.",
    [
      "시맨틱 HTML 레슨의 keyboard 6단계 기록",
      "접근성 레슨의 진단 연습 비교 기록",
      "폼 과제 제출의 합격 기준 체크",
    ],
  ),
  prompt(
    "career-prompt-bug-prevention",
    "같은 버그가 다시 생기지 않게 만든 경험을 말해 주세요.",
    "일회성 수정과 구조적 방지를 구분하는지, 재발 방지를 검증했는지 봅니다.",
    [
      "멱등성·인덱스 레슨의 제약 설계",
      "테스트 피라미드 레슨의 계층별 검증 배치",
      "제출의 테스트 증거",
    ],
  ),
  prompt(
    "career-prompt-collaboration-feedback",
    "받은 피드백 중 자신의 방식을 바꾸게 한 것이 있나요?",
    "피드백을 수용하는 태도와 함께, 무엇을 근거로 수용/거절했는지 봅니다.",
    [
      "AI 루브릭 피드백의 개선 항목과 이후 제출 차이",
      "주간 회고의 다음 계획",
      "코드 리뷰에서 나온 지적과 반영 결과",
    ],
  ),
  prompt(
    "career-prompt-learning-method",
    "새로운 기술을 어떻게 학습하시나요?",
    "학습 방법에 검증 단계가 있는지 봅니다. '문서를 읽는다'로 끝나면 근거가 없습니다.",
    [
      "레슨의 '실습 전 예측'과 실제 관찰의 차이 기록",
      "확인 문제 오답과 그 뒤의 재학습",
      "학습 시간 기록의 활동 유형 분포",
    ],
  ),
  prompt(
    "career-prompt-ai-boundary",
    "AI 도구를 개발에 어떻게 쓰고 계신가요?",
    "생산성 주장보다 검증 경계를 어떻게 두는지 봅니다. AI 결과를 무엇으로 확인하는지가 핵심입니다.",
    [
      "구조화 출력 레슨의 schema 검증과 fallback",
      "도구 호출·사람 승인 레슨의 권한 경계",
      "AI 피드백을 사람 검증으로 확정한 과제 기록",
    ],
  ),
];

export const careerStoryPromptById = new Map(
  careerStoryPrompts.map((entry) => [entry.id, entry]),
);

export function getCareerStoryPrompt(id: string) {
  return careerStoryPromptById.get(id);
}
