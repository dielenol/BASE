/** Public reference material only. Never store account holdings or personal pull priorities here. */
export const ARKNIGHTS_RESEARCH_AS_OF = "2026-10-27";

export type ResearchSource = { label: string; url: string };
export type BannerReference = {
  id: string;
  title: string;
  window: string;
  certainty: "global-confirmed" | "cn-reference";
  operators: string[];
  acquisition: string;
  guarantee: string;
  planning: string;
  sources: ResearchSource[];
  exchange?: { contracts: number; operators: string[] }[];
  artwork?: { src: string; alt: string; width: number; height: number; caption: string };
};
const cn = (id: string, label = "중국 공식 공지"): ResearchSource => ({ label, url: `https://ak.hypergryph.com/news/${id}` });
const global = (id: string, label = "글로벌 공식 공지"): ResearchSource => ({ label, url: `https://arknights.global/news/${id}` });
const wiki = (page: string, label: string): ResearchSource => ({ label, url: `https://arknights.wiki.gg/wiki/${page}` });

export const ARKNIGHTS_BANNER_REFERENCES: BannerReference[] = [
  {
    id: "orienteering-2026-10", title: "지향 헤드헌팅", window: "글로벌 2026.10.28~11.11 · UTC-7", certainty: "global-confirmed",
    operators: ["레이즈 더 썬더브링어", "프라마닉스 더 프레리타", "티폰", "로고스", "쏜즈 더 로드스타", "페넌스"],
    acquisition: "6명 중 3명을 고정 선택. 나오는 6성은 선택한 3명뿐이며, 선택 후 변경할 수 없습니다.",
    guarantee: "6성 기본 확률 2% · 특정 1명은 6성 중 1/3. 특정 오퍼레이터 확정·300회 교환 없음.",
    planning: "한 명만 필요하면 중복 위험을 고려하세요. 6성 확률 보정은 목표 한 명의 획득 보장이 아닙니다. 한국 시작 시각은 한국 공지를 확인하세요.",
    sources: [global("4980")],
  },
  {
    id: "orchid-monster-hunter", title: "몬스터 헌터 · 염호룡 오키드", window: "한국 2026년 11월 예상", certainty: "cn-reference", operators: ["염호룡 오키드"],
    acquisition: "독립 콜라보 모집 · 일반/커널 모집에 편입되지 않는 6성입니다.",
    guarantee: "120회 이내 명함 보장. 중국 출석 보상은 전용 10연권 2장입니다.",
    planning: "중국과 같은 무료 20회를 모두 받으면 자가 재화 최대 100회. 한국 배포 조건과 콜라보 일정을 다시 확인하세요.",
    sources: [cn("0701.html")],
  },
  {
    id: "kirin-yato-rerun", title: "몬스터 헌터 복각 · 키린R 야토", window: "한국 2026년 11월 말~12월 예상", certainty: "cn-reference", operators: ["키린R 야토"],
    acquisition: "오키드와 별개인 콜라보 모집. 두 배너의 횟수는 합산하지 않습니다.",
    guarantee: "해당 배너 120회 이내 명함 보장 · 다른 모집으로 확률 보정이 이어지지 않습니다.",
    planning: "이미 보유했다면 신규 콜라보와 한정 목표에 남길 재화를 먼저 비교하세요. 복각 무료권은 한국 공지를 확인하세요.",
    sources: [cn("8588")],
  },
  {
    id: "aphrissa", title: "결정론적 혼돈 · 아프리사", window: "한국 2026년 12월 예상", certainty: "cn-reference", operators: ["아프리사"],
    acquisition: "통상 단독 픽업 · 픽업 6성이 전체 6성 출현의 50%입니다.",
    guarantee: "150회 연속 픽업 미획득 시, 이후 처음 나오는 6성이 픽업으로 확정됩니다. 150회째 즉시 지급이 아닙니다.",
    planning: "통상 편입 대상입니다. 한정 재화 계획과 비교하고, 횟수 이월 조건은 배너별 상세 공지를 확인하세요.",
    sources: [cn("9686")],
  },
  {
    id: "tragodia-rerun", title: "내려지지 않는 막 복각 · 트라고디아", window: "한국 2026년 12월~2027년 1월 예상", certainty: "cn-reference", operators: ["트라고디아"],
    acquisition: "통상 단독 픽업 복각입니다. 콜라보 한정 120회 규칙과 다릅니다.",
    guarantee: "150회 연속 픽업 미획득 이후 다음 6성 픽업 보장. 해당 배너의 상세 조건을 확인하세요.",
    planning: "복각과 신규 한정이 가깝게 배치될 수 있으므로 보유 여부와 남길 예산을 함께 확인하세요.",
    sources: [cn("5107")],
  },
  {
    id: "angelina-summer", title: "여름 한정 · 안젤리나 이격 / 섬피", window: "한국 2027년 1월 예상", certainty: "cn-reference", operators: ["안젤리나 이격 (予愿安洁莉娜)", "섬피 (珊比)"],
    acquisition: "신규 6성 둘이 6성 출현의 70%를 나눕니다. 안젤리나는 한정, 섬피는 통상 편입 대상입니다.",
    guarantee: "300회에서 안젤리나 추가 지급 1회 + 계약 300장 교환을 별도로 사용할 수 있습니다.",
    planning: "중국 무료 24회를 모두 쓰면 총 300회까지 자가 재화 276회. 다음 한정으로 횟수·계약은 이월되지 않습니다.",
    exchange: [{ contracts: 300, operators: ["안젤리나 이격", "섬피", "호시구마 더 브리처", "페페", "에이야퍄들라 더 크비트 아스카"] }, { contracts: 200, operators: ["가비알 디 인빈서블", "첸 더 홀룽데이"] }],
    sources: [cn("8571")],
  },
  {
    id: "makoto-persona", title: "페르소나3 Reload · 유키 마코토", window: "한국 2027년 2월 예상", certainty: "cn-reference", operators: ["유키 마코토 (结城理)"],
    acquisition: "독립 콜라보 모집 · 일반/커널 모집에 편입되지 않습니다.",
    guarantee: "120회 이내 명함 보장. 중국은 출석 20회 + 우편 10회, 전용 무료 총 30회입니다.",
    planning: "중국과 같은 무료권을 모두 수령·사용하면 자가 재화 최대 90회. 출석과 우편의 수령 기한을 각각 확인하세요.",
    sources: [cn("9681")],
  },
  {
    id: "clementia", title: "어제의 바다 · 클레멘티아", window: "한국 2027년 3월 전후 예상", certainty: "cn-reference", operators: ["클레멘티아 (克莱门莎)"],
    acquisition: "통상 단독 픽업 · 픽업 6성이 전체 6성 출현의 50%입니다.",
    guarantee: "150회 연속 픽업 미획득 시, 이후 처음 나오는 6성이 픽업으로 확정됩니다.",
    planning: "뒤따르는 주년 한정 교환 예산과 비교하세요. 성능 추천과 실제 필요 역할은 구분해 판단하는 편이 좋습니다.",
    sources: [cn("5101.html")],
  },
  {
    id: "talulah-cn-7-5", title: "중국 7.5주년 · 탈룰라 / 토스카", window: "한국 2027년 4월 전후 예상", certainty: "cn-reference", operators: ["탈룰라 (塔露拉)", "토스카 (冻河)"],
    artwork: { src: "/images/arknights/research/talulah-tosca-banner.jpg", alt: "토스카와 탈룰라가 등장하는 중국 7.5주년 공식 픽업 배너", width: 1560, height: 500, caption: "중국 공식 배너 · 왼쪽 토스카 / 오른쪽 탈룰라" },
    acquisition: "중국 일정은 2026.11.01~11.15. 한국 자체 7.5주년(2027년 여름)과 구분하세요. 신규 성능 평가는 출시 전입니다.",
    guarantee: "300회 탈룰라 추가 지급 + 별도 계약 교환. 계약 300장으로 은재 이격을 선택할 수 있습니다.",
    planning: "중국 무료 24회 조건이 같으면 자가 재화 276회. 탈룰라 추가 지급과 은재 교환을 함께 할 수 있지만 토스카까지 확정되지는 않습니다.",
    exchange: [{ contracts: 300, operators: ["탈룰라", "토스카", "은재 이격", "엑시아 더 뉴 커버넌트", "라플란드 더 데카덴차", "위셔델", "비르투오사", "뮤엘시스"] }, { contracts: 200, operators: ["텍사스 디 오메르토사", "스펙터 디 언체인드", "니어 더 래디언트 나이트", "스카디 더 커럽팅 하트", "로즈몬티스", "W"] }],
    sources: [cn("4916", "중국 공식 배너·교환 명단"), cn("0787", "중국 공식 7.5주년 안내")],
  },
];

export const ARKNIGHTS_MIXED_BANNER_REFERENCES = [
  { id: "joint-2026-winter", window: "2026년 12월 전후 예상", title: "연합작전", operators: "이네스 · 르무엔 · 내스티 · 오올헤약", source: cn("2816") },
  { id: "joint-2027-newyear", window: "2027년 1~2월 예상", title: "연합작전", operators: "불피스폴리아 · 첸 더 던스트릭 · 하루카 · 네크라스", source: cn("8571") },
  { id: "orienteering-2027-spring", window: "2027년 3월 전후 예상", title: "지향", operators: "Mon3tr · 프라마닉스 더 프레리타 · 벨로네 · 만트라 · 데겐블레허 · 블레이즈 디 이그나이팅 스파크 중 3명 선택", source: cn("1455") },
  { id: "cn75-special", window: "2027년 봄 예상", title: "특별 모집", operators: "Mon3tr · 블레이즈 디 이그나이팅 스파크 · 만트라 · 로고스 · 울피아누스 · 쏜즈 더 로드스타 · 데겐블레허 · 무에나 · 불피스폴리아 · 스테인리스", source: cn("0787") },
  { id: "joint-cn75", window: "2027년 봄 후반 예상", title: "연합작전", operators: "린 · 첸 더 던스트릭 · 클로저 · 리드 더 플레임 섀도우", source: cn("0787") },
];

export type GuideReference = { id: string; title: string; category: "daily" | "weekly" | "monthly" | "permanent" | "progression"; body: string; sources: ResearchSource[] };
export const ARKNIGHTS_GUIDE_REFERENCES: GuideReference[] = [
  { id: "daily", title: "매일 · 일일 임무와 기반시설", category: "daily", body: "일일 임무 합성옥 100개를 수령하세요. 기반시설 생산·무역 납품·피로 교대, 출석, 공개모집, 이성 소모를 함께 처리하면 됩니다. 기반시설과 공개모집은 생산 기능이므로 완료된 결과를 수령하고 다시 가동하세요.", sources: [wiki("Mission/Daily", "일일 임무 보상")] },
  { id: "weekly", title: "매주 · 기본 합성옥 최대 3,000개", category: "weekly", body: "일일 100×7 + 주간 임무 500 + 섬멸 최대 1,800 = 주 3,000개(5회분). 섬멸 한도 1,800은 별도 해금이 필요합니다. 초회 토벌 보상과 주간 반복 보상은 별개입니다.", sources: [wiki("Orundum", "합성옥 수급"), wiki("Annihilation", "섬멸작전")] },
  { id: "shop", title: "매월 1일 · 증명서 상점 확인", category: "monthly", body: "초록 증명서 1단계 합성옥 600개와 일반 헤드헌팅권, 빨간 증명서 모듈칩 재고를 확인하세요. 노란 증명서 모집권은 오퍼레이터 정가 교환과 비교해 선택하세요. 커널 모집권은 신규 한정에 쓸 일반 모집권과 따로 셉니다.", sources: [wiki("Certificate", "증명서·상점")] },
  { id: "sss", title: "매월 16일 · 보안파견", category: "monthly", body: "보안파견의 반복 보상 한도는 매월 16일에 초기화됩니다. 데이터 보충 조각 최대 60개·보충 기구 최대 24개를 확인하세요. 월 2회 초기화나 통합전략 월간 보상과 혼동하지 마세요.", sources: [wiki("Stationary_Security_Service/Rewards", "보안파견 보상"), wiki("Stationary_Security_Service/Missions", "보상 주기")] },
  { id: "first-clears", title: "상시 · 미완료 초회 보상 회수", category: "permanent", body: "메인·사이드 스토리의 미완료 초회 순오리지늄, 기록 복원 배포 보상부터 확인하세요. 이미 육성한 오퍼레이터의 패러독스는 초회 합성옥 200개를 줍니다. 상시 보상을 월말 마감 숙제로 잡을 필요는 없습니다.", sources: [wiki("Paradox_Simulation", "패러독스 보상"), wiki("Record_Restoration", "기록 복원")] },
  { id: "permanent-modes", title: "상시 · 통합전략과 생존연산", category: "permanent", body: "통합전략 테마의 누적 단계 보상과 생존연산의 진행 보상은 여유가 있을 때 회수하세요. 사막 이야기는 상시 콘텐츠이며, 글로벌 리런치 앵커는 10/28 개방 안내입니다. 기간 한정 출석·무료 모집과 우선순위를 구분하세요.", sources: [wiki("Integrated_Strategies", "통합전략"), wiki("Tales_Within_the_Sand", "사막 이야기"), global("4980")] },
  { id: "progression", title: "막힌 스테이지 · 목표 하나씩 육성", category: "progression", body: "실패 원인을 코스트·저지·생존·대공·화력·기믹으로 나누고, 그 역할을 맡는 보유 오퍼레이터 한 명의 스킬·정예·모듈 조건을 확인하세요. 공략에는 스킬 번호, 특화, 모듈, 배치 순서와 대체 가능 역할을 함께 남기면 재사용하기 쉽습니다.", sources: [wiki("Operator", "오퍼레이터 성장 시스템"), { label: "PRTS 스테이지 맵", url: "https://map.ark-nights.com/" }] },
  { id: "pull-budget", title: "모집 · 무료분과 자가 재화를 분리", category: "progression", body: "평균 횟수는 획득 보장이 아닙니다. 한정 300회 추가 지급·계약 교환과 콜라보 120회 규칙을 구분하세요. 무료 단차와 전용권은 기한 내 사용한 만큼만 세고, 다음 배너로 횟수나 계약이 넘어간다고 가정하지 마세요.", sources: [cn("4916", "한정 모집 규칙"), cn("8588", "콜라보 모집 규칙")] },
];

export type DeadlineReference = { id: string; title: string; deadline: string; body: string; sources: ResearchSource[] };
// KR times are the Korean notices' local server deadlines; global notices use UTC-7 and must not be converted into a KR-server schedule.
export const ARKNIGHTS_DEADLINE_REFERENCES: DeadlineReference[] = [
  { id: "ep17-free", title: "EP17 무료 모집·게시판·출석", deadline: "2026-10-28T04:00:00+09:00", body: "한국 10/28 03:59까지: 당일 무료 1회, 미사용 전용 10연권, 젤그라드 게시판, 기간 한정 출석을 게임 안에서 확인하세요. 한국 공식 공지의 마감을 우선하세요.", sources: [{ label: "한국 공식 이벤트 안내", url: "https://cafe.naver.com/arknightskor/1248218" }, global("4814", "글로벌 교차 확인 (UTC-7)")] },
  { id: "ep17-shop", title: "EP17 이벤트 상점", deadline: "2026-11-04T04:00:00+09:00", body: "한국 11/4 03:59까지 남은 이벤트 재화의 교환을 확인하세요. 기간 한정 파밍 종료와 상점 종료는 다른 일정입니다.", sources: [{ label: "한국 공식 이벤트 안내", url: "https://cafe.naver.com/arknightskor/1248218" }, global("4814", "글로벌 교차 확인 (UTC-7)")] },
  { id: "special-monthly", title: "무료 스페셜 먼슬리·테라 회고록", deadline: "2026-11-16T04:00:00+09:00", body: "한국 11/16 03:59까지: 무료 카드 합성옥 200개·회복제는 매일 수령하고, 테라 회고록 누적 출석·무료 6성 선택권을 확인하세요. 카드 보상은 최대 30회이며 놓친 일수는 쌓이지 않습니다. 유료 월정액과 따로 셉니다.", sources: [{ label: "한국 공식 보상 안내", url: "https://cafe.naver.com/arknightskor/1247909" }, global("4797", "글로벌 교차 확인 (UTC-7)")] },
];

export function activeArknightsDeadlines(now: number) {
  return ARKNIGHTS_DEADLINE_REFERENCES.filter((item) => Date.parse(item.deadline) > now);
}
