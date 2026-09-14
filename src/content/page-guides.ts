export type PageGuideStep = Readonly<{
  title: string;
  description: string;
}>;

export type PageGuideFlowRole = PageGuideStep & Readonly<{ badge: string }>;

export type PageGuidePrinciple = PageGuideStep & Readonly<{ badge: string }>;

export type PageGuideFlow = Readonly<{
  title: string;
  description: string;
  roles: Readonly<{
    inbox: PageGuideFlowRole;
    tasks: PageGuideFlowRole;
    projects: PageGuideFlowRole;
    today: PageGuideFlowRole;
  }>;
  steps: readonly [PageGuideStep, PageGuideStep, PageGuideStep, PageGuideStep, PageGuideStep];
  example: PageGuideStep;
  note: string;
  usage: Readonly<{
    title: string;
    description: string;
    principles: readonly PageGuidePrinciple[];
    cautions: readonly PageGuideStep[];
    example: PageGuideStep;
  }>;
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
  "ledgerLoans",
  "ledgerCards",
  "ledgerCashflow",
  "knowledge",
  "games",
  "knowledgeGame",
  "knowledgeDocument",
  "knowledgeCollection",
  "tools",
  "review",
  "settings",
] as const;

export type PageGuideKey = (typeof pageGuideKeys)[number];

const taskSystemFlow = {
  title: "네 화면은 하나의 작업 시스템입니다",
  description: "화면마다 별도의 할 일을 만드는 것이 아니라, 같은 할 일을 수집·정리·묶기·실행 목적에 맞게 다시 보여줍니다.",
  roles: {
    inbox: {
      title: "인박스",
      badge: "수집",
      description: "떠오른 일을 판단 전에 붙잡아 두는 임시 대기열입니다.",
    },
    tasks: {
      title: "할 일",
      badge: "정리·원본",
      description: "모든 할 일의 상태·계획일·마감일·프로젝트 연결을 관리하는 작업대입니다.",
    },
    projects: {
      title: "프로젝트",
      badge: "선택 묶음",
      description: "여러 행동이 필요한 완료 결과만 묶고, 연결된 할 일 완료 수로 진행률을 보여줍니다.",
    },
    today: {
      title: "Today",
      badge: "오늘 실행",
      description: "계획일이 오늘이거나 마감일이 오늘까지인 미완료 할 일을 꺼내 실행합니다.",
    },
  },
  steps: [
    {
      title: "인박스에 일단 수집",
      description: "오른쪽 아래 + 버튼으로 떠오른 일을 빠르게 넣으세요. 아직 날짜나 프로젝트를 정하지 않아도 됩니다.",
    },
    {
      title: "할 일에서 의미를 결정",
      description: "진행·대기·언젠가 중 상태를 정하고, 실제로 할 계획일과 반드시 끝낼 마감일을 구분해 입력하세요.",
    },
    {
      title: "여러 행동이면 프로젝트에 연결",
      description: "한 번에 끝나지 않는 결과만 프로젝트로 만들고 관련 할 일을 연결하세요. 단일 할 일은 이 단계를 건너뜁니다.",
    },
    {
      title: "계획일로 Today에 올리기",
      description: "오늘 실행할 일은 계획일을 오늘로 잡으세요. 놓치지 않도록 마감일이 오늘까지인 열린 일도 Today에 함께 나타납니다.",
    },
    {
      title: "Today에서 완료하거나 재계획",
      description: "끝냈으면 완료하고, 못 끝냈으면 내일·특정일로 옮기거나 다시 판단할 항목은 인박스로 돌려보내세요.",
    },
  ],
  example: {
    title: "예시 · 여름휴가 준비",
    description: "인박스에 '숙소 알아보기'를 수집 → 할 일에서 진행 상태로 정리 → '여름휴가 준비' 프로젝트에 연결 → 계획일을 오늘로 지정 → Today에서 완료하면 프로젝트 진행률도 함께 올라갑니다.",
  },
  note: "Today와 프로젝트에 보이는 항목은 복사본이 아닙니다. 어느 화면에서 수정해도 같은 할 일의 상태·날짜·연결이 바뀝니다.",
  usage: {
    title: "날짜와 상태는 약속의 종류로 고릅니다",
    description: "마감일은 동기부여 장치가 아니라 신뢰해야 할 약속입니다. 모든 일에 날짜를 넣기보다, 무엇을 약속하는 필드인지 먼저 구분하세요.",
    principles: [
      {
        title: "마감일",
        badge: "반드시 언제까지",
        description: "외부 약속이나 실제 불이익 때문에 그날까지 끝내야 할 때만 사용하세요. 단순한 동기부여용 날짜는 마감일로 만들지 않습니다.",
      },
      {
        title: "계획일",
        badge: "언제 손댈지",
        description: "그날 실제로 실행할 생각인 일을 Today에 올릴 때 사용하세요. 끝내야 하는 최종 기한과는 다를 수 있습니다.",
      },
      {
        title: "검토 주기",
        badge: "언제 다시 판단할지",
        description: "장기 프로젝트의 상태와 다음 행동을 잊지 않고 점검하는 간격입니다. 직접 실행하는 날짜가 아니라 방향을 다시 확인하는 약속입니다.",
      },
      {
        title: "반복",
        badge: "같은 행동을 다시",
        description: "매일·매주처럼 같은 행동을 되풀이하고 각 회차를 따로 완료할 수 있을 때 사용하세요. 끝나지 않는 책임 자체를 반복 작업으로 만들지는 않습니다.",
      },
      {
        title: "언젠가",
        badge: "아직 착수 약속 없음",
        description: "하고 싶지만 지금 시작하겠다고 약속하지 않은 일에 사용하세요. 주간 리뷰에서 다시 보고, 시작하기로 정하면 진행으로 옮깁니다.",
      },
    ],
    cautions: [
      {
        title: "끝나지 않는 책임은 영역으로 두세요",
        description: "'Life-OS 운영·개선'처럼 완료를 선언할 수 없는 책임은 영역으로 두고, 그 안에 완료 가능한 프로젝트와 반복 행동을 만드세요.",
      },
      {
        title: "날짜 없는 진행 작업을 방치하지 마세요",
        description: "계획일과 마감일이 모두 없으면 Today와 예정에 자동으로 나타나지 않습니다. 검토할 프로젝트에 연결하거나 아직 약속 전이라면 언젠가로 두세요.",
      },
      {
        title: "반복 회차는 매번 끝낼 수 있게 적으세요",
        description: "'매일 Life-OS 개선하기'보다 '평일 30분 동안 개선 항목 1개 처리'처럼 한 회차의 완료 여부가 분명한 표현이 좋습니다.",
      },
      {
        title: "미뤄 적는 마감일은 신호를 흐립니다",
        description: "근거 없는 마감일이 계속 지연되면 Today와 알림을 믿기 어려워집니다. 놓친 실제 약속만 의식적으로 다시 협의하고 날짜를 바꾸세요.",
      },
    ],
    example: {
      title: "예시 · Life-OS 운영·개선",
      description: "지속 책임은 'Life-OS 운영·개선' 영역 → 끝나는 결과는 '반복 작업 UX 개선 배포' 프로젝트 → 계속할 행동은 '매주 개선 백로그 검토' 반복 → 오늘 할 일은 '이월 안내 문구 수정'에 계획일을 지정합니다.",
    },
  },
} satisfies PageGuideFlow;

export const pageGuides = {
  today: {
    summary: "Today는 별도 목록이 아니라 오늘 실행해야 하는 같은 할 일을 꺼내 보는 화면입니다.",
    flow: taskSystemFlow,
    steps: [
      {
        title: "Today에 들어오는 기준 확인",
        description: "계획일이 오늘이거나 마감일이 오늘까지인 미완료 할 일이 자동으로 모입니다. 여기에서 새 복사본을 만드는 것이 아닙니다.",
      },
      {
        title: "오늘의 용량과 순서 결정",
        description: "일정과 예상 작업 시간을 비교해 감당할 양만 남기고, 우선순위를 정해 캘린더 빈 시간에 배치하세요.",
      },
      {
        title: "완료 또는 재계획",
        description: "완료하면 연결된 프로젝트 진행률에도 반영됩니다. 남은 일은 내일·특정일·인박스 중 하나로 보내 하루를 닫으세요.",
      },
    ],
    note: "예상 시간이 없는 작업은 오늘의 작업 시간 합계에서 제외되므로, 실행량을 판단하려면 예상 시간을 입력하세요.",
  },
  inbox: {
    summary: "인박스는 별도 메모함이 아니라 아직 정리하지 않은 할 일입니다. 수집한 뒤 같은 항목의 상태와 실행 조건을 결정합니다.",
    flow: taskSystemFlow,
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
    flow: taskSystemFlow,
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
    flow: taskSystemFlow,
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
    flow: taskSystemFlow,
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
    summary: "고정 수입·지출의 발생일과 결제수단을 관리합니다.",
    steps: [
      {
        title: "고정 항목 등록",
        description: "매월 반복되는 수입·지출의 금액과 발생일을 등록하세요.",
      },
      {
        title: "현금·카드 구분",
        description: "카드별 월 지출에서 고정 항목을 여러 개 선택해 같은 카드로 연결하세요. 월 고정 예정액과 기록된 실제 사용액을 함께 확인할 수 있습니다.",
      },
      {
        title: "상태 관리",
        description: "더 이상 발생하지 않는 항목은 종료하고 필요할 때 다시 활성화하세요.",
      },
    ],
    note: "등록 카드가 연결되지 않은 기존 카드 항목은 항목별 결제일을 사용하고, 값이 없으면 기본 14일로 계산됩니다.",
  },
  ledgerLoans: {
    summary: "대출 납입 일정과 상환 진행을 고정 수입·지출과 분리해 관리합니다.",
    steps: [
      {
        title: "대출 등록",
        description: "대출 종류와 원금, 이율, 월 납입액, 납입일을 입력하세요.",
      },
      {
        title: "납입 계획 확인",
        description: "이번 달 원금·이자와 납입 완료 여부, 전체 상환율을 확인하세요.",
      },
      {
        title: "상환액 계산",
        description: "상환 계산기에서 방식별 첫 납입액과 총 이자를 비교하세요.",
      },
    ],
    note: "대출 납입은 선택한 현금·계좌·카드 수단에 따라 가용현금에 반영됩니다.",
  },
  ledgerCards: {
    summary: "동기화 내역과 고정 지출을 카드별로 연결하고 월 사용액·사용 목표·청구 주기를 확인합니다.",
    steps: [
      {
        title: "카드 등록",
        description: "혜택 가이드의 카드나 항목의 카드 선택에서 청구 마감일·결제일을 한 번 설정하세요. 다른 카드는 카드 등록으로 추가할 수 있습니다.",
      },
      {
        title: "동기화 번호·고정 항목 연결",
        description: "동기화 카드번호를 보유 카드에 연결하면 기존·향후 내역에 적용됩니다. 같은 카드로 결제하는 고정 항목도 선택해 한꺼번에 연결하세요.",
      },
      {
        title: "월별 사용 현황",
        description: "1일~말일의 고정 예정액과 확정 승인액을 구분해 확인하세요. 카드 수정에서 월 사용 목표를 설정하면 남은 금액도 표시됩니다.",
      },
    ],
    note: "원장 사용액은 카드사의 혜택 인정 실적과 다를 수 있습니다. 청구 주기를 수정하면 연결 항목의 미래 현금흐름도 바뀝니다.",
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
        description: "계산표와 달력에서 실제 보유현금과 카드 미결제액을 뺀 가용현금을 함께 점검하세요.",
      },
    ],
    note: "신용카드 지출은 사용일에 가용현금을 줄이고 결제일에 보유현금을 줄입니다.",
  },
  knowledge: {
    summary: "일반 메모와 모든 게임 페이지를 한곳에서 만들고 검색합니다.",
    steps: [
      {
        title: "일반 페이지 만들기",
        description: "게임에 속하지 않는 아이디어와 자료는 새 페이지로 바로 기록하세요.",
      },
      {
        title: "자료 찾기",
        description: "제목·본문 검색과 게임·문서 범위 필터를 조합해 원하는 페이지를 찾으세요.",
      },
      {
        title: "삭제 문서 관리",
        description: "필요 없는 페이지는 휴지통으로 옮기고, 실수로 삭제했다면 다시 복원하세요.",
      },
    ],
    note: "Life OS에 작성한 내용이 유일한 원본이며 변경 사항은 자동 저장됩니다.",
  },
  games: {
    summary: "게임별 메인 페이지와 하위 페이지를 갖는 노트북을 관리합니다.",
    steps: [
      {
        title: "게임 노트북 확인",
        description: "게임별 카드에서 커버·페이지 수·최근 수정일을 확인하세요.",
      },
      {
        title: "메인 페이지 편집",
        description: "게임을 열어 체크리스트·코드·표·파일이 포함된 메인 메모를 작성하세요.",
      },
      {
        title: "하위 페이지 구성",
        description: "페이지 트리에서 하위 페이지를 만들고 끌어서 순서를 정리하세요.",
      },
    ],
    note: "게임 이름과 메인 페이지 제목은 함께 변경되며 메인 페이지는 삭제할 수 없습니다.",
  },
  knowledgeGame: {
    summary: "이전 게임 지식 주소를 새 게임 노트북으로 연결합니다.",
    steps: [
      {
        title: "게임 노트북 열기",
        description: "이전 주소에서 현재 게임의 메인 페이지로 자동 이동합니다.",
      },
      {
        title: "페이지 트리 사용",
        description: "왼쪽 페이지 트리에서 메인 페이지와 하위 페이지를 오가세요.",
      },
      {
        title: "전체 검색",
        description: "지식 홈에서 이 게임을 포함한 모든 페이지를 검색하세요.",
      },
    ],
  },
  knowledgeDocument: {
    summary: "이전 문서 주소를 현재 편집 가능한 페이지로 연결합니다.",
    steps: [
      {
        title: "현재 주소로 이동",
        description: "일반 문서 또는 게임 문서의 현재 주소로 자동 이동합니다.",
      },
      {
        title: "본문 편집",
        description: "블록 편집기에서 텍스트·목록·표·코드·파일을 자유롭게 작성하세요.",
      },
      {
        title: "자동 저장 확인",
        description: "상단 저장 상태를 확인하고 오프라인 초안이 있으면 복구 여부를 선택하세요.",
      },
    ],
    note: "변경 사항은 750ms 뒤 순차적으로 자동 저장됩니다.",
  },
  knowledgeCollection: {
    summary: "아직 문서 표로 변환되지 않은 기존 컬렉션을 읽기 전용으로 확인합니다.",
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
    note: "마이그레이션을 적용하면 이 주소는 편집 가능한 표 블록 페이지로 연결됩니다.",
  },
  tools: {
    summary: "이 Mac의 로컬 Toolbox 모델을 연결해 Life OS 안에서 누끼를 만들고 검수합니다.",
    steps: [
      {
        title: "로컬 연결 확인",
        description: "연결 배지를 확인하고 Chrome이 요청하면 로컬 네트워크 액세스를 허용하세요.",
      },
      {
        title: "원본과 유형 선택",
        description: "이미지를 고르고 인물, 제품, 캐릭터 등 피사체에 맞는 유형을 선택하세요.",
      },
      {
        title: "네 배경에서 검수",
        description: "체커보드·흰색·검정 배경을 비교하고 필요할 때만 대체 모델을 한 번 실행하세요.",
      },
    ],
    note: "원본은 Vercel에 업로드되지 않고 브라우저에서 이 Mac의 127.0.0.1 Toolbox로만 전송됩니다.",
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
