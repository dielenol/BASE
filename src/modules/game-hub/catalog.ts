import { GAME_KEYS, type GameKey, type GameProfile, type GameRecordInput, type GameTable } from "@/modules/game-hub/types";
import { withGameUtilities } from "@/modules/game-hub/utilities/catalog";

function goals(description: string): GameTable {
  return {
    key: "goals",
    label: "준비 목표",
    description,
    rowLabel: "목표",
    columns: [
      { key: "target", label: "필요한 준비", placeholder: "다음에 확보하거나 확인할 것" },
      { key: "state", label: "상태", options: ["필요", "완료"] },
    ],
  };
}

const BASE_GAME_PROFILES: readonly GameProfile[] = [
  {
    key: "monster-hunter",
    name: "몬스터 헌터",
    englishName: "Monster Hunter",
    category: "장비 · 콤보",
    description: "무기별 장비와 장식주, 호석 타협안, 실전 콤보를 함께 관리합니다.",
    recordLabel: "세팅",
    recordPlural: "세팅 목록",
    titlePlaceholder: "예: 와일즈 건랜스 확산형 회복 세팅",
    accent: "amber",
    fields: [
      { key: "version", label: "게임 · 업데이트", placeholder: "와일즈 / 업데이트 버전" },
      { key: "weapon", label: "무기 종류", placeholder: "건랜스, 한손검, 쌍검 등" },
      { key: "playstyle", label: "속성 · 운용", placeholder: "확산형 모아포격 / 마비 범용 등", multiline: true },
      { key: "charm", label: "호석 조건 · 타협안", placeholder: "스킬, 무기·방어구 슬롯을 구분해 기록", multiline: true },
      { key: "augments", label: "무기 생산 · 강화", placeholder: "속성, 생산 보너스, 격화, 복원, 시리즈·그룹", multiline: true },
      { key: "skills", label: "목표 스킬", placeholder: "스킬 이름과 레벨", multiline: true },
      { key: "setEffects", label: "세트 효과", placeholder: "시리즈·그룹 효과와 발동 조건", multiline: true },
    ],
    tables: [
      {
        key: "equipment", label: "장비 · 장식주", description: "부위별 장비와 장식주를 적고 호석 슬롯 종류를 확인하세요.", rowLabel: "장비",
        columns: [
          { key: "slot", label: "부위", options: ["무기", "머리", "몸통", "팔", "허리", "다리", "호석"] },
          { key: "item", label: "장비", placeholder: "장비 이름 · 강화 상태" },
          { key: "decorations", label: "장식주", placeholder: "장식주 이름[크기] ×개수" },
        ],
        initialRows: ["무기", "머리", "몸통", "팔", "허리", "다리", "호석"].map((slot) => ({ slot })),
      },
      {
        key: "combos", label: "상황별 콤보", description: "시작 상태와 필요한 자원을 함께 적으면 실전에서 입력을 재현하기 쉽습니다.", rowLabel: "콤보",
        columns: [
          { key: "situation", label: "시작 상태 · 상황", placeholder: "발도 중 / 다운 / 귀인강화 등" },
          { key: "input", label: "입력 순서", placeholder: "동시 입력 + / 순차 입력 →" },
          { key: "result", label: "결과 · 판단", placeholder: "발동 기술과 멈춰야 할 시점" },
        ],
      },
      goals("제작 재료, 호석, 강화 옵션, 연습할 콤보를 준비 목표로 남기세요."),
    ],
    primaryTable: "equipment", secondaryTable: "combos",
    tips: [
      "같은 무기 이름이어도 속성·강화·시리즈·그룹 옵션을 별도로 확인하세요.",
      "호석의 무기 슬롯과 방어구 슬롯을 구분하고, 구하지 못한 조건은 타협안에 적으세요.",
      "콤보에는 입력뿐 아니라 발도·귀인화 같은 시작 상태와 자원 조건을 함께 남기세요.",
    ],
  },
  {
    key: "arknights", name: "명일방주", englishName: "Arknights", category: "편성 · 배치",
    description: "스테이지별 오퍼레이터 편성과 배치 순서, 스킬 타이밍을 관리합니다.",
    recordLabel: "공략", recordPlural: "스테이지 공략", titlePlaceholder: "예: 이벤트 EX-8 강습 공략", accent: "cyan",
    fields: [
      { key: "stage", label: "스테이지", placeholder: "스테이지 번호 · 난이도" },
      { key: "server", label: "서버", placeholder: "한국 / 글로벌 / 중국 등" },
      { key: "objective", label: "클리어 목표", placeholder: "첫 클리어 / 자동 지휘 / 제한 편성 등", multiline: true },
      { key: "constraints", label: "제약 · 대체 조건", placeholder: "강습 조건, 금지 직군, 빌릴 오퍼레이터", multiline: true },
      { key: "version", label: "이벤트 · 버전", placeholder: "이벤트명 · 공략 확인 시점" },
    ],
    tables: [
      {
        key: "squad", label: "오퍼레이터 편성", description: "스킬·특화·모듈을 함께 기록해 공략과 내 육성 상태를 비교하세요.", rowLabel: "오퍼레이터",
        columns: [
          { key: "operator", label: "오퍼레이터", placeholder: "이름 · 정예 · 레벨" },
          { key: "skill", label: "선택 스킬", placeholder: "S1 / S2 / S3" },
          { key: "mastery", label: "스킬 레벨 · 특화", placeholder: "스킬 레벨 또는 M1~M3" },
          { key: "module", label: "모듈", placeholder: "종류 · 단계 / 미사용" },
        ],
      },
      {
        key: "deployment", label: "배치 · 스킬 타임라인", description: "좌표나 지형 이름, 방향, 배치·퇴각·스킬 조건을 순서대로 남기세요.", rowLabel: "배치 단계",
        columns: [
          { key: "order", label: "순서", placeholder: "1" },
          { key: "operator", label: "오퍼레이터", placeholder: "배치 / 퇴각할 대상" },
          { key: "position", label: "위치", placeholder: "맵 좌표 · 타일 설명" },
          { key: "direction", label: "방향", options: ["위", "오른쪽", "아래", "왼쪽", "해당 없음"] },
          { key: "timing", label: "타이밍 · 행동", placeholder: "코스트 / 처치 수 / 적 출현 / 스킬 사용" },
        ],
      },
      goals("필요한 정예화·특화·모듈과 대체 오퍼레이터 준비를 기록하세요."),
    ],
    primaryTable: "squad", secondaryTable: "deployment",
    tips: ["배치 위치는 다시 알아볼 수 있는 좌표나 타일 이름으로 기록하세요.", "영상 타임스탬프와 실제 게임의 코스트·처치 수 조건을 구분하세요.", "빌린 오퍼레이터와 대체 가능한 멤버를 제약 조건에 표시하세요."],
  },
  {
    key: "fate-grand-order", name: "페이트 그랜드 오더", englishName: "Fate/Grand Order", category: "파티 · 턴 설계",
    description: "주회와 고난도 파티의 서번트·예장 조건, 턴별 행동을 관리합니다.",
    recordLabel: "파티", recordPlural: "파티 목록", titlePlaceholder: "예: 이벤트 90++ 3턴 주회", accent: "blue",
    fields: [
      { key: "quest", label: "퀘스트 · 노드", placeholder: "이벤트 / 90++ / 고난도" },
      { key: "server", label: "서버", placeholder: "한국 / 일본 / 북미 등" },
      { key: "mode", label: "운용 방식", options: ["주회", "고난도", "스토리", "기타"] },
      { key: "mysticCode", label: "마술예장", placeholder: "이름 · 레벨" },
      { key: "enemy", label: "적 편성 · 성립 조건", placeholder: "웨이브별 HP, 상성, 카드·NP 조건", multiline: true },
    ],
    tables: [
      {
        key: "party", label: "서번트 · 예장 편성", description: "프런트·서포트·후열의 위치를 유지하며 보구와 스킬 조건을 기록하세요.", rowLabel: "서번트",
        columns: [
          { key: "position", label: "자리", placeholder: "프런트 / 서포트 / 후열" },
          { key: "servant", label: "서번트", placeholder: "이름 · 레벨 · 어펜드 조건" },
          { key: "np", label: "보구 레벨", placeholder: "보구 1~5" },
          { key: "skills", label: "스킬 레벨", placeholder: "10 / 10 / 10" },
          { key: "essence", label: "개념예장", placeholder: "이름 · 레벨 · 최대 해방 여부" },
        ],
        initialRows: ["프런트 1", "프런트 2", "프런트 3 · 서포트", "후열 1", "후열 2", "후열 3"].map((position) => ({ position })),
      },
      {
        key: "turns", label: "턴별 행동", description: "스킬 대상·오더 체인지·보구 순서와 부족한 NP 조건을 확인하세요.", rowLabel: "턴",
        columns: [
          { key: "turn", label: "턴 · 웨이브", placeholder: "1턴 / 1웨이브" },
          { key: "actions", label: "행동 순서", placeholder: "스킬 대상 → 보구 순서 → 카드" },
          { key: "conditions", label: "성립 조건", placeholder: "필요 NP / 카드 / 데미지 하한" },
        ],
        initialRows: [{ turn: "1" }, { turn: "2" }, { turn: "3" }],
      },
      goals("스킬·어펜드·보구·예장 레벨과 필요한 육성 재료를 기록하세요."),
    ],
    primaryTable: "party", secondaryTable: "turns",
    tips: ["서포트에서 빌리는 서번트와 예장의 필수 조건을 명시하세요.", "카드가 필요한 턴은 확정 주회와 구분해 성립 조건을 남기세요.", "예장 최대 해방 여부, 어펜드, 마술예장 레벨까지 기록하면 파티 재현이 쉬워집니다."],
  },
  {
    key: "limbus-company", name: "림버스 컴퍼니", englishName: "Limbus Company", category: "키워드 · 전투 설계",
    description: "키워드 덱의 인격·E.G.O 조합과 합·자원 운용을 관리합니다.",
    recordLabel: "덱", recordPlural: "덱 목록", titlePlaceholder: "예: 출혈 거울 던전 덱", accent: "red",
    fields: [
      { key: "keyword", label: "핵심 키워드", placeholder: "출혈 / 침잠 / 충전 등" },
      { key: "content", label: "대상 콘텐츠", placeholder: "거울 던전 / 스토리 / 거굴철 등" },
      { key: "version", label: "시즌 · 버전", placeholder: "시즌 / 콘텐츠 버전" },
      { key: "objective", label: "운용 목표", placeholder: "키워드 유지 / 특정 기믹 / 턴 수", multiline: true },
      { key: "constraints", label: "육성 · 편성 조건", placeholder: "동기화·해석 단계, 지원 패시브, 대체 인격", multiline: true },
    ],
    tables: [
      {
        key: "team", label: "수감자 · 인격 · E.G.O", description: "출전과 지원을 구분하고 인격·E.G.O의 역할과 육성 상태를 남기세요.", rowLabel: "수감자",
        columns: [
          { key: "sinner", label: "수감자", placeholder: "수감자 이름" },
          { key: "identity", label: "인격", placeholder: "이름 · 레벨 · 동기화" },
          { key: "ego", label: "E.G.O", placeholder: "이름 · 해석 단계" },
          { key: "role", label: "출전 · 지원 역할", placeholder: "합 담당 / 키워드 공급 / 지원 패시브" },
        ],
      },
      {
        key: "tactics", label: "기믹 · 합 · 자원 운용", description: "전투 시점별 행동과 사용할 자원·정신력 조건을 기록하세요.", rowLabel: "전술",
        columns: [
          { key: "timing", label: "턴 · 기믹", placeholder: "첫 턴 / 특정 패턴 / 부위 파괴 전" },
          { key: "actions", label: "행동 · 합 배정", placeholder: "담당 인격 → 대상 → 스킬 / E.G.O" },
          { key: "resources", label: "자원 · 정신력 조건", placeholder: "죄악 자원, 정신력, 키워드 수치" },
        ],
      },
      goals("인격 육성, E.G.O 해석, 조각·끈 준비와 운용 점검을 기록하세요."),
    ],
    primaryTable: "team", secondaryTable: "tactics",
    tips: ["출전 인격과 지원 패시브용 인격의 역할을 구분하세요.", "E.G.O 사용 전후의 자원과 정신력 조건을 전술에 남기세요.", "거울 던전 전용 기프트 조건은 다른 콘텐츠의 운용과 구분해 기록하세요."],
  },
  {
    key: "wuthering-waves", name: "명조", englishName: "Wuthering Waves", category: "에코 · 로테이션",
    description: "공명자별 무기·돌파·에코 세팅과 팀 로테이션을 관리합니다.",
    recordLabel: "빌드", recordPlural: "공명자 빌드", titlePlaceholder: "예: 주력 공명자 에코 · 팀 로테이션", accent: "teal",
    fields: [
      { key: "clientId", label: "빌드 식별자" },
      { key: "resonatorId", label: "공명자 식별자" },
      { key: "weaponId", label: "무기 식별자" },
      { key: "level", label: "현재 레벨", inputType: "number", min: 1, max: 90, initialValue: "1" },
      { key: "targetLevel", label: "목표 레벨", inputType: "number", min: 1, max: 90, initialValue: "90" },
      { key: "phase", label: "현재 돌파", inputType: "number", min: 0, max: 6, initialValue: "0" },
      { key: "targetPhase", label: "목표 돌파", inputType: "number", min: 0, max: 6, initialValue: "6" },
      { key: "weaponLevel", label: "무기 레벨", inputType: "number", min: 1, max: 90, initialValue: "1" },
      { key: "weaponRank", label: "무기 공명 단계", inputType: "number", min: 1, max: 5, initialValue: "1" },
      { key: "weaponPhase", label: "현재 무기 돌파", inputType: "number", min: 0, max: 6, initialValue: "0" },
      { key: "targetWeaponPhase", label: "목표 무기 돌파", inputType: "number", min: 0, max: 6, initialValue: "6" },
      { key: "resonator", label: "공명자", placeholder: "이름 · 레벨" },
      { key: "weapon", label: "무기", placeholder: "이름 · 레벨 · 공명 단계" },
      { key: "chain", label: "공명 체인", placeholder: "해금한 체인 단계" },
      { key: "version", label: "버전 · 확인 시점", placeholder: "게임 버전 / 세팅 점검일" },
      { key: "role", label: "팀 역할 · 목표", placeholder: "주력 딜러 / 서포터 / 목표 콘텐츠", multiline: true },
      { key: "team", label: "팀 구성", placeholder: "공명자별 역할과 변주·반주 연결", multiline: true },
      { key: "stats", label: "현재 · 목표 능력치", placeholder: "공격력, 치명타 확률·피해, 공명 효율: 현재 → 목표", multiline: true },
    ],
    tables: [
      {
        key: "equippedEchoes", label: "장착 에코", description: "비교 후보를 슬롯별로 연결합니다.", rowLabel: "장착 슬롯", maxRows: 5,
        columns: [{ key: "slot", label: "슬롯", inputType: "number", min: 1, max: 5 }, { key: "candidateId", label: "에코 후보 식별자" }],
      },
      {
        key: "trainingInventory", label: "육성 재료 보유량", description: "이 빌드에 배정한 재료 보유량을 기록합니다.", rowLabel: "재료", maxRows: 300,
        columns: [{ key: "itemId", label: "재료 식별자" }, { key: "owned", label: "보유량", inputType: "number", min: 0, max: 1_000_000_000, initialValue: "0" }],
      },
      {
        key: "skillTargets", label: "스킬 육성 목표", description: "현재와 목표 스킬 레벨을 기록합니다.", rowLabel: "스킬", maxRows: 20,
        columns: [{ key: "skillId", label: "스킬 식별자" }, { key: "current", label: "현재 레벨", inputType: "number", min: 1, max: 10, initialValue: "1" }, { key: "target", label: "목표 레벨", inputType: "number", min: 1, max: 10, initialValue: "10" }],
      },
      {
        key: "nodeTargets", label: "추가 능력 해금 목표", description: "현재 미해금인 추가 능력의 해금 목표를 기록합니다.", rowLabel: "추가 능력", maxRows: 20,
        columns: [{ key: "nodeId", label: "추가 능력 식별자" }],
      },
      {
        key: "teamMembers", label: "팀 공명자", description: "최대 세 명의 공명자와 역할을 기록합니다.", rowLabel: "팀원", maxRows: 3,
        columns: [{ key: "resonatorId", label: "공명자 식별자" }, { key: "role", label: "역할" }],
      },
      {
        key: "echoes", label: "에코 세팅", description: "각 슬롯의 에코·코스트·세트, 주 옵션과 부 옵션을 기록하세요.", rowLabel: "에코",
        columns: [
          { key: "slot", label: "슬롯", placeholder: "1 · 메인 / 2~5" },
          { key: "echo", label: "에코 · 코스트 · 세트", placeholder: "이름 / 코스트 / 소나타" },
          { key: "main", label: "주 옵션", placeholder: "옵션 이름 · 수치" },
          { key: "sub", label: "부 옵션", placeholder: "옵션 이름 · 수치" },
        ],
        initialRows: ["1 · 메인", "2", "3", "4", "5"].map((slot) => ({ slot })),
      },
      {
        key: "rotation", label: "팀 로테이션", description: "교대·변주·반주와 스킬 사용 순서를 공명자별로 남기세요.", rowLabel: "로테이션 단계",
        columns: [
          { key: "order", label: "순서", placeholder: "1" },
          { key: "actor", label: "공명자", placeholder: "행동할 공명자" },
          { key: "action", label: "행동 · 조건", placeholder: "에코 → 스킬 → 해방 → 교대 / 자원 조건" },
        ],
      },
      goals("에코 파밍, 무기·스킬 육성과 목표 옵션을 기록하세요."),
    ],
    primaryTable: "echoes", secondaryTable: "rotation",
    tips: ["주 옵션과 부 옵션의 실제 수치를 남기고 목표 수치와 비교하세요.", "로테이션에는 교대 순서와 필요한 협주·공명 에너지 조건을 함께 적으세요.", "무기 공명 단계와 공명 체인을 기록해 참고 빌드와 내 세팅의 차이를 확인하세요."],
  },
  {
    key: "rimworld", name: "림월드", englishName: "RimWorld", category: "모드 구성 · 로드 순서",
    description: "게임 버전과 DLC별 모드 구성을 저장하고 로드 순서와 변경 사항을 비교합니다.",
    recordLabel: "모드 구성", recordPlural: "모드 구성 목록", titlePlaceholder: "예: 1.6 편의성 모드 구성", accent: "green",
    fields: [
      { key: "version", label: "게임 버전", placeholder: "모드 구성에 맞는 게임 버전" },
      { key: "dlc", label: "사용 DLC", placeholder: "활성화한 DLC 목록" },
    ],
    tables: [
      {
        key: "mods", label: "모드 · 로드 순서", description: "모드 버전과 의존성·충돌·설정 메모를 로드 순서대로 남기세요.", rowLabel: "모드",
        columns: [
          { key: "name", label: "모드", placeholder: "이름 / Workshop ID" },
          { key: "version", label: "버전", placeholder: "모드 버전 · 지원 게임 버전" },
          { key: "order", label: "로드 순서", placeholder: "1" },
          { key: "notes", label: "의존성 · 설정", placeholder: "선행 모드 / 충돌 / 변경 설정" },
        ],
      },
    ],
    primaryTable: "mods",
    tips: ["모드 구성을 변경하기 전에 버전과 로드 순서를 저장해 두세요."],
  },
];

export const GAME_PROFILES: readonly GameProfile[] = BASE_GAME_PROFILES.map(withGameUtilities);

export function isGameKey(value: string): value is GameKey {
  return GAME_KEYS.some((key) => key === value);
}

export function getGameProfile(key: string): GameProfile | undefined {
  return GAME_PROFILES.find((profile) => profile.key === key);
}

export function createEmptyGameRecord(profile: GameProfile): GameRecordInput {
  return {
    title: "",
    status: "planned",
    fields: Object.fromEntries(profile.fields.map((field) => [field.key, field.initialValue ?? ""])),
    tables: Object.fromEntries(profile.tables.map((table) => [
      table.key,
      (table.initialRows ?? []).map((row) => Object.fromEntries(table.columns.map((column) => [column.key, row[column.key] ?? column.initialValue ?? ""]))),
    ])),
    notes: "",
  };
}
