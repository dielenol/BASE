export const lessonFixture = {
  id: "lesson-web",
  slug: "web",
  track: "web",
  module: "week-01",
  order: 1,
  title: "웹 요청",
  summary: "요청과 응답을 관찰하는 첫 수업입니다.",
  estimatedMinutes: 30,
  prerequisites: [],
  outcomes: ["요청을 설명한다", "응답을 확인한다"],
  tags: ["http"],
  resources: [
    { title: "HTTP", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP" },
  ],
};
export const assignmentFixture = {
  title: "작은 과제",
  objectives: ["입력을 검증한다", "결과를 기록한다"],
  brief: "정상 입력과 잘못된 입력의 처리 결과를 비교하는 과제입니다.",
  constraints: ["원본을 변경하지 않는다"],
  acceptanceCriteria: ["정상을 허용한다", "누락을 거부한다"],
  testPlan: ["경계 양쪽을 실행한다"],
  reflectionQuestions: ["어떤 경계를 확인했는가?"],
  estimatedMinutes: 30,
};
export const submissionFixture = {
  assignmentId: "f8a699cd-f7b5-4bd2-9c65-9f5908fab612",
  idempotencyKey: "f8a699cd-f7b5-4bd2-9c65-9f5908fab613",
  repositoryUrl: "https://github.com/example/learning",
  commitUrl: "https://github.com/example/learning/commit/abcdef1",
  pullRequestUrl: "",
  implementationSummary: "정상 입력과 실패 입력을 모두 검증한 구현 기록입니다.",
  codeExcerpt: "",
  testEvidence: "정상 입력 허용, 누락 입력 거부를확인했습니다.",
  reflection: "타입 선언만으로 외부 JSON을 신뢰할 수 없음을 확인했습니다.",
  criteriaChecks: ["누락을 거부한다"],
};
