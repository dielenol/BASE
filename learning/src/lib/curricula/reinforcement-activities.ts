import type { GuidedActivity } from "./schemas";

const privacyNotice =
  "실제 이름·회사명·연락처·보상 수치·사용자 원문·비밀은 저장하지 않습니다. 비식별 요약과 본인이 관리하는 개인 원본 링크만 남깁니다.";

export const reinforcementActivities: readonly GuidedActivity[] = [
  {
    id: "guided-activity-career-deadline-plan",
    title: "하루 2시간 이직 준비 계획",
    outcome:
      "2027년 5월 지원 준비, 8월 첫 입사 목표와 2028년 1~3월 최종 목표를 주 14시간의 일정·실제 결과물·재점검 날짜에 연결한다.",
    action:
      "목표 회사 조건과 현재 실력을 확인하고 요일별 120분 블록을 다음 2주에 배치한다. 공고·경력·코테·실기 준비를 함께 진행하고 월간 점검일, 막힌 경우 보완할 범위와 지원 시작 시점을 정한다.",
    resources: [
      { title: "LINE Pay Frontend Engineer", url: "https://careers.linecorp.com/jobs/3005/", readingGuide: "자격요건·우대사항·전형안내를 구분해 읽고 기본기, 개발·운영, AI 도구 활용과 코테를 내 증거에 연결한다. 채용 여부와 전형은 다시 확인한다." },
      { title: "MDN Curriculum", url: "https://developer.mozilla.org/en-US/curriculum/", readingGuide: "Core와 Extensions에서 JS·접근성·성능·보안·테스트의 약점을 골라 다음 2주의 직접 구현 결과와 연결한다." },
    ],
    evidencePrompt:
      "직무·회사 조건의 비식별 요약, 공고 확인일, 목표 시점, 다음 2주 요일별 120분 배치와 첫 결과물, 기준선 미확인 항목, 월간 점검일과 지연 시 줄일 범위를 기록한다.",
    estimatedMinutes: 120,
    privacyNotice,
  },
  {
    id: "guided-activity-frontend-codebase-interview",
    title: "낯선 코드 읽기·라이브 수정",
    outcome:
      "처음 보는 코드의 데이터 흐름을 설명하고 실패를 재현한 뒤 제한 시간 안에 버그·추가 요구를 수정하며 테스트·설계 이유·남은 문제를 설명한다.",
    action:
      "격리된 개인 사본에서 30분 코드 읽기, 60분 라이브 수정, 30분 피드백을 수행한다. 첫 연습 후 다른 요구 카드 또는 다른 저장소로 독립 시도를 만들고 가이드 사용·AI 사용·실패·미완료를 구분한다.",
    resources: [
      { title: "React — Synchronizing with Effects", url: "https://react.dev/learn/synchronizing-with-effects", readingGuide: "Fetching data와 cleanup 설명을 읽고 이전 요청의 늦은 응답이 최신 화면을 덮어쓰는 상황을 시작 코드에서 재현한다." },
    ],
    evidencePrompt:
      "개인 사본·시도 식별자·요구 카드, 사전 읽기/수정/피드백 시간, 재현 입력, 수정 전후 테스트·화면 결과, 여섯 평가 항목, AI·가이드 사용, 남은 실패와 다음 변형을 기록한다. 두 자기검증 기록은 자동 채점이나 채용 합격을 뜻하지 않는다.",
    estimatedMinutes: 120,
    privacyNotice,
  },
  {
    id: "guided-activity-monthly-career-review",
    title: "월간 이직 준비 점검",
    outcome:
      "해당 월의 새 문제 풀이·실기·면접·경력 증거를 검토하고 자기평가와 외부 피드백을 구분해 다음 달 가장 중요한 보완 행동 두 개를 정한다.",
    action:
      "주간 학습 시간 안에서 수행한 평가 기록을 모아 새 문제 여부, 제한시간과 통과·실패·미실행을 분류한다. 지원 단계별 문제와 경력 증거를 검토하고 다음 달 시간 배분·외부 검토·지원 일정을 조정한다.",
    resources: [
      { title: "LINE Frontend Software Engineer", url: "https://careers.linecorp.com/jobs/2657", readingGuide: "자격요건과 전형안내를 읽고 코딩 테스트, 경력기술서·포트폴리오, 코드 품질·협업 중 이번 달 검증하지 못한 항목을 찾는다." },
    ],
    evidencePrompt:
      "점검 월·실제 학습시간, 코테/낯선 코드/면접의 시도 식별자와 결과·미실행 이유, 경력 카드의 근거, 자기검토/외부 피드백 구분, 지원 단계별 막힌 점, 다음 달 보완 두 개·날짜를 기록한다. 이 기록은 준비 활동의 자기점검이며 합격 판정이 아니다.",
    estimatedMinutes: 120,
    privacyNotice,
  },
  {
    id: "guided-activity-company-interview-pack",
    title: "회사별 면접·HR 준비",
    outcome:
      "목표 JD 두 건에 회사의 제품·사업과 역할 가설, 이직·지원 동기, 역질문과 HR 답변을 준비하고 리허설의 공백을 수정한다.",
    action:
      "회사 별칭 두 개로 공식 출처·검토일·역할 요구를 정리한다. 경력 증거와 지원 동기를 연결하고 개인 문서에서 조건 답변을 준비한 뒤 첫 리허설·수정·재연습 결과를 비교한다.",
    resources: [
      {
        title: "Microsoft Careers interview tips",
        url: "https://careers.microsoft.com/v2/global/en/hiring-tips/interview-tips.html",
        readingGuide:
          "Before your interview의 Do your research와 During your interview의 Be specific을 읽고 목표 회사의 공식 채용 안내와 대조한다.",
      },
    ],
    evidencePrompt:
      "회사 별칭 두 개·검토일·공식 출처, 상위 역할 요구와 경험 ID, 동기·역질문·비공개 조건 답변 준비 여부, 첫 리허설의 공백·수정·재연습 결과를 요약한다.",
    estimatedMinutes: 240,
    privacyNotice,
  },
  {
    id: "guided-activity-agent-runtime",
    title: "중단·재개 가능한 제한된 Agent 실행",
    outcome:
      "작업·승인을 저장하고 별도 프로세스에서 중단된 실행을 재개하며 도구·경로·시간 경계와 중복 효과 방지를 검증한다.",
    action:
      "격리된 로컬 lab에서 체크포인트→중단→새 프로세스 재개를 실행한다. 미승인·만료·변조·경로 이탈·timeout을 거절하고 실행 기록과 결과가 중복되지 않는지 확인한다.",
    resources: [
      {
        title: "Node.js File system",
        url: "https://nodejs.org/api/fs.html",
        readingGuide:
          "FileHandle과 파일 생성·realpath 관련 동작을 읽고 저장 시점, 경로 확인과 단일 실행 lab의 한계를 설명한다.",
      },
    ],
    evidencePrompt:
      "시작·중단·재개 명령과 PID·종료 상태, 저장 파일·중복 없는 효과, 승인·경로·시간 거절 결과, 복구와 OS sandbox·실제 모델·다중 실행 미검증 범위를 요약한다.",
    estimatedMinutes: 360,
    privacyNotice,
  },
  {
    id: "guided-activity-ai-release-lifecycle",
    title: "AI 버전 묶음·평가·출시·복구",
    outcome:
      "모델·prompt·corpus·평가 데이터의 버전 묶음을 관리하고 실패 후보 출시 차단과 운영 실패의 회귀 편입·이전 버전 복구를 실행한다.",
    action:
      "교육용 provider fixture를 명시한 로컬 lab에서 후보 평가→출시 거부/허용→실패 수집→평가 데이터 갱신→이전 버전 재평가·복구를 실행하고 데이터 정책과 작은 위험 설명서를 작성한다.",
    resources: [
      {
        title: "NIST AI Risk Management Framework",
        url: "https://www.nist.gov/itl/ai-risk-management-framework",
        readingGuide:
          "AI RMF Core의 Govern·Measure·Manage를 읽고 책임·측정·출시 또는 복구 결정을 실습의 산출물에 대응시킨다.",
      },
    ],
    evidencePrompt:
      "버전 묶음·품질 기준, 실패 후보 차단·출시 결과, 관찰 실패의 회귀 사례, 재평가·rollback 결과, 데이터 출처·보존·삭제와 위험·책임·미검증 범위를 요약한다.",
    estimatedMinutes: 300,
    privacyNotice,
  },
  {
    id: "guided-activity-product-collaboration",
    title: "제품 판단·협업 의사결정",
    outcome:
      "사용자 관찰을 바탕으로 기능 범위와 지표를 먼저 정하고 한 변경의 전후 결과·반대 의견·도입 또는 중단 판단을 설명한다.",
    action:
      "문제 관찰과 가설을 구분하고 후보 세 개에서 한 기능을 선택한다. 주 지표와 보호 지표를 고정해 전후 각 세 번 관찰하고 동료 검토 또는 명시적 개인 리허설 후 범위·도입·중단 조건을 기록한다.",
    resources: [
      {
        title: "GOV.UK Measuring success",
        url: "https://www.gov.uk/service-manual/measuring-success",
        readingGuide:
          "서비스 성공 측정과 데이터로 개선하는 안내를 읽고 지표의 단위·분모·사용자 문제와의 관계를 확인한다.",
      },
    ],
    evidencePrompt:
      "사용자 관찰/개인 리허설 구분, 선택·제외 이유, 사전 지표·전후 결과·표본 한계, 검토 의견·판단·도입 또는 중단 기준과 다음 확인일을 요약한다.",
    estimatedMinutes: 240,
    privacyNotice,
  },
  {
    id: "guided-activity-security-data-lifecycle",
    title: "공급망 점검·데이터 보존과 삭제",
    outcome:
      "의존성 위험과 파일 무결성을 확인하고 필요한 데이터만 수집하며 만료·삭제·백업 복구에서도 데이터 정책을 지키는지 검증한다.",
    action:
      "교육용 위험 발견·버전 변경·재검증과 파일 변조 거절을 실행한다. 가상 이벤트의 최소 수집·보존·삭제·복구 실험을 수행하고 실제 dependency audit 결과 및 접근·암호화·삭제 정책의 미검증 경계를 기록한다.",
    resources: [
      {
        title: "OWASP Software Supply Chain Failures",
        url: "https://owasp.org/Top10/2025/A03_2025-Software_Supply_Chain_Failures/",
        readingGuide:
          "How to prevent에서 직접·간접 구성품 목록과 변경 후 호환성 검사·artifact 무결성을 읽고 로컬 실험과 실제 점검을 구분한다.",
      },
    ],
    evidencePrompt:
      "교육용/실제 의존성 점검·조치·재검증, 파일 hash와 출처 확인 한계, 데이터 분류·목적·접근·암호화·보존·삭제 정책, 실패 주입과 복원 뒤 삭제 유지 결과를 요약한다.",
    estimatedMinutes: 240,
    privacyNotice,
  },
  {
    id: "guided-activity-distributed-failure-semantics",
    title: "선택 심화: 과부하·순서·재전달",
    outcome:
      "유입 한도·이벤트 순서·중복·형식 버전을 각각 반례로 검증하고 실제 broker와 단일 프로세스 모델의 보장 차이를 설명한다.",
    action:
      "capacity 초과 요청의 거절과 작업 종료 후 회복, 역순·미지원 형식의 상태 미변경, 재전달의 단일 효과를 실행한다. 개인 사본에서 용량을 바꾸고 실제 시스템의 재시도·재조회 정책을 작성한다.",
    resources: [
      {
        title: "RabbitMQ Acknowledgements and Publisher Confirms",
        url: "https://www.rabbitmq.com/docs/confirms",
        readingGuide:
          "재전달과 Channel Prefetch Setting을 읽고 멱등성·순서·유입 제어가 서로 다른 조건임을 실험 결과에 대응시킨다.",
      },
    ],
    evidencePrompt:
      "입력·용량·수용/거절/완료 수, 순서·중복·형식 충돌의 전후 상태, 오류 주입·복구·직접 변형, 실제 broker·outbox·다중 노드 미검증과 후속 선택을 요약한다.",
    estimatedMinutes: 180,
    privacyNotice,
  },
];
