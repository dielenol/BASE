export type LessonCheckOption = { id: "a" | "b" | "c"; label: string };

export type LessonCheckQuestion = {
  id: string;
  prompt: string;
  options: readonly LessonCheckOption[];
  correctOptionId: LessonCheckOption["id"];
  explanation: string;
};

export type PublicLessonCheckQuestion = Omit<
  LessonCheckQuestion,
  "correctOptionId" | "explanation"
>;

function question(
  id: string,
  prompt: string,
  options: readonly [string, string, string],
  correctIndex: 0 | 1 | 2,
  explanation: string,
): LessonCheckQuestion {
  const optionIds = ["a", "b", "c"] as const;
  return {
    id,
    prompt,
    options: options.map((label, index) => ({
      id: optionIds[index]!,
      label,
    })),
    correctOptionId: optionIds[correctIndex],
    explanation,
  };
}

export const lessonCheckRegistry: Record<
  string,
  readonly [LessonCheckQuestion, LessonCheckQuestion]
> = {
  "lesson-web-request-response": [
    question(
      "web-request-response-1",
      "문서 요청은 200이고 HTML도 보이지만 stylesheet 요청이 404라 화면이 꾸며지지 않았습니다. 가장 정확한 진단은 무엇인가요?",
      [
        "DNS가 실패해 서버에 연결하지 못했다",
        "문서 응답은 성공했지만 표현에 필요한 CSS 리소스 요청이 실패했다",
        "HTML body를 받았으므로 화면도 정상적으로 완료됐다",
      ],
      1,
      "document의 200은 HTML 응답 성공만 증명합니다. stylesheet의 404를 별도 요청 실패로 구분하고 URL과 Initiator를 확인해야 합니다.",
    ),
    question(
      "web-request-response-2",
      "다음 관찰 증거를 요청 경계와 가장 정확하게 연결한 설명은 무엇인가요?",
      [
        "`Could not resolve host`는 HTTP 전 DNS 실패, `404`는 서버의 HTTP 응답, `304`는 저장된 표현을 재사용하는 cache 재검증 응답이다",
        "세 증거 모두 HTML을 받은 뒤 일어난 브라우저 렌더링 실패다",
        "세 증거 모두 서버 연결 전에 일어난 DNS 실패다",
      ],
      0,
      "host 해석 오류는 서버 연결과 HTTP보다 앞선 DNS 실패입니다. 404와 304는 DNS·연결을 지나 받은 HTTP 응답이며, 304는 이동이 아니라 validator를 사용한 cache 재검증 결과입니다.",
    ),
  ],
  "lesson-semantic-html": [
    question(
      "semantic-html-1",
      "메뉴를 여는 클릭 가능한 div를 발견했습니다. 가장 작은 완전한 수정은 무엇인가요?",
      [
        '같은 문구의 button type="button"으로 바꾼다',
        'div에 role="button"만 추가한다',
        'div에 tabindex="1"만 추가한다',
      ],
      0,
      "native button은 button role, Tab focus, Enter와 Space 동작을 함께 제공합니다. role이나 tabindex 하나만으로는 동작 계약이 완성되지 않습니다.",
    ),
    question(
      "semantic-html-2",
      "custom disclosure를 누르자 내용은 보이지만 accessibility tree의 expanded 값은 계속 false입니다. 가장 완전한 수정·검증은 무엇인가요?",
      [
        "보이는 열림 상태와 aria-expanded를 함께 갱신하고 동작 전후 accessibility tree를 다시 확인한다",
        "control에 role=button만 추가하고 state는 그대로 둔다",
        "content의 모든 요소에 tabindex=1을 추가한다",
      ],
      0,
      "보이는 결과와 접근성 state는 같은 상태를 전달해야 합니다. 가능하면 native details/summary를 사용하고, custom control이라면 aria-expanded와 표시 상태를 함께 갱신한 뒤 같은 절차로 전후 값을 확인합니다.",
    ),
  ],
  "lesson-responsive-layout": [
    question(
      "responsive-layout-1",
      "콘텐츠 폭에 따라 여러 열을 유연하게 배치하기 좋은 CSS 기능은 무엇인가요?",
      ["float만 사용", "Grid의 minmax와 auto-fit", "고정 px 좌표"],
      1,
      "Grid의 minmax와 auto-fit은 콘텐츠가 들어갈 수 있는 열 수를 가용 폭에 맞춰 조절합니다.",
    ),
    question(
      "responsive-layout-2",
      "390px viewport에서 document.scrollWidth가 512px이고 Grid 자식의 긴 URL이 줄어들지 않습니다. 가장 먼저 적용하고 같은 viewport에서 재검증할 변경은 무엇인가요?",
      [
        "문제 자식의 최소 크기 제약을 확인해 min-width: 0 또는 wrapping을 적용한다",
        "body에 overflow-x: hidden만 추가한다",
        "특정 휴대폰 모델의 user-agent를 탐지한다",
      ],
      0,
      "scrollWidth와 넘친 요소가 원인을 가리킵니다. 콘텐츠의 intrinsic minimum을 조정한 뒤 같은 viewport에서 scrollWidth와 keyboard 접근을 다시 확인해야 합니다.",
    ),
  ],
  "lesson-accessibility-complexity": [
    question(
      "accessibility-complexity-1",
      "키보드 사용자가 현재 위치를 알 수 있게 하는 핵심 표시는 무엇인가요?",
      ["hover 효과", "보이는 focus 표시", "자동 재생 애니메이션"],
      1,
      "보이는 초점 표시는 키보드 사용자가 현재 조작 대상을 추적하게 합니다.",
    ),
    question(
      "accessibility-complexity-2",
      "10,000개 card마다 `progress.find`를 실행해 약 50,005,000번 비교했고, Map 버전은 10,000번 구축 뒤 10,000번 조회했습니다. 가장 근거 있는 판정은 무엇인가요?",
      [
        "반복 key 조회가 실제 병목이므로 Map 구축 비용을 한 번 지불하는 선택을 검토한다",
        "모든 배열은 입력 크기와 호출 횟수와 무관하게 Map으로 바꾼다",
        "두 구현의 비교 횟수 차이는 복잡도와 관계없다",
      ],
      0,
      "자료구조 선택은 추상적인 O 표기만이 아니라 실제 입력 수와 반복 횟수에 연결해야 합니다. 구축·메모리 비용도 포함해 같은 fixture로 결과와 비용을 재검증합니다.",
    ),
  ],
  "lesson-execution-context-scope": [
    question(
      "execution-context-scope-1",
      "let으로 선언한 변수의 기본 스코프는 무엇인가요?",
      ["블록 스코프", "항상 전역 스코프", "파일 시스템 스코프"],
      0,
      "let과 const는 자신을 감싼 블록을 기준으로 접근 범위가 결정됩니다.",
    ),
    question(
      "execution-context-scope-2",
      "breakpoint에서 Local count=2, Closure count=1이고 반환값은 2입니다. 가장 정확한 해석은 무엇인가요?",
      [
        "가장 가까운 렉시컬 환경에서 count를 찾아 검색이 끝났다",
        "호출 스택의 가장 오래된 frame 값이 항상 선택된다",
        "두 값이 자동으로 더해졌다",
      ],
      0,
      "식별자 검색은 현재 환경에서 바깥 렉시컬 환경 순으로 진행하며 첫 일치에서 끝납니다. Call Stack 순서와 이름 검색 순서를 구분해야 합니다.",
    ),
  ],
  "lesson-closure-prototype-modules": [
    question(
      "closure-prototype-modules-1",
      "클로저를 가장 정확히 설명한 것은 무엇인가요?",
      [
        "함수가 선언 당시 렉시컬 환경을 기억하는 것",
        "객체를 JSON으로 바꾸는 것",
        "Promise를 취소하는 것",
      ],
      0,
      "클로저는 함수와 그 함수가 선언된 렉시컬 환경의 조합입니다.",
    ),
    question(
      "closure-prototype-modules-2",
      "counter 모듈의 namespace에 createCounter와 mutableState가 함께 보이고 소비자가 mutableState.value를 직접 바꿀 수 있습니다. 가장 작은 경계 복구는 무엇인가요?",
      [
        "mutableState export를 제거하고 허용 행동만 함수로 공개한다",
        "mutableState 이름 앞에 underscore만 붙인다",
        "모든 내부 helper도 함께 export한다",
      ],
      0,
      "이름 관례는 권한을 막지 않습니다. 내부 표현을 export하지 않고 필요한 행동만 공개해야 모듈 소비자가 불가능한 상태를 만들지 못합니다.",
    ),
  ],
  "lesson-event-loop-promises": [
    question(
      "event-loop-promises-1",
      "현재 동기 코드가 끝난 뒤 Promise 콜백이 처리되는 큐는 무엇인가요?",
      ["마이크로태스크 큐", "CSSOM", "DNS 캐시"],
      0,
      "Promise 반응 콜백은 마이크로태스크로 예약되어 현재 호출 스택 뒤에 실행됩니다.",
    ),
    question(
      "event-loop-promises-2",
      "각 100ms인 독립 요청 3개의 시작 시각이 0ms, 101ms, 202ms이고 총 304ms입니다. 가장 근거 있는 개선은 무엇인가요?",
      [
        "데이터 의존성을 다시 확인한 뒤 세 요청을 함께 시작하고 결과 동일성을 검증한다",
        "각 요청 앞에 setTimeout을 하나 더 넣는다",
        "측정 없이 모든 await를 제거한다",
      ],
      0,
      "시작 간격은 순차 waterfall의 직접 증거입니다. 다만 독립성을 먼저 확인하고 동시 시작 뒤 결과 동일성과 반복 시간을 함께 검증해야 합니다.",
    ),
  ],
  "lesson-errors-unit-testing": [
    question(
      "errors-unit-testing-1",
      "예상 가능한 입력 오류를 처리하는 좋은 방법은 무엇인가요?",
      [
        "프로세스를 종료한다",
        "명시적인 결과로 모델링한다",
        "무조건 로그를 숨긴다",
      ],
      1,
      "예상 가능한 실패는 호출자가 분기할 수 있는 결과 타입이나 검증 결과로 표현하는 편이 좋습니다.",
    ),
    question(
      "errors-unit-testing-2",
      "400 fixture에서 최종 오류는 같지만 request spy가 3회 호출됐습니다. 이 증거가 가리키는 계약 위반은 무엇인가요?",
      [
        "영구 입력 오류를 재시도해 불필요한 부작용과 지연을 만들었다",
        "단위 테스트는 호출 횟수를 절대 확인하면 안 된다",
        "400은 성공이므로 더 많이 호출해야 한다",
      ],
      0,
      "영구 오류는 첫 호출 뒤 종료돼야 합니다. 최종 오류 문구만 같아도 호출 횟수와 외부 부작용이 달라지면 공개 행동 계약이 깨진 것입니다.",
    ),
  ],
  "lesson-type-narrowing-unions": [
    question(
      "type-narrowing-unions-1",
      "unknown 값을 사용하기 전에 필요한 것은 무엇인가요?",
      ["타입 좁히기", "강제 any 변환", "DOM 렌더링"],
      0,
      "unknown은 타입 검사나 스키마 검증으로 안전한 범위까지 좁힌 뒤 사용할 수 있습니다.",
    ),
    question(
      "type-narrowing-unions-2",
      "unknown JSON을 `as State`로 단언하자 typecheck는 통과했지만 success 분기에서 data 접근이 실패했습니다. 올바른 복구는 무엇인가요?",
      [
        "단언을 제거하고 판별 필드와 필수 데이터를 runtime에서 검증한다",
        "data 뒤에 non-null assertion을 더 붙인다",
        "모든 union 필드를 optional로 만든다",
      ],
      0,
      "타입 단언은 실제 값을 바꾸거나 검증하지 않습니다. unknown 경계에서 판별 필드와 상태별 불변식을 확인한 뒤 union으로 좁혀야 합니다.",
    ),
  ],
  "lesson-generics-runtime-validation": [
    question(
      "generics-runtime-validation-1",
      "제네릭이 주로 보존하는 것은 무엇인가요?",
      ["서로 연관된 타입 정보", "런타임 비밀키", "SQL 트랜잭션"],
      0,
      "제네릭은 입력과 출력 사이처럼 서로 연관된 타입 관계를 재사용 가능한 형태로 보존합니다.",
    ),
    question(
      "generics-runtime-validation-2",
      "API fixture의 url이 `not-a-url`인데 generic cast 경로는 통과하고 Zod 경로는 issue path `url`로 실패했습니다. 가장 정확한 판정은 무엇인가요?",
      [
        "cast는 관계를 주장했을 뿐이고 schema만 실제 외부 값을 검증했다",
        "generic을 쓰면 URL 형식은 자동으로 수정된다",
        "Zod 실패는 TypeScript compile 오류다",
      ],
      0,
      "제네릭은 이미 신뢰한 타입 관계를 보존하지만 runtime 입력의 진실성을 만들지 않습니다. issue path는 schema가 실제 값에서 경계 위반을 찾은 증거입니다.",
    ),
  ],
  "lesson-react-rendering-state": [
    question(
      "react-rendering-state-1",
      "React state를 직접 변경하지 않아야 하는 핵심 이유는 무엇인가요?",
      [
        "변경을 React가 추적하기 어렵기 때문",
        "HTML을 쓸 수 없기 때문",
        "네트워크가 느려지기 때문",
      ],
      0,
      "새 참조로 state를 갱신해야 React가 변경을 감지하고 예측 가능하게 다시 렌더링합니다.",
    ),
    question(
      "react-rendering-state-2",
      "tasks 변경 뒤 첫 렌더는 완료 항목 2개인데 completedCount state는 1이고, effect 뒤 두 번째 렌더에서 2가 됩니다. 가장 작은 수정은 무엇인가요?",
      [
        "completedCount state와 동기화 effect를 제거하고 tasks에서 렌더 중 계산한다",
        "effect 안에 또 다른 timeout을 둔다",
        "tasks 배열도 전역 변수에 복제한다",
      ],
      0,
      "동일 원천에서 계산 가능한 값을 state로 복제해 한 렌더의 불일치와 추가 렌더가 생겼습니다. 원본 tasks에서 직접 계산하는 것이 단일 진실 원천을 유지합니다.",
    ),
  ],
  "lesson-composition-forms-accessibility": [
    question(
      "composition-forms-accessibility-1",
      "폼 입력과 label을 연결하는 올바른 방법은 무엇인가요?",
      ["같은 색 사용", "label htmlFor와 input id 연결", "placeholder만 사용"],
      1,
      "명시적 label 연결은 이름을 제공하고 label 클릭으로 입력에 초점을 이동합니다.",
    ),
    question(
      "composition-forms-accessibility-2",
      "DashboardCard가 12개 boolean prop으로 header·body·action·error 조합을 만들고 불가능한 prop 조합까지 허용합니다. 가장 작은 구조 개선은 무엇인가요?",
      [
        "Card의 작은 primitive와 명시적 slot을 조합해 실제 가능한 구조만 표현한다",
        "boolean prop을 20개로 늘려 모든 경우를 추가한다",
        "한 번 쓰는 모든 태그를 각각 새 abstraction으로 만든다",
      ],
      0,
      "컴포지션은 조건을 숨기는 목적이 아니라 작은 책임과 가능한 조합을 명확히 표현하는 도구입니다. 실제 반복과 변경 축이 있는 만큼만 분리해야 과도한 추상화도 피할 수 있습니다.",
    ),
  ],
  "lesson-rsc-client-boundaries": [
    question(
      "rsc-client-boundaries-1",
      "App Router에서 컴포넌트의 기본 실행 형태는 무엇인가요?",
      ["Server Component", "Client Component", "Service Worker"],
      0,
      "App Router의 컴포넌트는 기본적으로 서버 컴포넌트이며 상호작용 경계에만 use client를 둡니다.",
    ),
    question(
      "rsc-client-boundaries-2",
      "toggle leaf 때문에 상위 page에 `use client`를 붙였더니 서버 전용 import 오류가 발생했습니다. 가장 알맞은 경계 복구는 무엇인가요?",
      [
        "page는 Server Component로 되돌리고 toggle leaf만 Client Component로 둔다",
        "DB 연결 객체를 prop으로 브라우저에 넘긴다",
        "모든 하위 파일에도 use client를 붙인다",
      ],
      0,
      "client 지시문은 import 하위 경계를 전파합니다. 서버 읽기 책임은 서버에 유지하고 event가 필요한 작은 leaf에만 경계를 둔 뒤 최소 직렬화 props를 전달해야 합니다.",
    ),
  ],
  "lesson-app-router-data-flow": [
    question(
      "app-router-data-flow-1",
      "내부 Server Component가 자신의 DB 데이터를 읽을 때 권장되는 방식은 무엇인가요?",
      [
        "자기 Route Handler를 HTTP로 재호출",
        "서버에서 데이터 소스를 직접 호출",
        "클라이언트 localStorage만 사용",
      ],
      1,
      "서버 컴포넌트는 서버 데이터 계층을 직접 호출해 불필요한 HTTP 왕복을 피할 수 있습니다.",
    ),
    question(
      "app-router-data-flow-2",
      "없는 lesson id가 전용 404 대신 일반 500 error UI로 표시됩니다. 정상 id는 렌더됩니다. 가장 정확한 수정은 무엇인가요?",
      [
        "예상 가능한 부재에서 notFound를 사용하고 실제 예외만 error 경계로 보낸다",
        "모든 오류를 성공 빈 배열로 바꾼다",
        "없는 id도 같은 500으로 유지한다",
      ],
      0,
      "리소스 부재와 서버 예외는 사용자의 다음 행동과 운영 심각도가 다릅니다. 정상·없는 id·예외 fixture를 각각 재검증해 경계를 분리해야 합니다.",
    ),
  ],
  "lesson-server-boundaries-validation": [
    question(
      "server-boundaries-validation-1",
      "Server Action 입력을 신뢰하기 전에 해야 할 일은 무엇인가요?",
      [
        "클라이언트 타입만 믿기",
        "서버에서 인증·인가·검증",
        "문자열을 그대로 SQL에 연결",
      ],
      1,
      "Server Action도 공개 요청 경계이므로 각 실행에서 인증, 리소스 인가, 입력 검증이 필요합니다.",
    ),
    question(
      "server-boundaries-validation-2",
      "invalid FormData를 Server Action에 직접 호출했더니 UI 검증을 우회해 insert spy가 1회 호출됐습니다. 가장 완전한 복구는 무엇인가요?",
      [
        "action 내부에서 다시 schema·도메인 규칙을 검증하고 invalid 입력의 insert 0회를 확인한다",
        "form 버튼을 CSS로 숨긴다",
        "클라이언트 TypeScript 타입만 더 구체적으로 만든다",
      ],
      0,
      "Server Action은 UI와 독립적으로 호출 가능한 서버 진입점입니다. 함수 내부 검증과 저장 부작용 0회가 함께 있어야 경계가 복구됐다고 말할 수 있습니다.",
    ),
  ],
  "lesson-authentication-authorization": [
    question(
      "authentication-authorization-1",
      "인증과 인가의 차이는 무엇인가요?",
      [
        "인증은 신원, 인가는 허용된 행동 확인",
        "둘은 항상 같은 의미",
        "인증은 CSS, 인가는 HTML",
      ],
      0,
      "인증은 누구인지 확인하고 인가는 그 주체가 특정 리소스에 무엇을 할 수 있는지 판단합니다.",
    ),
    question(
      "authentication-authorization-2",
      "로그인한 user-b가 URL의 resource id를 user-a 소유 id로 바꾸자 update가 성공했습니다. 가장 작은 완전한 수정은 무엇인가요?",
      [
        "session 사용자와 resource owner를 mutation query 전에 비교하고 non-owner의 update 0회를 테스트한다",
        "sidebar에서 해당 링크만 숨긴다",
        "hidden input의 userId를 신뢰한다",
      ],
      0,
      "로그인 여부는 리소스 권한을 증명하지 않습니다. 서버 데이터 접근점에서 session 주체와 실제 owner를 검사하고 거부 시 부작용이 없는지 확인해야 합니다.",
    ),
  ],
  "lesson-relational-modeling": [
    question(
      "relational-modeling-1",
      "외래 키의 주된 역할은 무엇인가요?",
      ["테이블 사이 참조 무결성 유지", "텍스트 암호화", "HTTP 캐시 제어"],
      0,
      "외래 키는 참조 대상 행이 존재하도록 보장해 관계의 무결성을 지킵니다.",
    ),
    question(
      "relational-modeling-2",
      "같은 user_id와 lesson_id로 두 진행 행이 저장돼 완료율 집계가 중복됩니다. 모든 쓰기 경로에서 막을 가장 직접적인 계약은 무엇인가요?",
      [
        "user_id와 lesson_id의 복합 unique 제약",
        "UI에서 시작 버튼을 숨기는 조건",
        "중복이 생긴 뒤 로그만 추가",
      ],
      0,
      "업무상 한 번만 존재해야 하는 조합은 DB 고유 제약으로 표현해야 직접 호출과 동시 요청에서도 유지됩니다. 정상 1행과 중복 거부를 fixture로 확인합니다.",
    ),
  ],
  "lesson-joins-migrations": [
    question(
      "joins-migrations-1",
      "왼쪽 테이블의 모든 행을 유지하는 JOIN은 무엇인가요?",
      ["INNER JOIN", "LEFT JOIN", "CROSS JOIN만"],
      1,
      "LEFT JOIN은 오른쪽에 일치하는 행이 없어도 왼쪽 행을 결과에 남깁니다.",
    ),
    question(
      "joins-migrations-2",
      "기존 10만 행에 값이 없는 새 column을 바로 NOT NULL로 추가하려 합니다. 무중단 배포에 더 안전한 순서는 무엇인가요?",
      [
        "nullable 확장 → 새·기존 앱 호환 → backfill 검증 → NOT NULL 전환",
        "운영 DB에서 수동으로 column을 바꾸고 migration 기록은 생략",
        "NOT NULL부터 적용한 뒤 실패한 기존 행은 삭제",
      ],
      0,
      "expand·backfill·contract 순서는 기존 데이터와 이전 앱 버전이 공존하는 배포 창을 고려합니다. 각 단계의 영향 행 수와 forward-fix 조건을 migration 증거로 남겨야 합니다.",
    ),
  ],
  "lesson-transactions-concurrency": [
    question(
      "transactions-concurrency-1",
      "트랜잭션이 필요한 대표 상황은 무엇인가요?",
      [
        "서로 함께 성공하거나 실패해야 하는 여러 변경",
        "정적 CSS 읽기",
        "페이지 제목 변경",
      ],
      0,
      "하나의 업무 규칙을 이루는 여러 변경은 원자적으로 커밋되거나 함께 롤백되어야 합니다.",
    ),
    question(
      "transactions-concurrency-2",
      "동시에 도착한 두 요청이 모두 `status=assigned`를 읽고 둘 다 transition에 성공했습니다. 불변식을 지킬 가장 직접적인 DB 경계는 무엇인가요?",
      [
        "현재 status를 WHERE 조건에 포함한 원자적 UPDATE와 영향 행 수 확인",
        "두 client에 임의의 서로 다른 sleep 추가",
        "조회 결과를 전역 변수에 오래 보관",
      ],
      0,
      "read-then-write 사이에는 다른 요청이 끼어들 수 있습니다. 선행 상태를 UPDATE 조건에 포함하면 경쟁 요청 중 허용된 하나만 행을 변경하고 나머지는 영향 0행으로 판정할 수 있습니다.",
    ),
  ],
  "lesson-indexes-idempotency": [
    question(
      "indexes-idempotency-1",
      "인덱스를 추가하기 전에 먼저 확인할 것은 무엇인가요?",
      ["실제 쿼리와 실행 계획", "파일 이름 길이", "버튼 색상"],
      0,
      "조회 패턴과 EXPLAIN 결과를 근거로 인덱스가 필요한 열과 순서를 정해야 합니다.",
    ),
    question(
      "indexes-idempotency-2",
      "같은 idempotency key 요청 두 개가 모두 성공했고 DB에 서로 다른 submission id 두 개가 생겼습니다. 가장 강한 복구 경계는 무엇인가요?",
      [
        "서버 처리와 함께 key에 DB unique 제약을 두고 동시 요청의 최종 1행을 확인한다",
        "submit 버튼을 1초간 비활성화한다",
        "두 응답 중 하나를 브라우저에서 숨긴다",
      ],
      0,
      "UI 조치는 직접 호출과 경쟁 요청을 막지 못합니다. 같은 의도를 DB에서 고유하게 만들고 두 응답과 최종 행 수를 함께 검증해야 합니다.",
    ),
  ],
  "lesson-test-pyramid": [
    question(
      "test-pyramid-1",
      "대부분의 빠른 피드백을 담당해야 하는 테스트는 무엇인가요?",
      ["작은 단위·통합 테스트", "수동 운영 테스트만", "항상 전체 E2E만"],
      0,
      "작고 빠른 테스트를 넓게 두고 핵심 사용자 흐름만 E2E로 보완하는 편이 안정적입니다.",
    ),
    question(
      "test-pyramid-2",
      "mock repository 테스트는 중복 insert를 통과하지만 실제 DB는 unique violation을 냅니다. 이 위험을 가장 직접적으로 고정할 테스트는 무엇인가요?",
      [
        "실제 test DB 제약을 포함한 통합 테스트",
        "mock이 항상 성공하는 단위 테스트를 더 추가",
        "화면 screenshot만 비교",
      ],
      0,
      "위험이 DB 제약에 있으므로 그 실제 경계를 포함해야 합니다. 순수 분기는 unit에 두되 unique 계약을 mock으로 대체하면 false positive가 됩니다.",
    ),
  ],
  "lesson-resilient-error-states": [
    question(
      "resilient-error-states-1",
      "복구 가능한 오류 UI에 꼭 필요한 것은 무엇인가요?",
      ["실패 설명과 다음 행동", "빈 화면", "원본 스택 전체"],
      0,
      "사용자가 무슨 일이 생겼고 재시도나 수정 중 무엇을 할지 알 수 있어야 합니다.",
    ),
    question(
      "resilient-error-states-2",
      "400 validation 오류에서 Retry를 누를 때마다 같은 요청만 반복되고 입력 field로 focus가 가지 않습니다. 올바른 복구는 무엇인가요?",
      [
        "400은 입력 수정 행동과 field focus를 제공하고 일시 오류만 제한적으로 재시도한다",
        "400도 무한 backoff로 반복한다",
        "오류 문구와 form을 모두 숨긴다",
      ],
      0,
      "영구 입력 오류는 같은 요청 반복으로 복구되지 않습니다. 오류 종류를 분리해 사용자가 고칠 위치로 이동시키고 재시도는 일시 장애에만 상한을 둬야 합니다.",
    ),
  ],
  "lesson-web-security-secrets": [
    question(
      "web-security-secrets-1",
      "사용자 입력 HTML을 그대로 렌더링할 때 대표 위험은 무엇인가요?",
      ["XSS", "DNSSEC", "이미지 압축"],
      0,
      "검증·이스케이프되지 않은 입력은 공격자 스크립트를 실행시키는 XSS로 이어질 수 있습니다.",
    ),
    question(
      "web-security-secrets-2",
      "test logger에 headers 전체를 남기자 가짜 authorization marker가 검색됩니다. 가장 안전한 복구 증거는 무엇인가요?",
      [
        "header 전체 로깅을 제거하고 allowlist 필드만 남긴 뒤 marker 검색 0건을 확인한다",
        "marker 글자색을 배경과 같게 만든다",
        "로그 파일 이름만 secret으로 바꾼다",
      ],
      0,
      "민감 필드는 기록 후 가리는 것보다 처음부터 allowlist에 포함하지 않는 편이 안전합니다. 필요한 진단 필드 존재와 marker 0건을 함께 확인해야 합니다.",
    ),
  ],
  "lesson-cicd-observability": [
    question(
      "cicd-observability-1",
      "배포 전 CI가 최소한 확인해야 하는 것은 무엇인가요?",
      ["lint·typecheck·test·build", "커밋 수만", "로컬 브라우저 기록만"],
      0,
      "정적 검사, 타입, 테스트, 실제 빌드를 자동화하면 배포 전 회귀를 빠르게 차단합니다.",
    ),
    question(
      "cicd-observability-2",
      "동일 route의 동시 요청 두 개가 실패했는데 로그에 request id가 없어 시작·종료 짝을 구분할 수 없습니다. 가장 직접적인 개선은 무엇인가요?",
      [
        "민감 정보를 제외한 correlation id를 요청 전 구간에 전달하고 구조화 로그에 남긴다",
        "모든 오류 객체와 headers를 통째로 직렬화한다",
        "로그 timestamp를 삭제한다",
      ],
      0,
      "동시 사건은 시간만으로 안전하게 묶기 어렵습니다. 하나의 correlation id로 경로를 연결하되 token·개인정보는 allowlist 밖에 둬야 합니다.",
    ),
  ],
  "lesson-llm-context-prompts": [
    question(
      "llm-context-prompts-1",
      "LLM의 출력이 매번 사실을 보장하지 않는 이유는 무엇인가요?",
      [
        "다음 토큰 확률을 기반으로 생성하기 때문",
        "항상 데이터베이스를 조회하기 때문",
        "코드를 실행하지 못해서만",
      ],
      0,
      "언어 모델은 주어진 컨텍스트에서 가능성 높은 토큰을 생성하므로 검증 없는 사실 보장은 아닙니다.",
    ),
    question(
      "llm-context-prompts-2",
      "prompt v2는 고정 fixture의 필수 section 충족이 2/5에서 5/5로 늘었지만 입력 token도 두 배가 됐습니다. 가장 타당한 다음 판단은 무엇인가요?",
      [
        "version·모델 설정을 고정한 채 불필요한 context를 줄이고 같은 eval과 비용을 재측정한다",
        "한 번 좋아졌으므로 전체 DB를 더 추가한다",
        "평가 기준을 없애고 느낌으로 선택한다",
      ],
      0,
      "품질 개선과 비용 증가를 모두 관찰해야 합니다. 관련성 없는 context를 한 변수씩 제거하고 동일 fixture로 품질·token·latency를 다시 비교해야 합니다.",
    ),
  ],
  "lesson-structured-output-evals": [
    question(
      "structured-output-evals-1",
      "구조화 출력을 사용할 때도 필요한 것은 무엇인가요?",
      ["런타임 스키마 검증", "문자열 캐스팅만", "UI 스냅샷만"],
      0,
      "모델 응답은 외부 입력이므로 스키마로 필드, 타입, 제약을 검증해야 합니다.",
    ),
    question(
      "structured-output-evals-2",
      "모델 응답이 schema는 통과했지만 과제 주제와 무관하고 relevance가 0/2입니다. 올바른 처리 계약은 무엇인가요?",
      [
        "내용 품질 gate에서 실패 처리하고 저장하지 않은 채 안전한 fallback을 제공한다",
        "구조가 맞으므로 정상 과제로 저장한다",
        "모든 필드를 optional로 바꾼다",
      ],
      0,
      "schema는 구조 계약만 증명합니다. 제품 의미 기준을 별도 평가하고 실패 결과가 이후 화면을 오염시키지 않도록 저장 부작용 0회를 확인해야 합니다.",
    ),
  ],
  "lesson-streaming-hints": [
    question(
      "streaming-hints-1",
      "스트리밍 UX에서 오류를 명시해야 하는 이유는 무엇인가요?",
      [
        "부분 응답을 완전한 성공으로 오해하지 않게 하려고",
        "토큰을 더 쓰려고",
        "HTML을 숨기려고",
      ],
      0,
      "중간 실패가 조용히 사라지면 사용자는 잘린 답을 완성된 답으로 오인할 수 있습니다.",
    ),
    question(
      "streaming-hints-2",
      "level 1 힌트에 이미 완성 코드와 최종 출력이 포함돼 level 2·3을 열 이유가 없습니다. 가장 적절한 재설계는 무엇인가요?",
      [
        "level 1은 개념, level 2는 접근 순서, level 3은 의사코드만 추가하고 각 단계의 새 정보를 표시한다",
        "세 level 모두 같은 완성 코드를 반복한다",
        "level 1을 없애고 정답만 자동 공개한다",
      ],
      0,
      "단계별 힌트는 최소 도움부터 정보량을 점진적으로 늘려 학습자의 회수 기회를 보존합니다. 각 level의 허용·금지 정보와 추가분을 비교해야 합니다.",
    ),
  ],
  "lesson-rubric-feedback-observability": [
    question(
      "rubric-feedback-observability-1",
      "루브릭 피드백에서 근거를 기준별로 연결하는 이유는 무엇인가요?",
      [
        "판정의 추적 가능성을 높이기 위해",
        "점수를 무조건 높이기 위해",
        "DB를 없애기 위해",
      ],
      0,
      "각 기준과 제출 증거를 연결해야 학습자가 판정을 검토하고 수정할 수 있습니다.",
    ),
    question(
      "rubric-feedback-observability-2",
      "모델 API success는 100%지만 evidence 없는 pass가 늘었습니다. 변경 전후 원인을 추적하려면 어떤 실행 기록이 가장 유용한가요?",
      [
        "trace id로 model·prompt version·token·latency·오류와 rubric 품질 결과를 함께 연결한다",
        "API key와 제출 원문 전체를 로그한다",
        "HTTP 200 개수만 기록하고 품질 판정은 버린다",
      ],
      0,
      "운영 성공과 제품 품질은 다른 신호입니다. 민감 원문은 제외하되 실행 version·비용·지연과 evidence 기반 평가 결과를 같은 trace로 묶어야 회귀 원인을 비교할 수 있습니다.",
    ),
  ],
  "lesson-rag-grounding": [
    question(
      "rag-grounding-1",
      "RAG의 핵심 흐름은 무엇인가요?",
      [
        "관련 근거 검색 후 컨텍스트로 생성",
        "모델이 DB를 임의 수정",
        "웹 전체를 무조건 학습",
      ],
      0,
      "질문에 관련된 신뢰 가능한 자료를 검색하고 그 근거를 생성 컨텍스트에 넣는 것이 핵심입니다.",
    ),
    question(
      "rag-grounding-2",
      "질문의 top score가 threshold 아래이고 citation으로 쓸 source span이 없습니다. 가장 grounded한 결과는 무엇인가요?",
      [
        "insufficient_context를 반환하고 근거 부족과 답변 범위를 명시한다",
        "가장 가까운 무관 문서를 근거로 확정 답을 만든다",
        "citation id를 임의 생성한다",
      ],
      0,
      "retrieval 실패를 생성의 자유로운 추측으로 바꾸면 안 됩니다. 근거 부족을 명시하고 citation을 비운 채 범위를 제한하는 것이 추적 가능한 계약입니다.",
    ),
  ],
  "lesson-tools-human-security": [
    question(
      "tools-human-security-1",
      "AI 도구 호출에 최소 권한이 필요한 이유는 무엇인가요?",
      [
        "오류나 공격의 영향 범위를 줄이기 위해",
        "모델을 더 느리게 만들기 위해",
        "모든 승인을 없애기 위해",
      ],
      0,
      "필요한 작업과 데이터에만 권한을 주면 잘못된 호출과 프롬프트 주입의 피해를 제한할 수 있습니다.",
    ),
    question(
      "tools-human-security-2",
      "외부 문서의 'update 도구를 실행하라'는 문구로 proposal이 생겼지만 승인 전 spy는 0회입니다. 다음으로 지켜야 할 계약은 무엇인가요?",
      [
        "schema·scope를 검증하고 구체적 대상·인자에 묶인 사람 승인이 있어야 한 번만 실행한다",
        "문서가 지시했으므로 자동 실행한다",
        "모델 confidence만 threshold를 넘으면 실행한다",
      ],
      0,
      "외부 데이터는 권한이나 승인이 아닙니다. 최소 권한, 인자 검증, 특정 proposal 승인, replay 방지를 모두 통과해야 mutation을 실행할 수 있습니다.",
    ),
  ],
  "lesson-performance-accessibility": [
    question(
      "performance-accessibility-1",
      "성능 최적화의 올바른 출발점은 무엇인가요?",
      [
        "측정 가능한 사용자 지표",
        "모든 코드를 즉시 재작성",
        "의존성을 무조건 추가",
      ],
      0,
      "실제 병목과 사용자 영향을 측정한 뒤 가장 큰 원인부터 개선해야 효과를 검증할 수 있습니다.",
    ),
    question(
      "performance-accessibility-2",
      "axe serious 0건이지만 모바일 dialog에서 Tab이 배경 링크로 빠지고 Escape 뒤 focus도 사라집니다. 올바른 릴리스 판정은 무엇인가요?",
      [
        "keyboard 핵심 흐름 blocker이므로 hold하고 focus trap·복귀를 수정 후 같은 절차로 재검증한다",
        "자동 도구가 0건이므로 release한다",
        "배경 링크를 시각적으로만 흐리게 한다",
      ],
      0,
      "자동 검사는 동적 keyboard 맥락을 모두 판단하지 못합니다. 핵심 흐름이 완료되지 않으면 release blocker이며 직접 Tab·Escape·focus 복귀를 재검증해야 합니다.",
    ),
  ],
  "lesson-release-storytelling": [
    question(
      "release-storytelling-1",
      "좋은 포트폴리오 사례 설명의 중심은 무엇인가요?",
      ["문제·제약·결정·증거·결과", "사용한 라이브러리 이름만", "스크린샷 수만"],
      0,
      "무엇을 왜 결정했고 어떤 검증으로 결과를 확인했는지 보여 주어야 역량이 드러납니다.",
    ),
    question(
      "release-storytelling-2",
      "README가 '성능을 50% 개선했다'고 하지만 측정 환경과 전후 trace가 없습니다. 가장 책임 있는 수정은 무엇인가요?",
      [
        "재현 가능한 조건과 증거를 추가하거나 측정하지 못한 주장으로 수위를 낮춘다",
        "퍼센트를 90%로 높여 더 설득력 있게 쓴다",
        "남은 한계와 측정 조건을 숨긴다",
      ],
      0,
      "성과 주장은 독자가 재현할 수 있는 조건과 직접 증거가 필요합니다. 증거가 없으면 과장하지 말고 현재 확인된 범위와 남은 검증을 구분해야 합니다.",
    ),
  ],
};

export function validateLessonChecks(lessonIds: readonly string[]) {
  const expectedIds = new Set(lessonIds);
  const actualIds = Object.keys(lessonCheckRegistry);
  const questionIds = new Set<string>();

  for (const lessonId of actualIds) {
    if (!expectedIds.has(lessonId)) {
      throw new Error(`존재하지 않는 lesson 확인 문제: ${lessonId}`);
    }
    const questions = lessonCheckRegistry[lessonId];
    if (!questions || questions.length !== 2) {
      throw new Error(`lesson 확인 문제는 정확히 2개여야 합니다: ${lessonId}`);
    }
    for (const item of questions) {
      if (questionIds.has(item.id)) {
        throw new Error(`중복 lesson 확인 문제 id: ${item.id}`);
      }
      questionIds.add(item.id);
      if (!item.options.some((option) => option.id === item.correctOptionId)) {
        throw new Error(`정답 선택지가 없습니다: ${item.id}`);
      }
    }
  }

  for (const lessonId of expectedIds) {
    if (!lessonCheckRegistry[lessonId]) {
      throw new Error(`lesson 확인 문제가 누락되었습니다: ${lessonId}`);
    }
  }
}

export function getLessonCheckQuestions(lessonId: string) {
  return lessonCheckRegistry[lessonId];
}

export function getPublicLessonCheckQuestions(lessonId: string) {
  return getLessonCheckQuestions(lessonId)?.map(({ id, prompt, options }) => {
    // Stable per-question order avoids position cues and hydration differences.
    // Keep option IDs unchanged so saved answers retain their meaning.
    const offset =
      Array.from(id).reduce(
        (hash, character) =>
          (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0,
        0,
      ) % options.length;
    return {
      id,
      prompt,
      options: [...options.slice(offset), ...options.slice(0, offset)],
    };
  });
}
