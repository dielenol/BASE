import {
  DEFAULT_CURRICULUM_ID,
  toCurriculumId,
  type CurriculumDefinition,
  type CurriculumRequirement,
  type MasteryDepth,
  type RequirementImportance,
} from "./schemas";

type RequirementSeed = readonly [
  competencyId: string,
  laneId: string,
  importance: RequirementImportance,
  targetDepth: MasteryDepth,
  prerequisiteCompetencyIds?: readonly string[],
];

function requirementId(routePrefix: "fe" | "fs", competencyId: string) {
  return `requirement-${routePrefix}-${competencyId.slice("competency-".length)}`;
}

function requirements(
  routePrefix: "fe" | "fs",
  seeds: readonly RequirementSeed[],
): CurriculumRequirement[] {
  return seeds.map(
    ([
      competencyId,
      laneId,
      importance,
      targetDepth,
      prerequisiteCompetencyIds = [],
    ]) => ({
      id: requirementId(routePrefix, competencyId),
      competencyId,
      laneId,
      importance,
      targetDepth,
      prerequisiteRequirementIds: prerequisiteCompetencyIds.map((id) =>
        requirementId(routePrefix, id),
      ),
    }),
  );
}

const frontendCareer: CurriculumDefinition = {
  id: "frontend-career",
  version: 4,
  title: "Frontend Career",
  shortTitle: "단기 이직",
  summary:
    "경력직 프론트엔드 이직에 필요한 핵심 기술, 인접 인프라, 코딩 테스트, AX 증거와 채용 실행을 병렬로 운영합니다.",
  paceLabel: "주 14시간 · 2027년 8월 목표 · 2028년 3월까지 보완",
  allocationHint:
    "하루 2시간을 FE·프로젝트 6시간, 코테 4시간, 실기·면접 2시간, 경력·회고 2시간으로 나눕니다. Fullstack에서는 CS·네트워크와 제품 협업을 우선 가져오고, 같은 증거는 두 루트에서 재사용합니다.",
  lanes: [
    {
      id: "market-feedback",
      title: "시장 피드백",
      summary:
        "저위험 탐색 지원을 조기에 시작하고 실제 전환·피드백을 학습 우선순위로 되돌립니다.",
    },
    {
      id: "career-execution",
      title: "이직 실행",
      summary:
        "목표 시장, 경력 증거, 문서, 면접, 지원과 오퍼 판단을 실제 결과로 연결합니다.",
    },
    {
      id: "frontend-core",
      title: "Frontend 실전",
      summary:
        "웹·JavaScript·TypeScript·React·Next.js와 production 품질을 D3~D4로 검증합니다.",
    },
    {
      id: "coding",
      title: "코딩·실기",
      summary:
        "알고리즘 문제와 프론트엔드 practical을 제한 시간·설명·재풀이 증거로 훈련합니다.",
    },
    {
      id: "ax",
      title: "AX 증거",
      summary:
        "AI를 활용한 개발·검증은 공통으로 익히고, AI 제품 사례는 목표 JD가 요구할 때 조건부로 확장합니다.",
    },
  ],
  stages: [
    {
      id: "c0-target-baseline",
      title: "C0. 목표 시장과 기준선",
      summary:
        "공부 목록보다 먼저 목표 회사군, 반복 JD 요구, 실제 경력 증거와 지원 문서 기준선을 정합니다.",
      gate: "목표 회사군과 우선순위를 JD 표본으로 설명하고, 공개 가능한 경력 증거와 다음 2주 행동이 연결되어 있어야 합니다.",
      requirements: requirements("fe", [
        ["competency-target-jd-matrix", "career-execution", "required", 2],
        ["competency-career-deadline-plan", "career-execution", "required", 2],
        [
          "competency-experience-vault",
          "career-execution",
          "required",
          3,
          ["competency-target-jd-matrix"],
        ],
        [
          "competency-resume-portfolio",
          "career-execution",
          "required",
          3,
          ["competency-target-jd-matrix", "competency-experience-vault"],
        ],
      ]),
    },
    {
      id: "c1-frontend-core",
      title: "C1. 프론트엔드 핵심 회수",
      summary:
        "브라우저부터 React·Next.js, 테스트와 접근성까지 경력 면접과 실제 구현에 필요한 깊이로 회수합니다.",
      gate: "Frontend core 통합 흐름 증거에서 browser·CSS·state·React·Next.js 경계와 테스트·접근성·오류 복구를 함께 검증해야 합니다.",
      requirements: requirements("fe", [
        [
          "competency-market-pilot",
          "market-feedback",
          "required",
          2,
          ["competency-resume-portfolio"],
        ],
        ["competency-web-request-response", "frontend-core", "required", 2],
        ["competency-os-runtime-network", "frontend-core", "required", 2],
        ["competency-semantic-html", "frontend-core", "required", 3],
        ["competency-responsive-layout", "frontend-core", "required", 3],
        ["competency-accessibility-complexity", "frontend-core", "required", 3],
        ["competency-execution-context-scope", "frontend-core", "required", 3],
        [
          "competency-closure-prototype-modules",
          "frontend-core",
          "required",
          3,
        ],
        ["competency-event-loop-promises", "frontend-core", "required", 3],
        ["competency-errors-unit-testing", "frontend-core", "required", 3],
        ["competency-type-narrowing-unions", "frontend-core", "required", 3],
        [
          "competency-generics-runtime-validation",
          "frontend-core",
          "required",
          3,
        ],
        ["competency-react-rendering-state", "frontend-core", "required", 4],
        [
          "competency-composition-forms-accessibility",
          "frontend-core",
          "required",
          4,
        ],
        ["competency-rsc-client-boundaries", "frontend-core", "required", 3],
        ["competency-app-router-data-flow", "frontend-core", "required", 3],
        ["competency-test-pyramid", "frontend-core", "required", 3],
        ["competency-resilient-error-states", "frontend-core", "required", 3],
        [
          "competency-performance-accessibility",
          "frontend-core",
          "required",
          3,
        ],
        ["competency-browser-platform", "frontend-core", "required", 3],
        ["competency-css-design-system", "frontend-core", "required", 3],
        ["competency-server-state-cache", "frontend-core", "required", 3],
        [
          "competency-frontend-build-performance-seo",
          "frontend-core",
          "required",
          3,
        ],
        [
          "competency-frontend-core-integrated-flow",
          "frontend-core",
          "required",
          3,
          [
            "competency-browser-platform",
            "competency-css-design-system",
            "competency-server-state-cache",
            "competency-frontend-build-performance-seo",
            "competency-app-router-data-flow",
            "competency-resilient-error-states",
          ],
        ],
      ]),
    },
    {
      id: "c2-production-ax",
      title: "C2. Production Frontend·인접 인프라·AX",
      summary:
        "서버 신뢰 경계, 보안·배포·관측과 선택한 AI 패턴을 공개 가능한 production case study로 묶습니다.",
      gate: "재현 가능한 frontend 사례와 AI 활용 개발 증거를 준비하고 지원 cycle을 최소 두 번 실행합니다. AI 제품 JD라면 조건부 AI 기능을 활성화해 eval·채용 문서까지 연결합니다.",
      requirements: requirements("fe", [
        [
          "competency-server-boundaries-validation",
          "frontend-core",
          "required",
          2,
        ],
        [
          "competency-authentication-authorization",
          "frontend-core",
          "required",
          2,
        ],
        ["competency-web-security-secrets", "frontend-core", "required", 3],
        ["competency-cicd-observability", "frontend-core", "required", 3],
        ["competency-release-storytelling", "frontend-core", "required", 4],
        ["competency-product-collaboration", "career-execution", "required", 3],
        [
          "competency-production-frontend-case-study",
          "frontend-core",
          "required",
          4,
          [
            "competency-frontend-core-integrated-flow",
            "competency-performance-accessibility",
            "competency-cicd-observability",
          ],
        ],
        [
          "competency-application-loop",
          "market-feedback",
          "required",
          3,
          [
            "competency-market-pilot",
            "competency-production-frontend-case-study",
          ],
        ],
        ["competency-relational-modeling", "frontend-core", "optional", 1],
        ["competency-joins-migrations", "frontend-core", "optional", 1],
        ["competency-transactions-concurrency", "frontend-core", "optional", 2],
        ["competency-indexes-idempotency", "frontend-core", "optional", 2],
        ["competency-llm-context-prompts", "ax", "required", 2],
        ["competency-structured-output-evals", "ax", "optional", 3],
        ["competency-ai-assisted-sdlc", "ax", "required", 3],
        [
          "competency-measurable-ai-feature",
          "ax",
          "conditional",
          3,
          ["competency-structured-output-evals", "competency-ai-assisted-sdlc"],
        ],
        ["competency-streaming-hints", "ax", "optional", 2],
        ["competency-rubric-feedback-observability", "ax", "optional", 2],
        ["competency-rag-grounding", "ax", "optional", 2],
        ["competency-tools-human-security", "ax", "optional", 2],
      ]),
    },
    {
      id: "c3-coding-practical",
      title: "C3. 코딩 테스트·프론트엔드 실기",
      summary:
        "범용 코테 대비 10개 단원, 외부의 처음 보는 문제, 과제 구현과 낯선 코드 수정을 전 기간 병렬로 반복합니다.",
      gate: "기존 코딩 mock·과제 실기의 기준을 충족하고 낯선 코드 실기를 다른 요구로 두 번 기록합니다. 내장 20문제 이후에도 새 문제·오답을 반복하며 월간 점검으로 약점을 갱신합니다. 자기검증은 채용 합격 판정이 아닙니다.",
      requirements: requirements("fe", [
        ["competency-complexity", "coding", "required", 2],
        [
          "competency-arrays-strings",
          "coding",
          "required",
          2,
          ["competency-complexity"],
        ],
        [
          "competency-hash-prefix",
          "coding",
          "required",
          2,
          ["competency-arrays-strings"],
        ],
        [
          "competency-stack-queue",
          "coding",
          "required",
          2,
          ["competency-hash-prefix"],
        ],
        [
          "competency-sorting-search",
          "coding",
          "required",
          2,
          ["competency-stack-queue"],
        ],
        [
          "competency-two-pointers",
          "coding",
          "required",
          2,
          ["competency-sorting-search"],
        ],
        [
          "competency-backtracking",
          "coding",
          "required",
          2,
          ["competency-two-pointers"],
        ],
        ["competency-graph-search", "coding", "required", 2],
        ["competency-heap-greedy", "coding", "required", 2],
        ["competency-dynamic-programming", "coding", "required", 2],
        [
          "competency-timed-coding-mock",
          "coding",
          "required",
          3,
          ["competency-backtracking"],
        ],
        [
          "competency-frontend-practical",
          "coding",
          "required",
          3,
          ["competency-timed-coding-mock"],
        ],
        ["competency-frontend-codebase-interview", "coding", "required", 3],
      ]),
    },
    {
      id: "c4-interview",
      title: "C4. 인터뷰 준비",
      summary:
        "경력 증거, 기술 답변, 프론트엔드 시스템 디자인과 라이브 코딩을 루브릭 기반 mock으로 검증합니다.",
      gate: "회사별 HR·동기·역질문을 준비하고 기술·행동 mock을 두 번 수행해 최소 한 번 기준을 통과합니다. 실제 경험과 공백을 구분하고 주장·reference를 증거에 연결합니다.",
      requirements: requirements("fe", [
        [
          "competency-company-interview-pack",
          "career-execution",
          "required",
          3,
          ["competency-resume-portfolio"],
        ],
        [
          "competency-evidence-bank",
          "career-execution",
          "required",
          3,
          ["competency-experience-vault"],
        ],
        [
          "competency-interview-protocol",
          "career-execution",
          "required",
          3,
          ["competency-evidence-bank"],
        ],
        [
          "competency-frontend-system-design",
          "career-execution",
          "required",
          3,
          ["competency-interview-protocol"],
        ],
        [
          "competency-live-coding-protocol",
          "career-execution",
          "required",
          3,
          ["competency-interview-protocol"],
        ],
        [
          "competency-question-index",
          "career-execution",
          "required",
          3,
          ["competency-interview-protocol"],
        ],
        [
          "competency-mock-interview",
          "career-execution",
          "required",
          3,
          [
            "competency-frontend-system-design",
            "competency-live-coding-protocol",
            "competency-question-index",
            "competency-company-interview-pack",
          ],
        ],
        [
          "competency-reference-readiness",
          "career-execution",
          "required",
          2,
          ["competency-mock-interview"],
        ],
        ["competency-monthly-career-review", "career-execution", "required", 2],
        ["competency-quarterly-route-review", "market-feedback", "required", 3],
      ]),
    },
    {
      id: "c5-application-offer",
      title: "C5. 오퍼 판단",
      summary:
        "실제 오퍼가 발생했을 때 총보상·역할·성장·문화·리스크와 협상 범위를 사전 기준으로 판단합니다.",
      gate: "오퍼 이벤트가 활성화되면 reference 준비와 지원 cycle 근거를 바탕으로 수락·거절·협상을 일관된 기준으로 설명해야 합니다.",
      requirements: requirements("fe", [
        [
          "competency-offer-reference",
          "market-feedback",
          "conditional",
          3,
          ["competency-application-loop", "competency-reference-readiness"],
        ],
      ]),
    },
  ],
  changeLog: [
    {
      version: 1,
      date: "2026-08-24",
      summary:
        "프론트엔드 이직 실행, 병렬 코딩 테스트와 선택된 AX P0를 공통 증거 모델에 연결했습니다.",
    },
    {
      version: 2,
      date: "2026-08-24",
      summary:
        "Frontend 필수 묶음, 통합 artifact와 market pilot→production 지원→reference→offer lifecycle을 증거 gate로 보강했습니다.",
    },
    {
      version: 3,
      date: "2026-09-09",
      summary:
        "행동 사례·회사별 HR 준비·모의평가 기준을 보강하고 AI 제품 사례를 JD 조건부로 분리했습니다. 변경된 평가 기준의 이전 증거는 보존하고 재검토합니다.",
    },
    {
      version: 4,
      date: "2026-09-21",
      summary:
        "주 14시간·2027년 8월~2028년 3월 목표 계획, 낯선 코드 실기·월간 점검을 추가했습니다. CS·제품 협업·분기 검토와 코테 10단원을 필수로 연결해 필수 항목 수가 늘었습니다. 기존 수업·풀이·증거와 평가 기준은 유지됩니다.",
    },
  ],
};

const fullstackAx: CurriculumDefinition = {
  id: "fullstack-ax",
  version: 3,
  title: "Fullstack + AX",
  shortTitle: "장기 생존",
  summary:
    "웹·CS·프론트엔드·백엔드·데이터·운영·분산 시스템·Applied AI와 AX workflow를 production capstone으로 통합합니다.",
  paceLabel: "현장 적용·반복 포함, 주 15시간 기준 24~36주 예시",
  allocationHint:
    "폭은 D1~D2로 확보하고 프론트엔드와 선택한 backend·AX vertical slice만 D3~D4로 깊게 검증합니다.",
  lanes: [
    {
      id: "core",
      title: "Fullstack·AX core",
      summary:
        "기반 지식부터 production 운영, 분산 시스템, Applied AI와 capstone까지 단계적으로 통합합니다.",
    },
    {
      id: "coding",
      title: "문제 해결·CS",
      summary:
        "10개 알고리즘 단원을 본 학습과 병렬로 진행하며 복잡도와 상태 모델링을 반복합니다.",
    },
    {
      id: "career",
      title: "설명·지식 인출",
      summary:
        "설계·운영 판단과 capstone 결과를 증거 기반으로 설명하고 정기적으로 인출합니다.",
    },
  ],
  stages: [
    {
      id: "f0-web-language",
      title: "F0. 개발 기반·웹·언어",
      summary:
        "요청 흐름, 접근 가능한 인터페이스, JavaScript runtime, TypeScript 경계와 테스트 기반을 연결합니다.",
      gate: "OS·runtime·network 관찰과 F0 통합 도구 증거로 브라우저부터 서버까지 요청을 추적하고 typed·tested build를 스스로 디버깅해야 합니다.",
      requirements: requirements("fs", [
        ["competency-web-request-response", "core", "required", 2],
        ["competency-semantic-html", "core", "required", 2],
        ["competency-responsive-layout", "core", "required", 2],
        ["competency-accessibility-complexity", "core", "required", 2],
        ["competency-execution-context-scope", "core", "required", 3],
        ["competency-closure-prototype-modules", "core", "required", 3],
        ["competency-event-loop-promises", "core", "required", 3],
        ["competency-errors-unit-testing", "core", "required", 3],
        ["competency-type-narrowing-unions", "core", "required", 3],
        ["competency-generics-runtime-validation", "core", "required", 3],
        [
          "competency-os-runtime-network",
          "core",
          "required",
          2,
          ["competency-web-request-response", "competency-event-loop-promises"],
        ],
        [
          "competency-web-language-tool",
          "core",
          "required",
          3,
          [
            "competency-os-runtime-network",
            "competency-errors-unit-testing",
            "competency-generics-runtime-validation",
          ],
        ],
        ["competency-complexity", "coding", "required", 2],
        [
          "competency-arrays-strings",
          "coding",
          "required",
          2,
          ["competency-complexity"],
        ],
        [
          "competency-hash-prefix",
          "coding",
          "required",
          2,
          ["competency-arrays-strings"],
        ],
        [
          "competency-stack-queue",
          "coding",
          "required",
          2,
          ["competency-hash-prefix"],
        ],
      ]),
    },
    {
      id: "f1-production-frontend",
      title: "F1. Production Frontend",
      summary:
        "React·Next.js 경계, 품질·복구·성능·접근성과 기술 전달을 운영 가능한 프론트엔드 흐름으로 묶습니다.",
      gate: "Frontend core 통합 흐름과 production case study로 browser·CSS·state·framework 경계, 접근성·성능 회귀와 기술 선택을 검증해야 합니다.",
      requirements: requirements("fs", [
        ["competency-react-rendering-state", "core", "required", 4],
        ["competency-composition-forms-accessibility", "core", "required", 4],
        ["competency-rsc-client-boundaries", "core", "required", 3],
        ["competency-app-router-data-flow", "core", "required", 3],
        ["competency-test-pyramid", "core", "required", 3],
        ["competency-resilient-error-states", "core", "required", 3],
        ["competency-performance-accessibility", "core", "required", 4],
        ["competency-release-storytelling", "core", "required", 3],
        ["competency-browser-platform", "core", "required", 3],
        ["competency-css-design-system", "core", "required", 3],
        ["competency-server-state-cache", "core", "required", 3],
        ["competency-frontend-build-performance-seo", "core", "required", 3],
        [
          "competency-frontend-core-integrated-flow",
          "core",
          "required",
          3,
          [
            "competency-browser-platform",
            "competency-css-design-system",
            "competency-server-state-cache",
            "competency-frontend-build-performance-seo",
            "competency-app-router-data-flow",
            "competency-resilient-error-states",
          ],
        ],
        [
          "competency-production-frontend-case-study",
          "core",
          "required",
          4,
          [
            "competency-frontend-core-integrated-flow",
            "competency-performance-accessibility",
            "competency-release-storytelling",
          ],
        ],
        [
          "competency-sorting-search",
          "coding",
          "required",
          2,
          ["competency-stack-queue"],
        ],
        [
          "competency-two-pointers",
          "coding",
          "required",
          2,
          ["competency-sorting-search"],
        ],
        [
          "competency-backtracking",
          "coding",
          "required",
          2,
          ["competency-two-pointers"],
        ],
      ]),
    },
    {
      id: "f2-backend-data",
      title: "F2. Backend API·인증·데이터",
      summary:
        "서버 계약, 인증·인가, 관계 모델, transaction과 동시성·복구를 실제 API 쓰기 흐름에서 검증합니다.",
      gate: "protocol·auth 위협 모델을 가진 API와 cache·queue·data operation 증거로 동시성·재처리·복구 시나리오를 검증해야 합니다.",
      requirements: requirements("fs", [
        ["competency-server-boundaries-validation", "core", "required", 3],
        ["competency-authentication-authorization", "core", "required", 3],
        ["competency-relational-modeling", "core", "required", 3],
        ["competency-joins-migrations", "core", "required", 3],
        ["competency-transactions-concurrency", "core", "required", 3],
        ["competency-indexes-idempotency", "core", "required", 3],
        [
          "competency-backend-protocol-auth",
          "core",
          "required",
          3,
          [
            "competency-server-boundaries-validation",
            "competency-authentication-authorization",
          ],
        ],
        [
          "competency-backend-api",
          "core",
          "required",
          3,
          [
            "competency-server-boundaries-validation",
            "competency-authentication-authorization",
            "competency-backend-protocol-auth",
          ],
        ],
        [
          "competency-data-reliability",
          "core",
          "required",
          3,
          [
            "competency-transactions-concurrency",
            "competency-indexes-idempotency",
          ],
        ],
        [
          "competency-cache-queue-data-operations",
          "core",
          "required",
          3,
          ["competency-backend-api", "competency-data-reliability"],
        ],
        [
          "competency-graph-search",
          "coding",
          "required",
          2,
          ["competency-backtracking"],
        ],
        [
          "competency-heap-greedy",
          "coding",
          "required",
          2,
          ["competency-graph-search"],
        ],
        [
          "competency-dynamic-programming",
          "coding",
          "required",
          2,
          ["competency-heap-greedy"],
        ],
      ]),
    },
    {
      id: "f3-production-operations",
      title: "F3. 배포·보안·운영",
      summary:
        "웹 보안, CI/CD, secret·권한, 관측과 incident 대응을 재현 가능한 production 운영으로 묶습니다.",
      gate: "최소 권한 cloud·IaC와 관측 가능한 배포를 재현하고 rollback·보안 점검 및 장애 훈련 증거를 남겨야 합니다.",
      requirements: requirements("fs", [
        ["competency-web-security-secrets", "core", "required", 3],
        ["competency-cicd-observability", "core", "required", 4],
        [
          "competency-security-data-lifecycle",
          "core",
          "required",
          3,
          ["competency-web-security-secrets", "competency-data-reliability"],
        ],
        [
          "competency-cloud-iac",
          "core",
          "required",
          3,
          ["competency-web-security-secrets", "competency-cicd-observability"],
        ],
        [
          "competency-production-operations",
          "core",
          "required",
          4,
          [
            "competency-web-security-secrets",
            "competency-cicd-observability",
            "competency-cloud-iac",
          ],
        ],
      ]),
    },
    {
      id: "f4-distributed-systems",
      title: "F4. 확장성·분산 시스템",
      summary:
        "용량, cache·queue, 일관성, retry·timeout과 graceful degradation을 실제 실패 테스트로 검증합니다.",
      gate: "실제 트래픽 시나리오를 용량 추정부터 장애 모드까지 설계하고 부하·실패 테스트로 핵심 가설을 검증해야 합니다.",
      requirements: requirements("fs", [
        [
          "competency-system-design-failure-test",
          "core",
          "required",
          3,
          [
            "competency-production-operations",
            "competency-data-reliability",
            "competency-cache-queue-data-operations",
          ],
        ],
        [
          "competency-distributed-failure-semantics",
          "core",
          "optional",
          3,
          ["competency-system-design-failure-test"],
        ],
      ]),
    },
    {
      id: "f5-applied-ai",
      title: "F5. Applied AI",
      summary:
        "구조화 출력, streaming, RAG, tool·human 경계와 eval·관측을 실제 AI 사용자 흐름에 적용합니다.",
      gate: "품질·비용·지연·안전을 측정하는 eval을 갖춘 AI 기능을 운영하고 실패 시 안전하게 축소해야 합니다.",
      requirements: requirements("fs", [
        ["competency-llm-context-prompts", "core", "required", 2],
        ["competency-structured-output-evals", "core", "required", 3],
        ["competency-streaming-hints", "core", "required", 3],
        ["competency-rubric-feedback-observability", "core", "required", 3],
        ["competency-rag-grounding", "core", "required", 3],
        ["competency-tools-human-security", "core", "required", 3],
        [
          "competency-applied-ai",
          "core",
          "required",
          4,
          [
            "competency-structured-output-evals",
            "competency-rag-grounding",
            "competency-tools-human-security",
          ],
        ],
        [
          "competency-ai-release-lifecycle",
          "core",
          "required",
          3,
          ["competency-applied-ai"],
        ],
      ]),
    },
    {
      id: "f6-ax-workflow",
      title: "F6. AX 엔지니어링 시스템",
      summary:
        "사람과 agent의 책임·권한·승인·감사 경계를 설계하고 실제 개발 workflow의 효과를 측정합니다.",
      gate: "개발 workflow 하나를 AX로 재설계하고 전후 리드타임·결함·사람 검토 비용과 회귀 대응을 비교해야 합니다.",
      requirements: requirements("fs", [
        [
          "competency-agent-runtime",
          "core",
          "required",
          3,
          ["competency-applied-ai"],
        ],
        [
          "competency-ax-workflow",
          "core",
          "required",
          3,
          ["competency-applied-ai", "competency-agent-runtime"],
        ],
      ]),
    },
    {
      id: "f7-capstone-renewal",
      title: "F7. 통합 capstone·지속 갱신",
      summary:
        "전체 stack과 AX를 production capstone으로 통합하고 운영·설계 증거를 설명하며 다음 분기 투자를 결정합니다.",
      gate: "서비스 운영 case study를 설명하고 120일 이내의 분기 route review 증거로 다음 역량 투자·보류 결정을 갱신해야 합니다.",
      requirements: requirements("fs", [
        [
          "competency-product-collaboration",
          "core",
          "required",
          3,
          ["competency-production-frontend-case-study"],
        ],
        [
          "competency-end-to-end-capstone",
          "core",
          "required",
          4,
          [
            "competency-production-frontend-case-study",
            "competency-system-design-failure-test",
            "competency-ax-workflow",
            "competency-product-collaboration",
            "competency-ai-release-lifecycle",
            "competency-security-data-lifecycle",
          ],
        ],
        [
          "competency-quarterly-route-review",
          "core",
          "required",
          3,
          ["competency-end-to-end-capstone"],
        ],
        ["competency-evidence-bank", "career", "optional", 3],
        ["competency-interview-protocol", "career", "optional", 3],
        ["competency-frontend-system-design", "career", "optional", 3],
        ["competency-live-coding-protocol", "career", "optional", 2],
        ["competency-question-index", "career", "optional", 3],
      ]),
    },
  ],
  changeLog: [
    {
      version: 1,
      date: "2026-08-24",
      summary:
        "기존 32개 lesson과 10개 coding unit을 backend·data·ops·system design·Applied AI·AX checkpoint에 연결했습니다.",
    },
    {
      version: 2,
      date: "2026-08-24",
      summary:
        "OS·runtime·network, protocol·auth, data operations, cloud·IaC와 120일 분기 갱신 gate를 추가했습니다.",
    },
    {
      version: 3,
      date: "2026-09-09",
      summary:
        "Agent 재개·AI 출시와 복구·제품 판단·공급망과 데이터 수명주기를 필수 실습에 연결하고 분산 실패 의미론은 선택 심화로 추가했습니다.",
    },
  ],
};

export const curriculumDefinitions = [
  frontendCareer,
  fullstackAx,
] as const satisfies readonly CurriculumDefinition[];

export const curriculumDefinitionById = new Map(
  curriculumDefinitions.map((curriculum) => [curriculum.id, curriculum]),
);

export function getCurriculumDefinition(value: unknown): CurriculumDefinition {
  return (
    curriculumDefinitionById.get(toCurriculumId(value)) ??
    curriculumDefinitionById.get(DEFAULT_CURRICULUM_ID)!
  );
}
