import { interviewQuestionSchema, type InterviewQuestion } from "./schemas";

function question(entry: InterviewQuestion): InterviewQuestion {
  return interviewQuestionSchema.parse(entry);
}

export const interviewQuestions: readonly InterviewQuestion[] = [
  question({
    id: "interview-q-url-to-render",
    area: "web",
    question:
      "주소창에 URL을 입력한 뒤 화면이 그려지기까지 무슨 일이 일어나나요?",
    mustCover: [
      "DNS·연결/TLS·HTTP·리소스 요청·렌더링을 각각 다른 경계로 구분",
      "문서 응답 완료와 화면 완료가 같지 않다는 점",
      "각 경계에서 확인할 수 있는 증거(오류 문구, status, Initiator)",
    ],
    followUp:
      "document 응답이 200인데 화면이 비어 있습니다. 어디부터 확인하시겠어요?",
    lessonId: "lesson-web-request-response",
    glossaryIds: ["dns", "status-code", "critical-rendering-path"],
  }),
  question({
    id: "interview-q-http-cache",
    area: "web",
    question: "브라우저 캐시가 동작하는지 어떻게 확인하나요?",
    mustCover: [
      "Cache-Control·ETag와 304 재검증의 역할 구분",
      "전송 크기 차이만으로 캐시를 단정하지 않는다는 점",
      "304는 리다이렉트가 아니라 저장된 표현 재사용이라는 점",
    ],
    followUp:
      "같은 URL인데 어제와 오늘 응답이 다릅니다. 원인 후보를 어떻게 좁히시겠어요?",
    lessonId: "lesson-web-request-response",
    glossaryIds: ["cache", "header", "status-code"],
  }),
  question({
    id: "interview-q-semantic-html",
    area: "web",
    question: "div에 onClick을 다는 것과 button을 쓰는 것의 차이는 무엇인가요?",
    mustCover: [
      "role·focus·Enter/Space 활성화·disabled를 native가 제공한다는 점",
      "ARIA는 의미를 바꿀 뿐 키보드 동작을 구현해 주지 않는다는 점",
      "accessibility tree에서 name·role·state를 확인하는 방법",
    ],
    followUp: "그래도 div로 만들어야 한다면 무엇을 직접 구현해야 하나요?",
    lessonId: "lesson-semantic-html",
    glossaryIds: ["native-html", "role", "aria", "focus"],
  }),
  question({
    id: "interview-q-closure",
    area: "javascript",
    question: "클로저를 설명하고, 실무에서 문제가 되는 경우를 말해 주세요.",
    mustCover: [
      "선언 위치의 렉시컬 환경을 기억한다는 정의",
      "호출 위치가 아니라 선언 위치를 따른다는 점",
      "listener·timer가 큰 객체를 붙잡아 수명이 길어지는 경우",
    ],
    followUp: "그 메모리 문제를 실제로 어떻게 확인하시겠어요?",
    lessonId: "lesson-closure-prototype-modules",
    glossaryIds: ["closure", "lexical-scope", "execution-context"],
  }),
  question({
    id: "interview-q-event-loop",
    area: "javascript",
    question:
      "setTimeout(fn, 0)과 Promise.resolve().then(fn)의 실행 순서가 왜 다른가요?",
    mustCover: [
      "task와 microtask 큐가 다르다는 점",
      "microtask는 현재 작업이 끝난 뒤 큐가 빌 때까지 먼저 처리된다는 점",
      "setTimeout의 0은 최소 지연이지 즉시 실행이 아니라는 점",
    ],
    followUp:
      "microtask 안에서 다시 microtask를 만들면 어떻게 되나요? 위험은 없을까요?",
    lessonId: "lesson-event-loop-promises",
    glossaryIds: ["event-loop", "microtask", "promise"],
  }),
  question({
    id: "interview-q-prototype",
    area: "javascript",
    question: "prototype chain이 무엇이고 class 문법과 어떤 관계인가요?",
    mustCover: [
      "없는 속성을 연결된 객체로 위임해 조회한다는 정의",
      "class의 method는 공유되고 instance 속성은 개별이라는 구분",
      "shadowing이 일어날 때의 조회 결과",
    ],
    followUp:
      "인스턴스마다 method를 새로 만드는 방식과 prototype에 두는 방식의 차이는요?",
    lessonId: "lesson-closure-prototype-modules",
    glossaryIds: ["prototype", "es-module"],
  }),
  question({
    id: "interview-q-narrowing",
    area: "typescript",
    question:
      "any 대신 unknown을 쓰라고 하는 이유는 무엇인가요? 어떻게 좁히나요?",
    mustCover: [
      "unknown은 사용 전 검사를 강제한다는 점",
      "typeof·in·구별된 유니온의 판별 속성 같은 실제 좁히기 수단",
      "타입 단언은 좁히기가 아니라 검사 회피라는 점",
    ],
    followUp:
      "외부 API 응답을 unknown으로 받았다면 어디에서 어떻게 검증하시겠어요?",
    lessonId: "lesson-type-narrowing-unions",
    glossaryIds: ["type-narrowing", "discriminated-union"],
  }),
  question({
    id: "interview-q-runtime-validation",
    area: "typescript",
    question: "TypeScript 타입이 있는데 런타임 검증이 왜 또 필요한가요?",
    mustCover: [
      "타입은 컴파일 타임에 지워지고 런타임 값은 보장하지 않는다는 점",
      "신뢰 경계(네트워크·폼·환경변수)에서 검증한다는 원칙",
      "검증 결과에서 타입을 얻는 방향이 안전하다는 점",
    ],
    followUp: "검증에 실패했을 때 사용자와 로그에 각각 무엇을 남기시겠어요?",
    lessonId: "lesson-generics-runtime-validation",
    glossaryIds: ["runtime-validation", "generics", "input-validation"],
  }),
  question({
    id: "interview-q-react-rerender",
    area: "react",
    question: "React 컴포넌트는 언제 다시 렌더링되나요?",
    mustCover: [
      "상태·props 변경과 부모 재렌더가 트리거라는 점",
      "렌더와 커밋이 다른 단계라는 구분",
      "재렌더가 곧 DOM 변경은 아니라는 점",
    ],
    followUp:
      "불필요한 재렌더를 발견했다고 가정하면, memo를 넣기 전에 무엇을 먼저 확인하시겠어요?",
    lessonId: "lesson-react-rendering-state",
    glossaryIds: ["react-render", "derived-state"],
  }),
  question({
    id: "interview-q-state-structure",
    area: "react",
    question: "상태 설계에서 피해야 할 구조는 무엇인가요?",
    mustCover: [
      "같은 값을 두 곳에 저장해 진실이 둘이 되는 상황",
      "계산으로 얻을 수 있는 값을 상태로 두지 않는다는 원칙",
      "함께 바뀌는 값은 함께 두고 따로 바뀌면 분리한다는 기준",
    ],
    followUp: "파생 값 계산이 실제로 느리다면 그때는 어떻게 하시겠어요?",
    lessonId: "lesson-react-rendering-state",
    glossaryIds: ["derived-state", "controlled-input"],
  }),
  question({
    id: "interview-q-form-accessibility",
    area: "react",
    question: "접근 가능한 폼을 만들 때 무엇을 확인하시나요?",
    mustCover: [
      "label과 control의 프로그램적 연결(placeholder로 대체 불가)",
      "오류를 입력 옆에서 전달하고 무엇을 고칠지 알려준다는 점",
      "제출 중 상태와 포커스 이동 처리",
    ],
    followUp: "서버 검증 오류를 받았을 때 포커스를 어디로 보내시겠어요?",
    lessonId: "lesson-composition-forms-accessibility",
    glossaryIds: ["label", "accessible-name", "composition", "focus"],
  }),
  question({
    id: "interview-q-rsc-boundary",
    area: "nextjs",
    question: "Server Component와 Client Component를 어떤 기준으로 나누시나요?",
    mustCover: [
      "실행 위치와 번들 포함 여부의 차이",
      "경계를 넘는 props는 직렬화 가능해야 한다는 제약",
      "상태·이벤트가 필요한 최소 범위만 클라이언트로 내린다는 기준",
    ],
    followUp:
      "Server Component에서 조회한 값을 Client로 넘길 때 주의할 점은 무엇인가요?",
    lessonId: "lesson-rsc-client-boundaries",
    glossaryIds: ["server-component", "client-component", "hydration"],
  }),
  question({
    id: "interview-q-server-action",
    area: "nextjs",
    question: "Server Action으로 데이터를 변경할 때 무엇을 검증해야 하나요?",
    mustCover: [
      "입력 schema 검증과 인증·인가를 데이터 접근 직전에 다시 한다는 점",
      "사용자 식별자를 폼 입력에서 신뢰하지 않는다는 점",
      "Server Action이 외부에서 직접 호출될 수 있는 접근점이라는 점",
    ],
    followUp: "middleware에서 이미 검사했다면 충분하지 않나요?",
    lessonId: "lesson-server-boundaries-validation",
    glossaryIds: ["server-action", "input-validation", "authorization"],
  }),
  question({
    id: "interview-q-error-loading-ui",
    area: "nextjs",
    question: "App Router에서 로딩과 오류 UI를 어떻게 배치하시나요?",
    mustCover: [
      "error 경계와 loading의 적용 범위가 route segment 단위라는 점",
      "예상 가능한 validation 오류는 전역 경계로 보내지 않는다는 구분",
      "빈 결과는 오류가 아니라 별도 상태라는 점",
    ],
    followUp: "reset()으로 복구되지 않는 영구 오류는 어떻게 다루시겠어요?",
    lessonId: "lesson-resilient-error-states",
    glossaryIds: ["error-state", "error-contract", "app-router"],
  }),
  question({
    id: "interview-q-authz",
    area: "backend",
    question: "인증과 인가의 차이를 실제 코드 수준에서 설명해 주세요.",
    mustCover: [
      "누구인지 확인과 무엇을 할 수 있는지 판단의 구분",
      "리소스 소유자 검사를 조회 조건 자체에 넣는다는 점",
      "UI에서 숨기는 것은 방어가 아니라는 점(IDOR)",
    ],
    followUp: "없는 리소스와 권한 없는 리소스의 응답을 어떻게 구분하시겠어요?",
    lessonId: "lesson-authentication-authorization",
    glossaryIds: ["authentication", "authorization"],
  }),
  question({
    id: "interview-q-xss",
    area: "backend",
    question: "XSS를 어떻게 막나요? React를 쓰면 안전한가요?",
    mustCover: [
      "React 기본 escaping과 dangerouslySetInnerHTML의 경계 차이",
      "같은 문자열이 text인지 코드인지는 사용 지점이 결정한다는 점",
      "출력 지점별로 escaping·parameterization을 다르게 적용한다는 점",
    ],
    followUp: "사용자가 준 URL을 서버가 그대로 fetch하면 어떤 위험이 있을까요?",
    lessonId: "lesson-web-security-secrets",
    glossaryIds: ["xss", "secret-management", "input-validation"],
  }),
  question({
    id: "interview-q-db-constraints",
    area: "database",
    question:
      "애플리케이션 코드로 막을 수 있는 규칙을 DB 제약으로도 두는 이유는 무엇인가요?",
    mustCover: [
      "동시 요청·다른 경로에서의 변경까지 같은 규칙이 적용된다는 점",
      "foreign key와 unique가 각각 보장하는 것",
      "코드 검사와 제약이 중복이 아니라 다른 계층이라는 점",
    ],
    followUp: "제약 위반 오류를 사용자에게 어떻게 전달하시겠어요?",
    lessonId: "lesson-relational-modeling",
    glossaryIds: ["primary-key", "foreign-key", "unique-constraint"],
  }),
  question({
    id: "interview-q-transaction",
    area: "database",
    question: "트랜잭션을 어디까지 묶어야 하나요?",
    mustCover: [
      "함께 성공하거나 함께 실패해야 하는 변경만 묶는다는 기준",
      "외부 API 호출을 트랜잭션 안에 두지 않는 이유",
      "락 유지 시간이 길어질 때의 영향",
    ],
    followUp:
      "같은 자원에 동시 요청이 들어오는 상황은 어떻게 재현해서 확인하시겠어요?",
    lessonId: "lesson-transactions-concurrency",
    glossaryIds: ["transaction", "concurrency-control"],
  }),
  question({
    id: "interview-q-idempotency",
    area: "database",
    question: "같은 요청이 두 번 도착해도 안전하게 만들려면 어떻게 하시나요?",
    mustCover: [
      "멱등성 키와 unique 제약의 조합",
      "버튼 비활성화는 이미 전송된 요청을 되돌리지 못한다는 점",
      "재시도가 정상 운영 상황이라는 전제",
    ],
    followUp: "멱등성 키의 범위를 어디까지로 잡으시겠어요?",
    lessonId: "lesson-indexes-idempotency",
    glossaryIds: ["idempotency-key", "unique-constraint", "query-plan"],
  }),
  question({
    id: "interview-q-test-strategy",
    area: "quality",
    question: "어떤 테스트를 어느 계층에 두시나요?",
    mustCover: [
      "각 계층이 포함하는 실제 경계가 다르다는 기준",
      "구현 세부가 아니라 계약을 검증한다는 원칙",
      "E2E를 대표 흐름으로 최소화하는 이유",
    ],
    followUp: "커버리지 숫자를 목표로 삼는 것의 문제는 무엇이라고 생각하세요?",
    lessonId: "lesson-test-pyramid",
    glossaryIds: ["test-pyramid", "integration-test", "e2e-test", "unit-test"],
  }),
  question({
    id: "interview-q-observability",
    area: "quality",
    question: "장애가 났을 때 원인을 찾기 위해 무엇을 남겨 두시나요?",
    mustCover: [
      "로그·metric·trace가 답하는 질문이 다르다는 구분",
      "request ID로 사용자 오류와 서버 로그를 잇는다는 점",
      "민감 정보를 제외한 허용 필드만 남긴다는 원칙",
    ],
    followUp: "'로그가 많다'와 '원인을 찾을 수 있다'는 왜 다른가요?",
    lessonId: "lesson-cicd-observability",
    glossaryIds: ["observability", "telemetry", "ci-cd"],
  }),
  question({
    id: "interview-q-retry",
    area: "quality",
    question: "네트워크 실패를 재시도할 때 무엇을 고려하시나요?",
    mustCover: [
      "지수 백오프와 최대 시도 상한",
      "재시도해도 되는 요청과 안 되는 요청의 구분(멱등성)",
      "영구 실패를 무한 재시도로 숨기지 않는다는 점",
    ],
    followUp: "재시도 중임을 사용자에게 어떻게 전달하시겠어요?",
    lessonId: "lesson-resilient-error-states",
    glossaryIds: ["exponential-backoff", "error-state", "idempotency-key"],
  }),
  question({
    id: "interview-q-structured-output",
    area: "ai",
    question: "LLM 응답을 제품에서 안전하게 쓰려면 어떻게 하시나요?",
    mustCover: [
      "schema로 출력 구조를 강제하고 런타임 검증한다는 점",
      "schema 통과가 내용 품질 보장은 아니라는 구분",
      "실패 시 fallback으로 흐름을 계속한다는 설계",
    ],
    followUp: "prompt를 바꿨을 때 품질이 나빠졌는지 어떻게 확인하시겠어요?",
    lessonId: "lesson-structured-output-evals",
    glossaryIds: ["structured-output", "eval-fixture", "llm-context"],
  }),
  question({
    id: "interview-q-prompt-injection",
    area: "ai",
    question: "prompt injection을 어떻게 방어하시나요?",
    mustCover: [
      "신뢰된 문맥과 신뢰되지 않은 입력을 분리해 표시한다는 점",
      "필터보다 권한 축소가 강한 방어라는 점",
      "모델 출력을 검증되지 않은 입력으로 취급한다는 원칙",
    ],
    followUp: "AI에게 도구를 준다면 어떤 기준으로 목록을 정하시겠어요?",
    lessonId: "lesson-tools-human-security",
    glossaryIds: ["prompt-injection", "tool-call", "human-in-the-loop"],
  }),
  question({
    id: "interview-q-state-location",
    area: "system-design",
    question: "검색과 필터가 있는 목록 화면에서 상태를 어디에 두시겠어요?",
    mustCover: [
      "검색어·필터·페이지를 URL에 두는 이유(공유·뒤로가기)",
      "원본 데이터는 서버에 두고 클라이언트에 복사하지 않는다는 점",
      "입력 중인 값과 적용된 값이 다른 상태라는 구분",
    ],
    followUp: "타이핑할 때마다 URL이 바뀌면 어떤 문제가 생기나요?",
    lessonId: "lesson-app-router-data-flow",
    glossaryIds: ["app-router", "controlled-input", "derived-state"],
  }),
  question({
    id: "interview-q-performance-budget",
    area: "system-design",
    question: "이 화면이 느리다는 제보를 받으면 무엇부터 하시겠어요?",
    mustCover: [
      "추측 전에 핵심 행동과 측정 조건을 먼저 정한다는 점",
      "순차 대기를 병렬화하는 등 구조적 원인을 먼저 본다는 순서",
      "최적화마다 적용하지 않을 조건도 함께 정한다는 점",
    ],
    followUp:
      "Lighthouse 점수가 높은데 사용자가 느리다고 하면 무엇을 의심하시겠어요?",
    lessonId: "lesson-performance-accessibility",
    glossaryIds: ["core-web-vitals", "release-gate", "ttfb"],
  }),
];

export const interviewQuestionAreas = [
  { id: "web", label: "웹 기초" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "react", label: "React" },
  { id: "nextjs", label: "Next.js" },
  { id: "backend", label: "서버와 보안" },
  { id: "database", label: "데이터베이스" },
  { id: "quality", label: "품질과 운영" },
  { id: "ai", label: "AI 엔지니어링" },
  { id: "system-design", label: "시스템 디자인" },
] as const satisfies readonly {
  id: InterviewQuestion["area"];
  label: string;
}[];

export function getInterviewQuestionsByArea() {
  return interviewQuestionAreas.map((area) => ({
    ...area,
    questions: interviewQuestions.filter((entry) => entry.area === area.id),
  }));
}

export function getInterviewQuestionsForLesson(lessonId: string) {
  return interviewQuestions.filter((entry) => entry.lessonId === lessonId);
}
