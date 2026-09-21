export const CAREER_PREPARATION_TARGET = {
  startOn: "2026-09-21",
  readyOn: "2027-05-31",
  firstTargetOn: "2027-08-31",
  finalTargetOn: "2028-03-31",
  dailyMinutes: 120,
  weeklyMinutes: 840,
} as const;

export type CareerPlanLink = { title: string; href: string };
export type CareerPlanPhase = {
  id: string;
  startOn: string;
  endOn: string;
  period: string;
  title: string;
  focus: string;
  evidence: string;
  links: readonly CareerPlanLink[];
};

const workshop = (id: string) => `/learning/workshops/guided-activity-${id}`;

export const careerPlanPhases: readonly CareerPlanPhase[] = [
  {
    id: "baseline", startOn: "2026-09-21", endOn: "2026-10-31", period: "2026.9~10",
    title: "목표와 현재 실력 확인",
    focus: "C0에서 회사·직무 조건을 정하고 C1 기본기, C3 코딩 연습과 경력 카드 작성을 함께 시작합니다.",
    evidence: "공식 공고 10~20건의 요구·경력 증거 연결, 실제 경험 카드 6개 초안, 코테·실기·면접 첫 측정",
    links: [{ title: "목표 공고 분석", href: workshop("target-jd-matrix") }, { title: "경험 카드 작성", href: workshop("experience-vault") }],
  },
  {
    id: "frontend", startOn: "2026-11-01", endOn: "2027-01-31", period: "2026.11~2027.1",
    title: "기본기와 대표 서비스 개선",
    focus: "JS·TS·React·브라우저의 약점을 보완하고 하나의 사용자 흐름에 테스트·오류 복구를 연결합니다.",
    evidence: "직접 설명·수정할 수 있는 구현, 실패 재현과 복구, 대표 서비스 개선 사례 1개 초안",
    links: [{ title: "FE 통합 실습", href: workshop("frontend-core-integrated-flow") }, { title: "낯선 코드 실기", href: workshop("frontend-codebase-interview") }],
  },
  {
    id: "evidence", startOn: "2027-02-01", endOn: "2027-03-31", period: "2027.2~3",
    title: "설계·운영 경험을 채용 자료로",
    focus: "성능·네트워크·제품 협업을 실제 사례로 묶고 이력서와 답변을 다른 사람에게 검토받습니다.",
    evidence: "깊이 설명할 경력 사례 3개, JD별 이력서 2종, 개선 전후 측정과 외부 피드백 반영",
    links: [{ title: "CS·네트워크 실습", href: workshop("os-runtime-network") }, { title: "제품·협업 사례", href: workshop("product-collaboration") }, { title: "이력서·포트폴리오", href: workshop("resume-portfolio") }],
  },
  {
    id: "applications", startOn: "2027-04-01", endOn: "2027-05-31", period: "2027.4~5",
    title: "지원 준비 완료와 첫 지원",
    focus: "회사별 형식으로 코테·라이브 코딩·설계를 반복하고 실제 입사 의향이 있는 곳에 지원합니다.",
    evidence: "2027년 5월 말 지원 준비 점검, 맞춤 지원 자료, 전형별 결과와 다음 보완 행동",
    links: [{ title: "회사별 면접 준비", href: workshop("company-interview-pack") }, { title: "탐색 지원", href: workshop("market-pilot") }],
  },
  {
    id: "first-target", startOn: "2027-06-01", endOn: "2027-08-31", period: "2027.6~8",
    title: "목표 회사 면접과 첫 입사 목표",
    focus: "학습 시간 일부를 지원·면접·협상으로 옮깁니다. 8월에 처음 지원하지 않도록 전형과 인수인계 여유를 둡니다.",
    evidence: "지원→피드백→수정의 반복, 회사별 면접 기록, 서면 조건과 입사 일정 확인",
    links: [{ title: "지원 결과와 보완", href: workshop("application-loop") }, { title: "오퍼·입사 조건", href: workshop("offer-reference") }],
  },
  {
    id: "second-cycle", startOn: "2027-09-01", endOn: "2027-12-31", period: "2027.9~12",
    title: "미달성 시 막힌 단계부터 보완",
    focus: "서류·코테·실기·면접의 실패 원인을 나누고 최신 공고로 목표를 재검토합니다. 이미 입사했다면 이직 준비를 종료하고 새 역할 학습으로 전환합니다.",
    evidence: "막힌 전형 1개에 대한 보완 전후 비교, 갱신한 회사 목록과 다음 지원 결과",
    links: [{ title: "월간 준비 점검", href: workshop("monthly-career-review") }, { title: "분기별 공고 재검토", href: workshop("quarterly-route-review") }],
  },
  {
    id: "final-target", startOn: "2028-01-01", endOn: "2028-03-31", period: "2028.1~3",
    title: "최종 목표 기간의 전형·입사 관리",
    focus: "남은 전형·레퍼런스·오퍼·입사 일정을 관리하고 지원 중 드러난 약점을 우선 보완합니다.",
    evidence: "진행 중 전형별 다음 날짜, 확인된 서면 조건, 합의한 입사 일정 또는 목표 재검토",
    links: [{ title: "레퍼런스 준비", href: workshop("reference-readiness") }, { title: "오퍼 판단", href: workshop("offer-reference") }],
  },
];

export const careerWeeklySchedule = [
  { day: "월", title: "FE 기본기", detail: "JS·TS·브라우저의 약점을 문서와 작은 재현 코드로 확인", minutes: 120, href: workshop("browser-platform") },
  { day: "화", title: "코테·오답", detail: "처음 보는 문제 풀이, 복잡도·경계조건 설명과 재풀이", minutes: 120, href: "/learning/coding-tests" },
  { day: "수", title: "React·상태 설계", detail: "상태·캐시·비동기 흐름 구현과 실패·복구 검증", minutes: 120, href: workshop("server-state-cache") },
  { day: "목", title: "코테·제한시간 연습", detail: "문제 풀이와 오답 복습, 월 1회 이상 새 문제로 모의평가", minutes: 120, href: workshop("timed-coding-mock") },
  { day: "금", title: "대표 프로젝트", detail: "성능·테스트·운영 개선과 본인 판단·측정 근거 기록", minutes: 120, href: workshop("production-frontend-case-study") },
  { day: "토", title: "실기·설계·면접", detail: "낯선 코드 수정과 설계·기술 답변을 번갈아 연습", minutes: 120, href: workshop("frontend-codebase-interview") },
  { day: "일", title: "경력·회고", detail: "공고·경력·지원 준비 60분 + 복습·밀린 작업·다음 주 계획 60분", minutes: 120, href: workshop("monthly-career-review") },
] as const;

/** Date keys use Korea time; a past date never implies that a phase was completed. */
export function getCareerPlanPosition(now: Date) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const phase = careerPlanPhases.find((entry) => entry.startOn <= today && today <= entry.endOn);
  return {
    today,
    phase,
    status: phase ? "active" : today < CAREER_PREPARATION_TARGET.startOn ? "upcoming" : "ended",
  } as const;
}
