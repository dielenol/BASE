import type {
  AtomicCompletionRule,
  CompetencyDefinition,
  GuidedActivity,
} from "./schemas";
import { reinforcementActivities } from "./reinforcement-activities";

const PRIVACY_NOTICE =
  "회사명, 동료·추천인 식별정보, 연락처, 비공개 코드, 원문 JD·오퍼·보상 수치는 저장하지 말고 비식별 요약과 본인이 관리하는 외부 문서 링크만 남기세요.";

export const guidedActivities = [
  {
    id: "guided-activity-target-jd-matrix",
    title: "목표 시장·JD 역량 매트릭스",
    outcome:
      "목표 직급과 회사군을 정의하고 실제 JD 표본에서 반복되는 역량을 빈도와 근거로 우선순위화한다.",
    action:
      "희망 역할·회사 규모·제품군·보상·근무 형태·제외 조건을 적고, 실제 JD 10~20건을 비식별 항목으로 분해해 보유 증거·공백·다음 행동을 연결한다.",
    resources: [
      {
        title: "O*NET Web Developers",
        url: "https://www.onetonline.org/link/summary/15-1254.00",
        readingGuide:
          "Tasks와 Technology Skills를 읽고 내 표본 JD의 반복 요구와 다른 점을 표시한다.",
      },
    ],
    evidencePrompt:
      "JD 표본 수, 상위 5개 요구 역량, 각 역량의 보유 증거 또는 공백, 향후 2주 우선 행동과 목표 회사 선택 기준을 비식별 요약으로 남긴다.",
    estimatedMinutes: 240,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-experience-vault",
    title: "실제 경력 증거 vault",
    outcome:
      "경력의 핵심 주장을 상황·대안·결정·검증·결과로 재구성하고 면접과 이력서에서 재사용할 수 있다.",
    action:
      "대표 경험 6개 이상을 문제, 제약, 대안, 본인 결정, 검증 방법, 측정 전후, 남은 위험으로 구조화하고 공개 가능 범위를 명시한다.",
    resources: [
      {
        title: "CareerOneStop Resume Guide",
        url: "https://www.careeronestop.org/JobSearch/Resumes/ResumeGuide/introduction.aspx",
        readingGuide:
          "성과와 경험을 직무 요구에 연결하는 부분을 읽고 각 주장에 검증 가능한 근거를 붙인다.",
      },
    ],
    evidencePrompt:
      "작성한 경험 카드 수와 가장 강한 3개 카드의 문제·결정·측정 결과·본인 기여·공개 가능 범위를 비식별 요약한다.",
    estimatedMinutes: 300,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-resume-portfolio",
    title: "이력서·포트폴리오 기준선",
    outcome:
      "master resume와 포트폴리오의 모든 핵심 주장을 목표 JD와 실제 증거에 연결하고 ATS와 사람 검토 모두에 읽히게 만든다.",
    action:
      "master resume, 경력기술서, 포트폴리오 case study, GitHub·프로필의 메시지를 맞추고 JD 2건에 각각 맞춤 버전을 만든 뒤 사실성·가독성·링크를 점검한다.",
    resources: [
      {
        title: "CareerOneStop Resume Guide",
        url: "https://www.careeronestop.org/JobSearch/Resumes/ResumeGuide/introduction.aspx",
        readingGuide:
          "resume sections와 tailoring 지침을 기준으로 첫 화면의 역할·성과·핵심 기술을 점검한다.",
      },
    ],
    evidencePrompt:
      "master와 맞춤 버전의 차이, 삭제하거나 강화한 주장, 연결한 증거, ATS·사람 검토에서 발견한 문제와 수정 결과를 요약한다.",
    estimatedMinutes: 360,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-production-frontend-case-study",
    title: "Production Frontend case study",
    outcome:
      "접근 가능한 프론트엔드 흐름을 설계·구현·테스트·배포하고 성능·오류 복구·운영 근거로 품질을 설명한다.",
    action:
      "대표 사용자 흐름 하나에 입력 검증, 로딩·빈 상태·오류 복구, 자동·수동 접근성 검사, 성능 측정, 테스트, CI와 배포 관측을 적용하고 전후 차이를 기록한다.",
    resources: [
      {
        title: "W3C WCAG 2.2",
        url: "https://www.w3.org/TR/WCAG22/",
        readingGuide:
          "해당 흐름에 적용되는 success criteria를 골라 자동 검사와 키보드·screen reader 수동 검사를 구분한다.",
      },
      {
        title: "web.dev Core Web Vitals",
        url: "https://web.dev/articles/vitals",
        readingGuide:
          "LCP, INP, CLS의 의미와 측정 조건을 확인하고 같은 조건의 전후 수치를 기록한다.",
      },
    ],
    evidencePrompt:
      "재현 가능한 URL 또는 실행 절차, 핵심 설계 결정, 테스트·접근성·성능 수치, 실패·복구 관찰, CI·배포 근거와 남은 위험을 한 case study로 요약한다.",
    estimatedMinutes: 1_200,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-ai-assisted-sdlc",
    title: "AI-assisted SDLC 검증 루프",
    outcome:
      "AI를 작업 분해·구현·테스트·리뷰에 사용하면서 사람의 책임 경계와 독립 검증을 명시하고 생산성·결함 변화를 측정한다.",
    action:
      "실제 개발 작업 하나를 선택해 입력 컨텍스트, AI가 맡은 단계, 금지 정보, 생성물 검증 명령, 사람 승인 지점을 먼저 정의하고 기존 방식과 리드타임·재작업을 비교한다.",
    resources: [
      {
        title: "NIST AI Risk Management Framework",
        url: "https://www.nist.gov/itl/ai-risk-management-framework",
        readingGuide:
          "GOVERN·MAP·MEASURE·MANAGE를 개발 workflow의 책임·검증·회귀 대응 항목으로 번역한다.",
      },
    ],
    evidencePrompt:
      "업무 범위, AI와 사람의 책임, 사용한 검증, 발견한 오류, 전후 리드타임·재작업, 보안·개인정보 경계와 다음 개선을 요약한다.",
    estimatedMinutes: 240,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-measurable-ai-feature",
    title: "측정 가능한 AI 기능",
    outcome:
      "프론트엔드 사용자 흐름에 AI 기능을 연결하고 품질·지연·비용·안전의 회귀를 작은 eval로 판정한다.",
    action:
      "structured output, streaming, grounding, human approval 중 두 가지 이상을 실제 기능에 적용하고 정상·경계·적대 입력 fixture와 fallback을 만들어 반복 실행한다.",
    resources: [
      {
        title: "OpenAI Evals guide",
        url: "https://platform.openai.com/docs/guides/evals",
        readingGuide:
          "eval 설계와 반복 평가 절차를 읽고 기능의 실패 정의와 회귀 gate를 먼저 작성한다.",
      },
      {
        title: "OWASP Top 10 for LLM Applications",
        url: "https://owasp.org/www-project-top-10-for-large-language-model-applications/",
        readingGuide:
          "기능에 해당하는 위협을 골라 prompt injection과 민감정보 노출 방어 fixture에 반영한다.",
      },
    ],
    evidencePrompt:
      "기능·사용자 가치, 선택한 패턴, eval dataset과 합격선, 품질·지연·비용 결과, 공격 입력과 fallback, 사람이 승인하는 경계를 요약한다.",
    estimatedMinutes: 720,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-timed-coding-mock",
    title: "Timed coding mock",
    outcome:
      "목표 기업 형식의 제한 시간 안에 문제를 풀고 복잡도·반례·실패 원인을 말로 설명한 뒤 오답을 재풀이한다.",
    action:
      "60~90분 혼합 세트를 최소 두 번 실시해 읽기·설계·구현·테스트 시간을 나누어 기록하고, 실패 문제는 힌트 없이 다시 풀어 동일 실수를 막는 규칙을 만든다.",
    resources: [
      {
        title: "MDN JavaScript Guide",
        url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide",
        readingGuide:
          "mock에서 실제로 사용한 자료구조와 언어 동작만 공식 문서에서 확인하고 오해를 수정한다.",
      },
    ],
    evidencePrompt:
      "각 mock의 문제 구성·제한 시간·완료 수·복잡도 설명·경계 테스트, 막힌 지점, 재풀이 결과와 다음 반복 기준을 요약한다.",
    estimatedMinutes: 240,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-frontend-practical",
    title: "Frontend practical·take-home",
    outcome:
      "제한 시간과 요구 범위 안에서 접근 가능한 UI 또는 hook을 구현하고 README·테스트·trade-off로 제출 품질을 증명한다.",
    action:
      "DOM·비동기 utility·React component·custom hook 중 목표 회사와 가까운 과제를 골라 범위와 시간 상한을 정하고, 구현·테스트·접근성·README·제출 전 검토를 끝낸다.",
    resources: [
      {
        title: "React Thinking in React",
        url: "https://react.dev/learn/thinking-in-react",
        readingGuide:
          "컴포넌트 경계와 상태 소유권 결정을 과제 요구사항에 대입하고 불필요한 상태를 제거한다.",
      },
      {
        title: "WAI-ARIA Authoring Practices",
        url: "https://www.w3.org/WAI/ARIA/apg/",
        readingGuide:
          "구현한 interaction pattern의 keyboard 동작과 semantic 요구를 수동 검증 항목으로 옮긴다.",
      },
    ],
    evidencePrompt:
      "과제 범위·시간 배분, 실행 링크 또는 절차, 핵심 설계, 테스트·접근성 근거, 버린 대안, 제출 전 발견한 문제와 수정 결과를 요약한다.",
    estimatedMinutes: 360,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-mock-interview",
    title: "루브릭 기반 mock interview",
    outcome:
      "기술·행동·프론트엔드 설계·라이브 코딩 답변을 실제 증거에 연결하고 피드백 후 같은 약점을 개선한다.",
    action:
      "서로 다른 면접관 또는 녹화 방식으로 최소 두 번 mock을 수행해 주장-근거 연결, 구조, 정확성, 질문 확인, 시간 관리 점수를 매기고 약점 문항을 다시 답한다.",
    resources: [
      {
        title: "CareerOneStop Interview Tips",
        url: "https://www.careeronestop.org/JobSearch/Interview/interview-tips.aspx",
        readingGuide:
          "준비·답변·follow-up 지침을 내 루브릭에 반영하고 일반론이 아닌 실제 경험 근거를 확인한다.",
      },
    ],
    evidencePrompt:
      "mock 형식과 횟수, 루브릭 점수, 근거가 약했던 주장, 받은 피드백, 재시도에서 달라진 점과 아직 남은 위험을 요약한다.",
    estimatedMinutes: 240,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-application-loop",
    title: "우선순위 회사 지원·피드백 루프",
    outcome:
      "production proof가 준비된 뒤 우선순위 회사 지원을 반복 운영하고 전환·피드백을 다음 증거 실험으로 되돌린다.",
    action:
      "목표 JD에 맞춘 문서와 production case study로 우선순위 회사 지원 cycle을 최소 두 번 실행한다. 채널, 다음 행동, 단계, 결과, follow-up을 외부 tracker에 기록하고 cycle마다 전환과 피드백을 회고한다.",
    resources: [
      {
        title: "CareerOneStop Job Search",
        url: "https://www.careeronestop.org/JobSearch/job-search.aspx",
        readingGuide:
          "networking과 지원 전략을 읽고 내 목표 회사군에 맞는 채널별 실험과 후속 행동을 정의한다.",
      },
    ],
    evidencePrompt:
      "두 번 이상의 지원 cycle별 외부 tracker 링크, 비식별 지원 수와 전환 구간, 얻은 피드백, 다음에 바꿀 resume·case study·면접 행동과 기한을 각각 요약한다.",
    estimatedMinutes: 180,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-offer-reference",
    title: "오퍼 비교·협상 판단",
    outcome:
      "총보상·역할·성장·문화·리스크 기준을 사전에 정하고 실제 오퍼를 일관된 기준으로 비교·협상한다.",
    action:
      "오퍼 비교표, 최저 조건, 협상 범위, 의사결정 기한과 입사 후 30/60/90일 가설을 비식별 형태로 작성하고 수락·거절의 핵심 근거를 검토한다.",
    resources: [
      {
        title: "CareerOneStop Salary Information",
        url: "https://www.careeronestop.org/Toolkit/Wages/find-salary.aspx",
        readingGuide:
          "시장 임금 자료의 지역·직급 차이를 확인하고 단일 숫자 대신 판단 범위와 비금전 조건을 함께 둔다.",
      },
    ],
    evidencePrompt:
      "사전에 정한 평가 기준과 가중치, 협상할 항목, 비식별 비교 결론, 수락·거절 근거, 주요 위험과 30/60/90일 가설을 요약한다.",
    estimatedMinutes: 180,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-backend-api",
    title: "인가 가능한 Backend API",
    outcome:
      "명시적 API 계약, 입력 검증, 인증·리소스 인가, 오류 규약, rate limit과 관측을 갖춘 backend vertical slice를 구현한다.",
    action:
      "하나의 실제 사용자 흐름에 REST·OpenAPI 계약을 작성하고 Node runtime에서 validation, owner authorization, 일관된 오류, webhook 또는 background job, 통합 테스트를 구현한다.",
    resources: [
      {
        title: "OpenAPI Specification",
        url: "https://spec.openapis.org/oas/latest.html",
        readingGuide:
          "paths, schemas, responses, security 정의를 읽고 구현 전에 성공·실패 계약을 명시한다.",
      },
      {
        title: "Node.js API documentation",
        url: "https://nodejs.org/api/",
        readingGuide:
          "사용한 runtime API의 비동기·stream·오류 동작을 확인하고 추측한 동작과 비교한다.",
      },
    ],
    evidencePrompt:
      "API 계약, 인증·인가 경계, validation·오류 사례, 통합 테스트, rate limit·job 선택, 관측 결과와 남은 위협을 요약한다.",
    estimatedMinutes: 900,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-data-reliability",
    title: "데이터 무결성·복구 훈련",
    outcome:
      "동시성·실패에서도 불변식을 지키는 관계 모델과 transaction을 설계하고 성능·migration·backup/restore를 검증한다.",
    action:
      "실제 쓰기 흐름 하나에 key·constraint·transaction·idempotency를 적용하고 lock 또는 경쟁 요청, index 전후 계획, migration rollback/forward-fix, backup·restore 시나리오를 실행한다.",
    resources: [
      {
        title: "PostgreSQL Transactions",
        url: "https://www.postgresql.org/docs/current/tutorial-transactions.html",
        readingGuide:
          "atomicity와 savepoint 동작을 읽고 사용자 흐름의 불변식과 실패 주입 위치를 명시한다.",
      },
      {
        title: "PostgreSQL Indexes",
        url: "https://www.postgresql.org/docs/current/indexes.html",
        readingGuide:
          "index 종류보다 실제 query plan과 write 비용을 기준으로 선택을 설명한다.",
      },
    ],
    evidencePrompt:
      "데이터 불변식, 경쟁·실패 시나리오, transaction/constraint 결과, query plan, migration·복구 실행 근거와 남은 데이터 위험을 요약한다.",
    estimatedMinutes: 720,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-production-operations",
    title: "재현 가능한 배포·운영",
    outcome:
      "서비스를 재현 가능하게 배포하고 로그·metric·trace와 SLI/SLO로 관측하며 rollback과 incident 대응을 실행한다.",
    action:
      "container 또는 재현 가능한 환경 설정, CI gate, secret·IAM 경계, preview/production, rollback 절차를 만들고 장애 하나를 주입해 alert·runbook·postmortem을 검증한다.",
    resources: [
      {
        title: "OpenTelemetry Documentation",
        url: "https://opentelemetry.io/docs/",
        readingGuide:
          "trace, metric, log의 역할을 사용자 요청 하나에 연결하고 원인 추적에 필요한 속성을 고른다.",
      },
      {
        title: "Google SRE Workbook",
        url: "https://sre.google/workbook/table-of-contents/",
        readingGuide:
          "SLO, alerting, incident response 장을 실제 서비스의 신뢰성 목표와 runbook으로 변환한다.",
      },
    ],
    evidencePrompt:
      "배포 재현 절차, CI·secret 경계, SLI/SLO, 관측 화면, 주입한 장애, alert·rollback·복구 시간, postmortem 후 개선을 요약한다.",
    estimatedMinutes: 900,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-system-design-failure-test",
    title: "System design·failure test",
    outcome:
      "트래픽 가정에서 용량을 추정하고 cache·queue·일관성·복원력 선택을 RFC로 설명한 뒤 부하·실패 테스트로 검증한다.",
    action:
      "실제 서비스 시나리오의 QPS·저장량·지연 목표를 추정하고 data flow, 병목, consistency, retry/timeout/idempotency, graceful degradation을 설계해 load/failure test를 실행한다.",
    resources: [
      {
        title: "AWS Well-Architected Framework",
        url: "https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html",
        readingGuide:
          "Reliability와 Performance Efficiency 질문을 RFC의 가정·실패 모드·검증 항목으로 사용한다.",
      },
    ],
    evidencePrompt:
      "용량 가정, architecture diagram/RFC, 대안과 trade-off, 핵심 실패 모드, 부하·실패 테스트 결과, 가설과 달랐던 점 및 개선을 요약한다.",
    estimatedMinutes: 900,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-applied-ai",
    title: "운영 가능한 Applied AI",
    outcome:
      "모델·retrieval·tool·human 경계를 설계하고 품질·비용·지연·안전 eval과 관측을 갖춘 AI vertical slice를 운영한다.",
    action:
      "실제 사용자 문제에 모델/provider, structured output, retrieval 또는 tool call, fallback을 연결하고 고정 eval dataset·회귀 gate·비용/지연 측정·red team 시나리오를 실행한다.",
    resources: [
      {
        title: "OpenAI Evals guide",
        url: "https://platform.openai.com/docs/guides/evals",
        readingGuide:
          "사용자 과업을 대표하는 dataset과 grader를 설계하고 변경 전후를 같은 조건에서 비교한다.",
      },
      {
        title: "OWASP Top 10 for LLM Applications",
        url: "https://owasp.org/www-project-top-10-for-large-language-model-applications/",
        readingGuide:
          "prompt injection, data leakage, excessive agency를 위협 모델과 red-team fixture에 반영한다.",
      },
    ],
    evidencePrompt:
      "사용자 문제, architecture, model/retrieval/tool/human 경계, eval dataset·합격선, 품질·비용·지연, red-team·fallback 결과와 남은 위험을 요약한다.",
    estimatedMinutes: 1_200,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-ax-workflow",
    title: "AX 개발 workflow 재설계",
    outcome:
      "개발 workflow 하나를 사람·agent 책임, 최소 권한, 승인·감사 기록과 품질 지표를 갖춘 AX 시스템으로 개선한다.",
    action:
      "discovery, 설계, 구현, 테스트, 리뷰, 문서 중 반복 비용이 큰 흐름을 골라 context·memory·tool 권한·승인·fallback을 설계하고 전후 리드타임·결함·검토 비용을 비교한다.",
    resources: [
      {
        title: "NIST AI Risk Management Framework",
        url: "https://www.nist.gov/itl/ai-risk-management-framework",
        readingGuide:
          "역할·권한·측정·사고 대응을 workflow control과 audit trail 항목으로 구체화한다.",
      },
    ],
    evidencePrompt:
      "기존 병목, 새 workflow와 책임 경계, context/tool 최소 권한, 승인·audit·fallback, 전후 리드타임·결함·사람 검토 비용 및 회귀 대응을 요약한다.",
    estimatedMinutes: 600,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-end-to-end-capstone",
    title: "End-to-end Fullstack + AX capstone",
    outcome:
      "frontend, API, database, infra, observability, AI를 한 production 흐름으로 연결하고 운영 증거와 기술 판단을 공개 가능한 case study로 설명한다.",
    action:
      "실제 사용자 문제를 정해 architecture RFC, ADR, threat model, eval, CI/CD, runbook을 작성하고 서비스를 배포한 뒤 실제 사용자·동료 피드백과 장애 훈련을 포함해 두 번 이상 개선한다.",
    resources: [
      {
        title: "OWASP Application Security Verification Standard",
        url: "https://owasp.org/www-project-application-security-verification-standard/",
        readingGuide:
          "capstone에 맞는 인증·세션·입력·데이터 보호 검증 항목을 골라 threat model과 release gate로 사용한다.",
      },
      {
        title: "OpenTelemetry Documentation",
        url: "https://opentelemetry.io/docs/",
        readingGuide:
          "핵심 사용자 흐름을 end-to-end trace로 연결하고 성능·오류·AI 호출을 함께 관측한다.",
      },
    ],
    evidencePrompt:
      "사용자 문제와 피드백, 공개 URL 또는 재현 절차, architecture·ADR, 보안·eval·운영 gate, incident/postmortem, 두 번의 개선과 다음 분기 투자 결정을 요약한다.",
    estimatedMinutes: 2_400,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-browser-platform",
    title: "Browser platform 진단",
    outcome:
      "DOM event, fetch·abort, storage, history와 rendering pipeline을 연결해 브라우저 상태·네트워크·렌더링 문제를 증거로 진단한다.",
    action:
      "작은 화면 흐름에서 capture/bubble, AbortController, storage 수명, history 이동, style/layout/paint를 각각 관찰하고 DevTools 기록과 재현 테스트로 경계 조건을 설명한다.",
    resources: [
      {
        title: "MDN Event bubbling",
        url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Event_bubbling",
        readingGuide:
          "event target과 currentTarget, capture·bubble 순서를 실제 interaction 로그와 비교한다.",
      },
      {
        title: "MDN AbortController",
        url: "https://developer.mozilla.org/en-US/docs/Web/API/AbortController",
        readingGuide:
          "요청 취소가 성공·실패·화면 상태에 미치는 영향을 재현 테스트에 반영한다.",
      },
      {
        title: "MDN Critical rendering path",
        url: "https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Critical_rendering_path",
        readingGuide:
          "DOM·CSSOM·layout·paint 단계를 performance trace의 관찰 지점과 연결한다.",
      },
    ],
    evidencePrompt:
      "event·fetch 취소·storage/history·rendering 각각의 최소 재현, DevTools 관찰, 실패 원인과 수정, 자동화한 회귀 테스트 및 남은 브라우저 차이를 요약한다.",
    estimatedMinutes: 300,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-css-design-system",
    title: "CSS architecture·design system",
    outcome:
      "cascade·layer·layout·container query와 token·component API를 사용해 예측 가능하고 접근 가능한 UI 체계를 설계한다.",
    action:
      "대표 화면을 cascade layer, layout constraint, container query, semantic token과 상태별 component API로 재구성하고 viewport·content·theme 변화에서 깨짐과 접근성을 검증한다.",
    resources: [
      {
        title: "MDN Cascade layers",
        url: "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics/Cascade_layers",
        readingGuide:
          "layer 순서와 specificity 관계를 정리하고 override 규칙을 component 사례로 검증한다.",
      },
      {
        title: "MDN CSS container queries",
        url: "https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries",
        readingGuide:
          "viewport가 아닌 component container를 기준으로 변해야 하는 제약을 식별한다.",
      },
    ],
    evidencePrompt:
      "token·layer·component API 결정, 최소 두 layout/container 변화, keyboard·contrast 검증, 제거한 예외 CSS, visual regression 결과와 남은 제약을 요약한다.",
    estimatedMinutes: 420,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-server-state-cache",
    title: "Server state·cache 일관성",
    outcome:
      "client state와 server state를 구분하고 optimistic update, pagination과 invalidation을 실패·경쟁 상황에서도 일관되게 설계한다.",
    action:
      "목록·상세·수정 흐름에 cache key, stale 조건, pagination, optimistic rollback과 mutation invalidation을 명시하고 중복 요청·경쟁 수정·네트워크 실패 테스트를 실행한다.",
    resources: [
      {
        title: "HTTP Caching specification",
        url: "https://httpwg.org/specs/rfc9111.html",
        readingGuide:
          "freshness와 validation 의미를 읽고 HTTP cache와 application cache 책임을 구분한다.",
      },
      {
        title: "TanStack Query Important Defaults",
        url: "https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults",
        readingGuide:
          "stale, retry, garbage collection 기본값을 실제 사용자 흐름의 기대와 비교한다.",
      },
    ],
    evidencePrompt:
      "상태 소유권과 cache key, optimistic/rollback 흐름, pagination·invalidation 규칙, 경쟁·오프라인 테스트 결과와 일관성 trade-off를 요약한다.",
    estimatedMinutes: 360,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-frontend-build-performance-seo",
    title: "Frontend build·성능·SEO release",
    outcome:
      "build/runtime과 bundle 경계를 설명하고 Core Web Vitals, metadata·crawlability, cross-browser 결과를 release gate로 운영한다.",
    action:
      "대표 route의 bundle과 runtime 실행 위치를 분석하고 LCP·INP·CLS 예산, metadata·structured content·crawl 확인, 지원 브라우저 smoke test를 CI 또는 release checklist에 연결한다.",
    resources: [
      {
        title: "Next.js Production Checklist",
        url: "https://nextjs.org/docs/app/guides/production-checklist",
        readingGuide:
          "performance, security, accessibility와 production 점검을 현재 route의 검증 명령에 연결한다.",
      },
      {
        title: "Google Search SEO Starter Guide",
        url: "https://developers.google.com/search/docs/fundamentals/seo-starter-guide",
        readingGuide:
          "검색 엔진이 콘텐츠를 발견·이해하는 조건을 metadata와 실제 렌더 결과로 검증한다.",
      },
      {
        title: "web.dev Core Web Vitals",
        url: "https://web.dev/articles/vitals",
        readingGuide:
          "field와 lab 측정 차이를 확인하고 같은 조건의 release 예산을 정한다.",
      },
    ],
    evidencePrompt:
      "build/runtime·bundle 분석, Web Vitals 전후 값, SEO·crawl 점검, 지원 브라우저 결과, CI/release gate와 예외 승인 기준을 요약한다.",
    estimatedMinutes: 360,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-frontend-core-integrated-flow",
    title: "C1 Frontend core 통합 흐름",
    outcome:
      "브라우저·CSS·TypeScript·React·Next.js·server state 지식을 하나의 접근 가능한 사용자 흐름으로 통합하고 실패를 검증한다.",
    action:
      "검색 또는 편집 같은 흐름 하나를 선택해 semantic UI, responsive design, typed boundary, server data, optimistic/error state, keyboard path와 unit·integration test를 연결한다.",
    resources: [
      {
        title: "React Thinking in React",
        url: "https://react.dev/learn/thinking-in-react",
        readingGuide:
          "component 경계와 state 소유권을 통합 흐름의 데이터·interaction 책임에 대입한다.",
      },
      {
        title: "WAI-ARIA Authoring Practices",
        url: "https://www.w3.org/WAI/ARIA/apg/",
        readingGuide:
          "사용한 interaction pattern의 semantic과 keyboard 동작을 수동 검증 기준으로 옮긴다.",
      },
    ],
    evidencePrompt:
      "재현 가능한 흐름, component·state·server 경계, responsive/keyboard 동작, 정상·빈 상태·오류·경쟁 테스트, 발견한 결함과 남은 위험을 요약한다.",
    estimatedMinutes: 720,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-os-runtime-network",
    title: "OS·runtime·network 관찰",
    outcome:
      "process·thread, memory, event loop, socket·DNS·TLS·HTTP 경계를 관찰해 web application의 자원·동시성 문제를 설명한다.",
    action:
      "작은 Node 프로그램과 HTTP 요청을 실행해 process, CPU·memory, blocking/non-blocking I/O, DNS·connection·TLS·response timing을 운영체제와 runtime 도구로 관찰한다.",
    resources: [
      {
        title: "Node.js Event Loop guide",
        url: "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick",
        readingGuide:
          "event loop phase와 blocking 작업이 요청 지연에 미치는 영향을 관찰 로그와 비교한다.",
      },
      {
        title: "Linux proc filesystem",
        url: "https://docs.kernel.org/filesystems/proc.html",
        readingGuide:
          "process와 memory·file descriptor 정보를 실제 실행 중인 프로그램에서 확인한다.",
      },
      {
        title: "HTTP Semantics specification",
        url: "https://httpwg.org/specs/rfc9110.html",
        readingGuide:
          "method, status, representation 의미를 transport 연결과 분리해 설명한다.",
      },
    ],
    evidencePrompt:
      "실행한 program/request, process·memory·event loop·network timing 관찰, 의도적 blocking/실패 결과, 병목 판단과 수정 후 차이를 요약한다.",
    estimatedMinutes: 360,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-backend-protocol-auth",
    title: "Backend protocol·auth 위협 모델",
    outcome:
      "REST·OpenAPI 오류 계약과 session/JWT/OAuth/OIDC, RBAC·ABAC 선택을 위협 모델과 사용자 흐름에 맞게 설계한다.",
    action:
      "로그인과 보호된 resource 흐름의 protocol sequence, token/session 저장·만료, 권한 판정, 오류·revocation을 diagram과 API contract로 작성하고 권한 상승 공격을 테스트한다.",
    resources: [
      {
        title: "OpenID Connect Core",
        url: "https://openid.net/specs/openid-connect-core-1_0.html",
        readingGuide:
          "ID Token, UserInfo와 OAuth authorization 역할을 구분해 실제 로그인 sequence에 표시한다.",
      },
      {
        title: "OAuth 2.0 Security Best Current Practice",
        url: "https://www.rfc-editor.org/rfc/rfc9700.html",
        readingGuide:
          "redirect, token leakage와 sender constraints 위험을 위협 모델과 테스트에 반영한다.",
      },
    ],
    evidencePrompt:
      "protocol·token/session 선택, sequence와 API 오류 계약, RBAC/ABAC 판정, 위협 모델, 공격·만료·revocation 테스트 결과와 남은 위험을 요약한다.",
    estimatedMinutes: 480,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-cache-queue-data-operations",
    title: "Cache·queue·data operations",
    outcome:
      "접근 패턴·일관성·질의 제약으로 relational과 key-value/document 저장을 비교하고 cache, queue, backup·restore를 복구 목표에 맞게 운영한다.",
    action:
      "실제 읽기·쓰기 제약에서 관계·join·transaction과 key 조회·유연한 문서 구조의 비용을 비교해 저장 방식을 선택하고, cache invalidation, queue retry/dead-letter/idempotency와 backup·restore drill을 실행한다.",
    resources: [
      {
        title: "Redis Cache-Aside pattern",
        url: "https://redis.io/learn/howtos/solutions/microservices/caching",
        readingGuide:
          "cache miss·write·invalidation 시점과 stale data 허용 범위를 실제 흐름에 대입한다.",
      },
      {
        title: "RabbitMQ Reliability Guide",
        url: "https://www.rabbitmq.com/docs/reliability",
        readingGuide:
          "acknowledgement, redelivery와 connection failure를 retry·idempotency 설계에 연결한다.",
      },
      {
        title: "PostgreSQL Backup and Restore",
        url: "https://www.postgresql.org/docs/current/backup.html",
        readingGuide:
          "backup 방식과 복구 범위를 읽고 실제 restore 성공 여부와 시간을 검증한다.",
      },
    ],
    evidencePrompt:
      "접근·일관성·질의 제약과 relational 대 key-value/document 선택 근거, cache 규칙, queue 재처리 결과, backup/restore 시간, RPO/RTO와 실패 후 데이터 차이를 요약한다.",
    estimatedMinutes: 600,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-cloud-iac",
    title: "Cloud IAM·network·IaC",
    outcome:
      "cloud IAM·network·secret·compute 자원을 최소 권한과 재현 가능한 IaC로 구성하고 변경·복구를 검증한다.",
    action:
      "작은 서비스 환경을 IaC로 정의해 identity/role, public·private network 경계, secret 주입, state·plan·apply와 rollback/forward-fix를 실행하고 수동 drift를 탐지한다.",
    resources: [
      {
        title: "OpenTofu Documentation",
        url: "https://opentofu.org/docs/",
        readingGuide:
          "state, plan, apply와 module 경계를 현재 환경의 변경·복구 절차에 연결한다.",
      },
      {
        title: "AWS IAM Best Practices",
        url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html",
        readingGuide:
          "temporary credentials와 least privilege를 service identity·CI 권한에 적용한다.",
      },
    ],
    evidencePrompt:
      "IaC plan/apply 결과, IAM·network·secret 경계, drift 또는 실패 주입, rollback/forward-fix, 비용·권한·복구 위험을 비식별 요약한다.",
    estimatedMinutes: 720,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-web-language-tool",
    title: "F0 웹·언어 통합 도구",
    outcome:
      "CLI·Git·package/build/runtime, HTTP와 TypeScript·test 지식을 연결한 작은 웹 진단 도구를 스스로 만들고 디버깅한다.",
    action:
      "URL을 받아 요청·응답 timing과 핵심 header를 안전하게 보여주는 작은 typed tool을 만들고 package script, Git history, runtime validation, unit test와 오류 재현 절차를 갖춘다.",
    resources: [
      {
        title: "Git Reference",
        url: "https://git-scm.com/docs",
        readingGuide:
          "작업 단위를 추적 가능한 commit으로 나누고 diff·history에서 의사결정을 재현한다.",
      },
      {
        title: "npm Scripts",
        url: "https://docs.npmjs.com/cli/using-npm/scripts",
        readingGuide:
          "build, test, typecheck와 실행 명령의 입력·출력·실패 코드를 명시한다.",
      },
      {
        title: "Node.js Debugging Guide",
        url: "https://nodejs.org/en/learn/getting-started/debugging",
        readingGuide:
          "runtime 오류와 request 흐름을 debugger·log로 재현하고 원인을 좁힌다.",
      },
    ],
    evidencePrompt:
      "repository 또는 재현 절차, CLI/package/build/runtime 구조, typed input, 정상·실패 test, Git history, 디버깅 관찰과 남은 제한을 요약한다.",
    estimatedMinutes: 600,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-quarterly-route-review",
    title: "분기별 route 갱신",
    outcome:
      "최근 시장·표준·runtime 변화와 실제 운영 증거를 비교해 다음 분기의 필수·선택 역량 투자 결정을 갱신한다.",
    action:
      "JD 표본, 웹 표준·Baseline, runtime release와 지난 분기 evidence를 다시 확인해 유지·강화·보류할 역량, capstone 다음 실험과 폐기할 도구 종속성을 기록한다.",
    resources: [
      {
        title: "MDN Baseline",
        url: "https://developer.mozilla.org/en-US/docs/Glossary/Baseline/Compatibility",
        readingGuide:
          "새 웹 기능의 지원 상태를 확인하고 사용·polyfill·보류 결정을 실제 대상 브라우저와 연결한다.",
      },
      {
        title: "Node.js Releases",
        url: "https://nodejs.org/en/about/previous-releases",
        readingGuide:
          "LTS와 EOL 상태를 확인해 runtime upgrade·지원 계획과 검증 범위를 갱신한다.",
      },
      {
        title: "O*NET Web Developers",
        url: "https://www.onetonline.org/link/summary/15-1254.00",
        readingGuide:
          "내 JD 표본과 공통 task·skill을 비교하되 실제 목표 시장 표본을 우선 근거로 사용한다.",
      },
    ],
    evidencePrompt:
      "검토일과 표본, 지난 분기 evidence·운영 결과, 유지·강화·보류할 competency, 바뀐 기준과 다음 90일 실험·검토일을 요약한다.",
    estimatedMinutes: 180,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-market-pilot",
    title: "저위험 시장 pilot",
    outcome:
      "C0 목표·문서 기준선 직후 네트워킹·리크루터 대화·탐색 지원으로 실제 시장 반응을 수집하고 준비 우선순위를 보정한다.",
    action:
      "우선순위가 낮거나 탐색 목적의 대화·지원 3건 이상을 실행해 역할 기대, 서류 반응, 기술 질문과 거절 신호를 외부 tracker에 기록하고 학습 backlog를 갱신한다.",
    resources: [
      {
        title: "CareerOneStop Job Search",
        url: "https://www.careeronestop.org/JobSearch/job-search.aspx",
        readingGuide:
          "networking과 job search 전략을 읽고 pilot의 대상·질문·중단 조건을 미리 정한다.",
      },
    ],
    evidencePrompt:
      "비식별 pilot 유형·건수, 받은 역할·서류·기술 신호, 기존 JD matrix와 달랐던 점, 바꾼 우선순위와 다음 검증 기한을 요약한다.",
    estimatedMinutes: 180,
    privacyNotice: PRIVACY_NOTICE,
  },
  {
    id: "guided-activity-reference-readiness",
    title: "Reference readiness",
    outcome:
      "추천인에게 확인받을 역할·성과·협업 맥락과 연락 순서를 사전에 준비하되 식별정보는 앱 밖에서 안전하게 관리한다.",
    action:
      "필요한 reference 수와 관계 유형, 동의 요청 시점, 전달할 역할·성과 요약, 사실 확인 범위와 대체 계획을 작성하고 추천인 식별정보·연락처는 외부 안전한 장소에 둔다.",
    resources: [
      {
        title: "CareerOneStop References",
        url: "https://www.careeronestop.org/JobSearch/Resumes/References.aspx",
        readingGuide:
          "reference 선정·동의·정보 제공 원칙을 읽고 채용 단계별 연락 계획으로 옮긴다.",
      },
    ],
    evidencePrompt:
      "식별정보 없이 reference 역할 유형·준비 수, 동의·연락 시점, 공유할 경력 주장, 사실 확인 범위, 거절·지연 대체 계획을 요약한다.",
    estimatedMinutes: 120,
    privacyNotice: PRIVACY_NOTICE,
  },
  ...reinforcementActivities,
] as const satisfies readonly GuidedActivity[];

const lessonSeeds = [
  [
    "lesson-web-request-response",
    "웹 요청·응답 추적",
    "DNS부터 HTTP 응답과 브라우저 렌더링까지 한 요청의 경계를 추적하고 실패 위치를 설명한다.",
    120,
  ],
  [
    "lesson-semantic-html",
    "시맨틱 HTML",
    "문서 구조와 native element를 사용해 keyboard와 보조기술에 의미가 전달되는 화면을 구현한다.",
    120,
  ],
  [
    "lesson-responsive-layout",
    "반응형 레이아웃",
    "콘텐츠 제약을 기준으로 작은 화면부터 안정적으로 변하는 레이아웃을 구현하고 진단한다.",
    120,
  ],
  [
    "lesson-accessibility-complexity",
    "접근성·복잡도 판단",
    "접근성 문제와 계산 비용을 관찰 가능한 기준으로 진단하고 가장 작은 개선을 검증한다.",
    120,
  ],
  [
    "lesson-execution-context-scope",
    "실행 문맥·스코프",
    "JavaScript 식별자 해석과 호출 흐름을 실행 문맥과 lexical scope로 예측하고 디버깅한다.",
    120,
  ],
  [
    "lesson-closure-prototype-modules",
    "클로저·프로토타입·모듈",
    "클로저의 수명, prototype lookup, module 경계를 실제 코드의 상태와 의존성 설계에 적용한다.",
    120,
  ],
  [
    "lesson-event-loop-promises",
    "이벤트 루프·Promise",
    "task와 microtask 순서를 예측하고 취소·경쟁·실패를 다루는 비동기 흐름을 구현한다.",
    120,
  ],
  [
    "lesson-errors-unit-testing",
    "오류·단위 테스트",
    "실패 계약을 명시하고 순수 로직의 정상·경계·실패 사례를 단위 테스트로 고정한다.",
    120,
  ],
  [
    "lesson-type-narrowing-unions",
    "타입 좁히기·구별된 유니온",
    "불가능한 상태를 줄이는 union을 설계하고 control flow narrowing으로 안전하게 처리한다.",
    120,
  ],
  [
    "lesson-generics-runtime-validation",
    "제네릭·런타임 검증",
    "정적 타입의 경계를 이해하고 외부 입력을 runtime schema로 검증해 도메인 타입으로 전환한다.",
    120,
  ],
  [
    "lesson-react-rendering-state",
    "React 렌더링·상태",
    "상태 소유권과 렌더링 원인을 설명하고 불필요한 state·effect 없이 상호작용을 구현한다.",
    150,
  ],
  [
    "lesson-composition-forms-accessibility",
    "합성·폼·접근성",
    "명시적인 component API와 접근 가능한 form 상태·validation·focus 흐름을 설계한다.",
    150,
  ],
  [
    "lesson-rsc-client-boundaries",
    "RSC·Client 경계",
    "서버와 클라이언트 책임을 데이터·직렬화·상호작용 기준으로 나누고 client bundle을 제한한다.",
    150,
  ],
  [
    "lesson-app-router-data-flow",
    "App Router 데이터 흐름",
    "route, server data read, mutation, loading과 error UI를 App Router 경계에 맞게 구성한다.",
    150,
  ],
  [
    "lesson-server-boundaries-validation",
    "서버 경계·입력 검증",
    "모든 서버 mutation에서 신뢰 경계를 식별하고 입력을 검증한 뒤 안전한 오류로 반환한다.",
    150,
  ],
  [
    "lesson-authentication-authorization",
    "인증·리소스 인가",
    "사용자 식별과 resource-level authorization을 구분하고 각 접근 경로에서 소유권을 검증한다.",
    150,
  ],
  [
    "lesson-relational-modeling",
    "관계 모델링",
    "업무 불변식을 table, key, foreign key, constraint로 표현하고 중복과 삭제 의미를 설명한다.",
    150,
  ],
  [
    "lesson-joins-migrations",
    "JOIN·migration",
    "조회 의도에 맞는 JOIN을 작성하고 additive migration과 데이터 호환성을 검토한다.",
    150,
  ],
  [
    "lesson-transactions-concurrency",
    "Transaction·동시성",
    "여러 쓰기의 원자성과 경쟁 조건을 transaction·constraint·lock 관점에서 설계하고 테스트한다.",
    150,
  ],
  [
    "lesson-indexes-idempotency",
    "Index·멱등성",
    "query plan과 쓰기 비용으로 index를 판단하고 중복 요청에도 결과가 한 번만 반영되게 만든다.",
    150,
  ],
  [
    "lesson-test-pyramid",
    "테스트 피라미드",
    "실패 비용과 경계에 따라 unit·integration·E2E 검증을 배치하고 핵심 흐름의 회귀를 막는다.",
    150,
  ],
  [
    "lesson-resilient-error-states",
    "복구 가능한 오류 상태",
    "사용자가 원인을 이해하고 재시도·수정·이탈할 수 있는 예측 가능한 오류 상태를 설계한다.",
    150,
  ],
  [
    "lesson-web-security-secrets",
    "웹 보안·비밀 관리",
    "대표 웹 위협과 secret 노출 경로를 위협 모델로 식별하고 최소 권한·안전한 저장을 적용한다.",
    150,
  ],
  [
    "lesson-cicd-observability",
    "CI/CD·관측",
    "변경을 검증·배포·rollback하는 gate와 log·metric·trace 기반 운영 신호를 연결한다.",
    150,
  ],
  [
    "lesson-llm-context-prompts",
    "LLM 컨텍스트·프롬프트",
    "모델 입력의 목적·제약·근거·출력 계약을 구성하고 실패가 예상되는 경계를 설명한다.",
    150,
  ],
  [
    "lesson-structured-output-evals",
    "구조화 출력·eval",
    "모델 출력을 schema로 검증하고 고정 fixture와 grader로 변경 전후 품질을 비교한다.",
    150,
  ],
  [
    "lesson-streaming-hints",
    "Streaming UX",
    "부분 생성의 상태·취소·오류·접근성 경계를 다루며 사용자 가치가 있는 streaming 흐름을 구현한다.",
    150,
  ],
  [
    "lesson-rubric-feedback-observability",
    "루브릭 피드백·AI 관측",
    "평가 기준이 드러난 피드백과 AI 호출의 품질·비용·지연·실패 관측을 연결한다.",
    150,
  ],
  [
    "lesson-rag-grounding",
    "RAG·grounding",
    "retrieval 결과를 근거와 함께 사용하고 관련성·충실도 실패를 eval로 구분한다.",
    150,
  ],
  [
    "lesson-tools-human-security",
    "Tool·human approval·보안",
    "도구 권한과 상태 변경을 최소화하고 위험한 행동에 사람 승인·감사·fallback을 둔다.",
    150,
  ],
  [
    "lesson-performance-accessibility",
    "성능·접근성 release gate",
    "같은 조건의 성능 측정과 자동·수동 접근성 검사를 release 판정 근거로 사용한다.",
    150,
  ],
  [
    "lesson-release-storytelling",
    "릴리스·기술 스토리텔링",
    "배포 결과, 설계 대안, 검증, 남은 위험을 의사결정자가 이해할 수 있는 case study로 전달한다.",
    150,
  ],
] as const satisfies readonly (readonly [string, string, string, number])[];

/**
 * lesson 완료가 직접 증명하는 깊이. 연결 assignment가 있는 16개 lesson은
 * 구현·검증까지 포함해 D3, 확인 문제만 있는 lesson은 D2로 제한한다.
 */
const lessonDemonstratedDepthById = {
  "lesson-web-request-response": 2,
  "lesson-semantic-html": 3,
  "lesson-responsive-layout": 2,
  "lesson-accessibility-complexity": 3,
  "lesson-execution-context-scope": 2,
  "lesson-closure-prototype-modules": 3,
  "lesson-event-loop-promises": 2,
  "lesson-errors-unit-testing": 3,
  "lesson-type-narrowing-unions": 2,
  "lesson-generics-runtime-validation": 3,
  "lesson-react-rendering-state": 2,
  "lesson-composition-forms-accessibility": 3,
  "lesson-rsc-client-boundaries": 2,
  "lesson-app-router-data-flow": 3,
  "lesson-server-boundaries-validation": 2,
  "lesson-authentication-authorization": 3,
  "lesson-relational-modeling": 2,
  "lesson-joins-migrations": 3,
  "lesson-transactions-concurrency": 2,
  "lesson-indexes-idempotency": 3,
  "lesson-test-pyramid": 2,
  "lesson-resilient-error-states": 3,
  "lesson-web-security-secrets": 2,
  "lesson-cicd-observability": 3,
  "lesson-llm-context-prompts": 2,
  "lesson-structured-output-evals": 3,
  "lesson-streaming-hints": 2,
  "lesson-rubric-feedback-observability": 3,
  "lesson-rag-grounding": 2,
  "lesson-tools-human-security": 3,
  "lesson-performance-accessibility": 2,
  "lesson-release-storytelling": 3,
} as const satisfies Record<(typeof lessonSeeds)[number][0], 2 | 3>;

const codingSeeds = [
  [
    "coding-unit-complexity",
    "복잡도·문제 분해",
    "입력 크기와 연산 비용을 추정하고 문제를 검증 가능한 작은 단계로 분해해 풀이한다.",
  ],
  [
    "coding-unit-arrays-strings",
    "배열·문자열·시뮬레이션",
    "배열·문자열 상태를 정확히 모델링하고 경계 조건을 포함한 시뮬레이션을 구현한다.",
  ],
  [
    "coding-unit-hash-prefix",
    "Hash·누적합",
    "조회와 구간 계산 요구를 Hash·Set·누적합으로 바꾸고 복잡도를 설명한다.",
  ],
  [
    "coding-unit-stack-queue",
    "Stack·Queue",
    "처리 순서와 invariant를 stack·queue·deque로 표현하고 경계 사례를 검증한다.",
  ],
  [
    "coding-unit-sorting-search",
    "정렬·이분 탐색",
    "정렬 기준과 단조성을 찾아 이분 탐색 범위와 종료 조건을 올바르게 구현한다.",
  ],
  [
    "coding-unit-two-pointers",
    "Two pointers·window",
    "연속 구간 또는 두 경계의 invariant를 유지하며 선형 시간 풀이를 구현한다.",
  ],
  [
    "coding-unit-backtracking",
    "재귀·Backtracking",
    "상태 공간과 종료·가지치기 조건을 정의하고 중복 없이 후보를 탐색한다.",
  ],
  [
    "coding-unit-graph-search",
    "Graph·BFS·DFS",
    "그래프 표현과 방문 invariant를 선택하고 BFS·DFS의 도달·최단 단계 문제를 풀이한다.",
  ],
  [
    "coding-unit-heap-greedy",
    "Heap·Greedy",
    "우선순위와 국소 선택의 정당화 조건을 구분하고 heap 또는 greedy 전략을 검증한다.",
  ],
  [
    "coding-unit-dynamic-programming",
    "Dynamic programming",
    "중복 부분 문제와 상태 전이를 정의하고 초기값·순서·복잡도를 검증한다.",
  ],
] as const satisfies readonly (readonly [string, string, string])[];

const careerSeeds = [
  [
    "career-unit-evidence-bank",
    "경력 증거 은행",
    "핵심 경력 주장을 실제 상황·대안·결정·검증·결과 카드에 연결해 재사용한다.",
  ],
  [
    "career-unit-interview-protocol",
    "면접 답변 프로토콜",
    "질문 의도를 확인하고 결론·근거·trade-off·회고 순서로 실제 증거에 기반한 답변을 구성한다.",
  ],
  [
    "career-unit-frontend-system-design",
    "프론트엔드 시스템 디자인",
    "요구·제약·데이터 흐름·상태·성능·접근성·운영 trade-off를 구조적으로 설계하고 설명한다.",
  ],
  [
    "career-unit-live-coding-protocol",
    "라이브 코딩 프로토콜",
    "요구 확인부터 예제·복잡도·구현·테스트·회고까지 사고 과정을 시간 안에 전달한다.",
  ],
  [
    "career-unit-question-index",
    "면접 질문 인출",
    "웹부터 AX까지 핵심 질문을 힌트 없이 인출하고 약한 답을 원본 학습·증거로 되돌린다.",
  ],
] as const satisfies readonly (readonly [string, string, string])[];

function existingExperienceRule(rule: AtomicCompletionRule) {
  return {
    kind: "any-of" as const,
    rules: [rule, { kind: "competency-evidence" as const }],
  };
}

const lessonCompetencies: CompetencyDefinition[] = lessonSeeds.map(
  ([lessonId, title, outcome, minutes]) => ({
    id: `competency-${lessonId.slice("lesson-".length)}`,
    criteriaVersion: 1,
    status: "active",
    title,
    observableOutcome: outcome,
    sourceRefs: [{ kind: "lesson", id: lessonId }],
    estimatedMinutes: minutes,
    defaultCompletionRule: existingExperienceRule({
      kind: "lesson-completed",
      lessonId,
      demonstratedDepth: lessonDemonstratedDepthById[lessonId],
    }),
  }),
);

const codingCompetencies: CompetencyDefinition[] = codingSeeds.map(
  ([unitId, title, outcome]) => ({
    id: `competency-${unitId.slice("coding-unit-".length)}`,
    criteriaVersion: 1,
    status: "active",
    title,
    observableOutcome: outcome,
    sourceRefs: [{ kind: "coding-unit", id: unitId }],
    estimatedMinutes: 180,
    defaultCompletionRule: {
      kind: "all-problems-solved",
      unitId,
    },
  }),
);

const evidencePromptIds = [
  "career-prompt-hardest-problem",
  "career-prompt-tradeoff-decision",
  "career-prompt-performance-fix",
  "career-prompt-accessibility",
  "career-prompt-bug-prevention",
  "career-prompt-collaboration-feedback",
  "career-prompt-learning-method",
  "career-prompt-ai-boundary",
];

const careerCompetencies: CompetencyDefinition[] = careerSeeds.map(
  ([unitId, title, outcome], index) => ({
    id: `competency-${unitId.slice("career-unit-".length)}`,
    criteriaVersion: 1,
    status: "active",
    title,
    observableOutcome: outcome,
    sourceRefs: [{ kind: "career-unit", id: unitId }],
    estimatedMinutes: 120,
    defaultCompletionRule:
      index === 0
        ? {
            kind: "any-of",
            rules: [
              {
                kind: "career-stories",
                unitId,
                promptIds: evidencePromptIds,
                minimumStories: 4,
              },
              { kind: "competency-evidence" },
            ],
          }
        : { kind: "competency-evidence" },
  }),
);

const evidenceRuleOptionsByActivityId = new Map<
  string,
  {
    minimumAttempts?: number;
    validForDays?: number;
    requireAssessmentPass?: boolean;
  }
>([
  [
    "guided-activity-timed-coding-mock",
    { minimumAttempts: 2, requireAssessmentPass: true },
  ],
  [
    "guided-activity-mock-interview",
    { minimumAttempts: 2, requireAssessmentPass: true },
  ],
  ["guided-activity-frontend-practical", { requireAssessmentPass: true }],
  ["guided-activity-application-loop", { minimumAttempts: 2 }],
  ["guided-activity-quarterly-route-review", { validForDays: 120 }],
  ["guided-activity-frontend-codebase-interview", { minimumAttempts: 2 }],
  ["guided-activity-monthly-career-review", { validForDays: 45 }],
]);

const criteriaVersionByActivityId = new Map<string, number>([
  ["guided-activity-application-loop", 2],
  ["guided-activity-offer-reference", 2],
  ["guided-activity-experience-vault", 2],
  ["guided-activity-resume-portfolio", 2],
  ["guided-activity-mock-interview", 2],
  ["guided-activity-timed-coding-mock", 2],
  ["guided-activity-frontend-practical", 2],
  ["guided-activity-measurable-ai-feature", 2],
  ["guided-activity-end-to-end-capstone", 2],
]);

function evidenceRuleForActivity(activityId: string): AtomicCompletionRule {
  const options = evidenceRuleOptionsByActivityId.get(activityId);
  return options
    ? { kind: "competency-evidence", ...options }
    : { kind: "competency-evidence" };
}

const guidedCompetencies: CompetencyDefinition[] = guidedActivities.map(
  (activity) => ({
    id: `competency-${activity.id.slice("guided-activity-".length)}`,
    criteriaVersion: criteriaVersionByActivityId.get(activity.id) ?? 1,
    status: "active",
    title: activity.title,
    observableOutcome: activity.outcome,
    sourceRefs: [{ kind: "guided-activity", id: activity.id }],
    estimatedMinutes: activity.estimatedMinutes,
    defaultCompletionRule: evidenceRuleForActivity(activity.id),
  }),
);

export const competencyDefinitions: readonly CompetencyDefinition[] = [
  ...lessonCompetencies,
  ...codingCompetencies,
  ...careerCompetencies,
  ...guidedCompetencies,
];

export const guidedActivityById = new Map(
  guidedActivities.map((activity) => [activity.id, activity]),
);

export const competencyDefinitionById = new Map(
  competencyDefinitions.map((competency) => [competency.id, competency]),
);
