export type PageGuideStep = Readonly<{
  title: string;
  description: string;
}>;

export type PageGuideFlow = Readonly<{
  title: string;
  description: string;
  items: readonly [
    PageGuideStep & Readonly<{ badge: string }>,
    PageGuideStep & Readonly<{ badge: string }>,
    PageGuideStep & Readonly<{ badge: string }>,
  ];
  connectors: readonly [string, string];
}>;

export type PageGuideConfig = Readonly<{
  summary?: string;
  steps: readonly [PageGuideStep, PageGuideStep, PageGuideStep];
  flow?: PageGuideFlow;
  note?: string;
}>;

export const pageGuideKeys = [
  "today",
  "inbox",
  "tasks",
  "projects",
  "projectDetail",
  "calendar",
  "ledger",
  "ledgerRecurring",
  "ledgerCashflow",
  "knowledge",
  "knowledgeGame",
  "knowledgeDocument",
  "knowledgeCollection",
  "tools",
  "review",
  "settings",
] as const;

export type PageGuideKey = (typeof pageGuideKeys)[number];

const taskFlow = {
  title: "인박스·할 일·프로젝트는 이렇게 연결됩니다",
  description: "인박스와 할 일은 서로 다른 저장소가 아닙니다. 프로젝트도 복사본을 만들지 않고 같은 할 일에 선택 연결만 추가합니다.",
  items: [
    {
      title: "인박스",
      badge: "미정리 상태",
      description: "아직 상태와 실행 시점을 정하지 않은 할 일이 잠시 모이는 보기입니다.",
    },
    {
      title: "할 일",
      badge: "같은 항목",
      description: "상태를 진행·대기·언젠가로 바꾸면 인박스에서 빠져나오고, 같은 항목에 계획일·마감일을 더해 관리합니다.",
    },
    {
      title: "프로젝트",
      badge: "선택 연결",
      description: "여러 행동이 필요한 완료 결과에만 연결합니다. 단일 할 일은 프로젝트 없이 둬도 됩니다.",
    },
  ],
  connectors: ["정리", "필요하면 연결"],
} satisfies PageGuideFlow;

export const pageGuides = {
  today: {
    summary: "오늘 쓸 수 있는 시간과 에너지를 확인하고, 중요한 일을 배치한 뒤 하루를 정리합니다.",
    steps: [
      {
        title: "오늘의 용량 확인",
        description: "예정된 일정과 시간 블록, 작업 시간 합계를 함께 보며 오늘 감당할 수 있는 양을 확인하세요.",
      },
      {
        title: "작업과 빈 시간 배치",
        description: "우선순위에 따라 작업 순서를 정하고, 캘린더의 빈 시간에 필요한 작업을 배치하세요.",
      },
      {
        title: "하루 마감",
        description: "완료하지 못한 작업을 다시 계획하거나 정리하고 오늘의 진행 상황을 마무리하세요.",
      },
    ],
    note: "예상 시간이 없는 작업은 작업 시간 합계에서 제외됩니다.",
  },
  inbox: {
    summary: "인박스는 별도 메모함이 아니라 아직 정리하지 않은 할 일입니다. 수집한 뒤 같은 항목의 상태와 실행 조건을 결정합니다.",
    flow: taskFlow,
    steps: [
      {
        title: "빠르게 수집",
        description: "화면 우하단의 + 버튼으로 떠오른 일을 판단하지 말고 담으세요. 이때 같은 할 일이 '인박스' 상태로 만들어집니다.",
      },
      {
        title: "할 일로 정리",
        description: "항목 상세에서 지금 할 일, 대기, 언젠가 중 상태를 정하세요. 상태가 바뀌면 인박스에서는 사라지지만 할 일 자체는 유지됩니다.",
      },
      {
        title: "날짜와 프로젝트 결정",
        description: "실행할 날짜와 마감일을 구분해 넣고, 여러 행동이 필요한 결과에 속할 때만 프로젝트를 연결하세요. 여러 항목은 일괄 정리할 수 있습니다.",
      },
    ],
    note: "계획일은 '언제 할지', 마감일은 '언제까지 해야 하는지'입니다. 둘은 같은 날짜일 필요가 없습니다.",
  },
  tasks: {
    summary: "할 일 화면은 인박스에서 정리한 같은 항목들을 상태·날짜·프로젝트 기준으로 꺼내 보는 작업대입니다.",
    flow: taskFlow,
    steps: [
      {
        title: "상태로 실행 가능성 구분",
        description: "진행은 지금 할 수 있는 일, 대기는 다른 사람이나 조건을 기다리는 일, 언젠가는 당장 약속하지 않은 일로 사용하세요.",
      },
      {
        title: "보기와 날짜 사용",
        description: "오늘은 계획일이 오늘이거나 마감일이 오늘까지인 열린 할 일을 보여줍니다. 예정은 앞으로 계획한 날짜, 마감일은 별도의 최종 기한입니다.",
      },
      {
        title: "필요한 항목만 프로젝트에 연결",
        description: "한 번에 끝나는 일은 프로젝트 없이 완료해도 됩니다. 여러 다음 행동이 함께 하나의 결과를 만들 때 프로젝트를 연결하세요.",
      },
    ],
    note: "프로젝트에 연결해도 할 일이 다른 곳으로 이동하거나 복제되지 않습니다. 같은 할 일을 프로젝트 화면에서도 함께 보여줍니다.",
  },
  projects: {
    summary: "프로젝트는 할 일의 상위 폴더가 아니라, 여러 다음 행동이 필요한 '완료 가능한 결과'를 묶는 선택 단위입니다.",
    flow: taskFlow,
    steps: [
      {
        title: "완료 결과 만들기",
        description: "한 번의 행동으로 끝나지 않는 결과만 프로젝트로 만들고, 무엇이 되면 끝인지 완료 기준을 적으세요.",
      },
      {
        title: "같은 할 일 연결하기",
        description: "프로젝트 상세에서 다음 행동을 만들거나 기존 할 일 상세에서 프로젝트를 선택하세요. 두 경로 모두 같은 할 일을 연결합니다.",
      },
      {
        title: "진행률과 검토 관리",
        description: "연결된 할 일의 완료 수로 진행률이 계산됩니다. 열린 다음 행동이 있는지 확인하고 검토 주기와 프로젝트 상태를 갱신하세요.",
      },
    ],
    note: "프로젝트를 삭제해도 연결된 할 일은 삭제되지 않고 '프로젝트 없음'으로 남습니다.",
  },
  projectDetail: {
    summary: "프로젝트의 완료 기준, 다음 행동, 진행률과 검토 주기를 한곳에서 관리합니다.",
    flow: taskFlow,
    steps: [
      {
        title: "현재 상태 확인",
        description: "진행률과 열린 작업을 확인해 프로젝트가 어디까지 왔는지 파악하세요.",
      },
      {
        title: "다음 행동 실행",
        description: "프로젝트를 앞으로 움직일 구체적인 다음 행동을 추가하고 완료하세요.",
      },
      {
        title: "프로젝트 갱신",
        description: "속성을 저장하거나 검토 완료를 눌러 상태와 다음 검토 시점을 최신으로 유지하세요.",
      },
    ],
    note: "프로젝트를 삭제해도 작업은 유지되며 프로젝트 연결만 해제됩니다.",
  },
  calendar: {
    summary: "가족 일정과 Life OS 작업 블록을 한 시간축에서 계획하고 조정합니다.",
    steps: [
      {
        title: "보기와 필터 선택",
        description: "일·주·월 보기와 캘린더 필터를 선택해 필요한 일정 범위를 확인하세요.",
      },
      {
        title: "일정과 작업 배치",
        description: "새 일정을 만들거나 작업을 시간축으로 끌어 놓아 실행 시간을 확보하세요.",
      },
      {
        title: "시간 계획 조정",
        description: "일정과 시간 블록을 이동·수정하고, 필요하면 작업의 시간 블록을 해제하세요.",
      },
    ],
    note: "가족 일정은 분홍색, Life OS 블록은 보라색이며 변경 내용은 Google에 동기화됩니다.",
  },
  ledger: {
    summary: "거래를 정리하고 기간별 추이와 예산을 함께 확인합니다.",
    steps: [
      {
        title: "기준 기간 선택",
        description: "확인할 회계월과 분석 기간을 선택해 거래와 통계의 기준을 맞추세요.",
      },
      {
        title: "원장 정리",
        description: "거래를 검색·분류하고, 필요한 경우 파일 가져오기로 여러 내역을 추가하세요.",
      },
      {
        title: "추이와 예산 확인",
        description: "정리된 원장을 바탕으로 수입·지출 추이와 카테고리별 예산을 점검하세요.",
      },
    ],
    note: "파일 가져오기는 preview를 확인하기 전까지 DB를 변경하지 않습니다.",
  },
  ledgerRecurring: {
    summary: "반복 수입·지출과 대출 정보를 등록하고 종료·상환 상태를 관리합니다.",
    steps: [
      {
        title: "기능 탭 선택",
        description: "반복, 대출, 계산기 중 현재 관리하거나 확인할 탭을 선택하세요.",
      },
      {
        title: "항목 등록과 수정",
        description: "반복 내역 또는 대출 정보를 등록하고 조건이 바뀌면 기존 항목을 수정하세요.",
      },
      {
        title: "상태와 결과 확인",
        description: "반복 항목을 종료·재개하거나 대출 계산기와 상환 진행 결과를 확인하세요.",
      },
    ],
    note: "종료한 반복 항목은 언제든 다시 활성화할 수 있습니다.",
  },
  ledgerCashflow: {
    summary: "예정된 거래와 수기 계획을 합쳐 날짜별 가용 현금을 미리 확인합니다.",
    steps: [
      {
        title: "계산 기준 설정",
        description: "확인할 기간과 시작일의 기초 현금을 설정하세요.",
      },
      {
        title: "예정 항목 구성",
        description: "원장 일정을 포함하고 아직 원장에 없는 예정 수입·지출은 수기로 추가하세요.",
      },
      {
        title: "잔액 흐름 확인",
        description: "계산표와 잔액 달력을 보며 현금 잔액과 약정 잔액의 변화를 점검하세요.",
      },
    ],
    note: "신용카드 지출은 현금 잔액이 아니라 약정 잔액에 먼저 반영됩니다.",
  },
  knowledge: {
    summary: "Notion에서 가져온 문서와 컬렉션을 게임별로 검색하고 탐색합니다.",
    steps: [
      {
        title: "게임 공간 만들기",
        description: "관련 문서와 컬렉션을 묶어 볼 게임 공간을 먼저 만드세요.",
      },
      {
        title: "자료 찾기",
        description: "검색어와 게임·유형 필터를 조합해 원하는 자료를 찾으세요.",
      },
      {
        title: "Notion 자료 가져오기",
        description: "가져오기 preview를 확인한 뒤 확정하고 저장된 문서와 표를 탐색하세요.",
      },
    ],
    note: "Notion 원본을 수정하지 않는 단방향 가져오기입니다.",
  },
  knowledgeGame: {
    summary: "이 게임에 속한 문서와 컬렉션을 나누어 탐색합니다.",
    steps: [
      {
        title: "자료 유형 구분",
        description: "읽을 문서와 표로 탐색할 컬렉션을 구분해 목록을 확인하세요.",
      },
      {
        title: "원하는 자료 열기",
        description: "제목과 간단한 정보를 확인하고 필요한 문서 또는 컬렉션을 여세요.",
      },
      {
        title: "전체 지식 관리",
        description: "지식 홈으로 돌아가 전체 자료를 검색하거나 Notion 자료를 다시 가져오세요.",
      },
    ],
  },
  knowledgeDocument: {
    summary: "Notion에서 가져온 문서 본문을 읽고 원본으로 이동합니다.",
    steps: [
      {
        title: "문서 상태 확인",
        description: "상태 배지와 원본 갱신일을 확인해 저장된 자료의 기준 시점을 파악하세요.",
      },
      {
        title: "저장된 본문 읽기",
        description: "Life OS에 저장된 문서 본문을 읽고 필요한 내용을 확인하세요.",
      },
      {
        title: "목록 또는 원본 이동",
        description: "목록으로 돌아가 다른 자료를 찾거나 Notion 원본 링크를 여세요.",
      },
    ],
    note: "Life OS에서는 문서를 읽기 전용으로 제공합니다.",
  },
  knowledgeCollection: {
    summary: "Notion 데이터베이스 레코드를 검색·정렬해 표로 탐색합니다.",
    steps: [
      {
        title: "레코드 검색",
        description: "검색어를 입력해 제목과 값이 일치하는 레코드만 찾으세요.",
      },
      {
        title: "정렬 기준 설정",
        description: "원하는 속성과 오름차순·내림차순 방향을 선택해 레코드를 정렬하세요.",
      },
      {
        title: "표에서 값 비교",
        description: "행과 열을 따라 여러 레코드의 속성 값을 한눈에 비교하세요.",
      },
    ],
    note: "모바일에서는 표를 가로로 스크롤해 모든 속성을 볼 수 있습니다.",
  },
  tools: {
    summary: "독립 실행한 로컬 Toolbox를 새 탭에서 열어 이미지 작업을 처리합니다.",
    steps: [
      {
        title: "Toolbox 실행",
        description: "Toolbox 프로젝트에서 pnpm dev를 실행해 로컬 앱을 켜세요.",
      },
      {
        title: "새 탭에서 열기",
        description: "Toolbox 열기 버튼을 눌러 독립 로컬 앱으로 이동하세요.",
      },
      {
        title: "로컬에서 처리",
        description: "누끼, WebP 최적화와 형식 변환은 Toolbox 화면에서 진행하세요.",
      },
    ],
    note: "Life OS는 Toolbox의 연결 상태를 확인하거나 파일을 전송하지 않습니다.",
  },
  review: {
    summary: "정해진 순서대로 시스템을 점검해 다음 주에도 신뢰할 수 있는 상태로 만듭니다.",
    steps: [
      {
        title: "검토 단계 이동",
        description: "왼쪽의 검토 단계를 위에서부터 순서대로 선택하세요.",
      },
      {
        title: "대상 처리",
        description: "각 단계에 표시되는 인박스, 작업, 프로젝트와 언젠가 항목을 확인하고 정리하세요.",
      },
      {
        title: "프로젝트 검토 완료",
        description: "프로젝트별 상태와 다음 행동을 확인한 뒤 검토 완료를 저장하세요.",
      },
    ],
    note: "별도 리뷰 세션을 만들지 않고 현재 DB 상태를 기준으로 다음 대상을 계산합니다.",
  },
  settings: {
    summary: "캘린더·알림·시간대·화면·백업의 연결 상태와 설정을 관리합니다.",
    steps: [
      {
        title: "연결 상태 확인",
        description: "상단 상태 카드에서 캘린더, 알림과 백업에 해결할 문제가 있는지 확인하세요.",
      },
      {
        title: "환경 설정 조정",
        description: "캘린더·알림·시간대·테마를 현재 사용 환경에 맞게 조정하세요.",
      },
      {
        title: "백업과 복원",
        description: "백업을 실행하고 복원 preview를 확인한 뒤 필요한 시점의 데이터로 복원하세요.",
      },
    ],
    note: "TimeTree는 과거 기록을 열람하기 위한 용도로만 사용합니다.",
  },
} satisfies Record<PageGuideKey, PageGuideConfig>;
