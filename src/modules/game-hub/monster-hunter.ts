import type { GameReference } from "@/modules/game-hub/types";

export const MONSTER_HUNTER_CONTROLS: readonly { input: string; action: string }[] = [
  { input: "LMB", action: "마우스 왼쪽 클릭 · 기본 공격" },
  { input: "RMB", action: "마우스 오른쪽 클릭 · 무기별 특수 공격" },
  { input: "LMB+RMB", action: "두 공격 동시 입력 (+는 동시 입력, →는 순차 입력)" },
  { input: "R", action: "건랜스·한손검: 가드 / 쌍검: 귀인화 전환" },
  { input: "Space", action: "회피 · 스텝" },
  { input: "마우스 뒤쪽 측면 버튼 유지 (보통 M4)", action: "집중 모드 · 버튼 번호는 제품별로 확인" },
  { input: "왼쪽 Alt", action: "집중 모드 켜기 · 끄기" },
  { input: "집중 모드에서 왼쪽 Shift", action: "집중 약점 공격" },
  { input: "집중 모드 밖에서 왼쪽 Shift", action: "납도 · 달리기" },
  { input: "E", action: "아이템 사용 · 납도" },
  { input: "Ctrl", action: "아이템 선택 · 카메라 리셋" },
  { input: "앞쪽 측면 버튼 (설정 확인)", action: "좌우 동시 입력 단축키로 사용 가능 · ‘동시 누르기 액션’ 확인" },
];

const provenance = {
  sourceLabel: "몬헌 와일즈 무기별 종결 세팅",
  sourceUrl: "codex://threads/01a124e0-53ba-7b22-b07b-96de5fffb506",
  sourceDate: "2026-10-10",
};

const commonCautions = [
  "2026-10-10 대화에서 가져온 참고 세팅입니다. 현재 업데이트의 최신 메타로 재검증한 내용은 아닙니다.",
  "요청한 무기는 건랜스·한손검·쌍검입니다. 쌍검을 대검으로 해석하지 않습니다.",
  "호석은 드랍·감정 호석을 전제로 하며, 무기 슬롯과 방어구 슬롯을 구분해야 합니다. [숫자]는 장식주 크기입니다.",
  "무기에 붙는 시리즈·그룹 옵션까지 맞춰야 표의 세트 효과가 발동합니다. 무기 이름과 방어구만 같아서는 완성되지 않습니다.",
  "키보드·마우스 입력은 키를 바꾸지 않은 기본 설정 기준입니다. +는 동시 입력, →는 순차 입력입니다.",
];

const controlsSources = [
  { label: "기본 키 표", url: "https://primagames.com/tips/monster-hunter-wilds-complete-controls-pc-controller" },
  { label: "측면 버튼 설정 설명", url: "https://ossan-gamer.net/post-107236/" },
];

function importedNotes(advice: string, sources: GameReference["sources"]): string {
  return [
    `가져온 참고: ${provenance.sourceLabel} (${provenance.sourceDate})`,
    `원문: ${provenance.sourceUrl}`,
    ...commonCautions,
    "원문은 거극 아티어와 역전왕 알슈베르도 장비를 포함한 본편 구성으로 설명합니다. 현재 버전 적용 여부를 확인하고 사용하세요.",
    advice,
    "기본 조작: LMB 기본 공격 / RMB 특수 공격 / LMB+RMB 동시 입력 / R 가드(건랜스·한손검) 또는 귀인화(쌍검) / Space 회피·스텝 / E 아이템·납도 / Ctrl 아이템 선택·카메라 리셋.",
    "집중 모드: 뒤쪽 측면 버튼(보통 M4) 유지 또는 왼쪽 Alt 전환. 집중 모드 안에서 왼쪽 Shift는 집중 약점 공격, 밖에서는 납도·달리기입니다. 앞쪽 측면 버튼의 동시 입력 기능과 제품별 버튼 번호는 ‘동시 누르기 액션’ 설정을 확인하세요.",
    "원문 참고 링크:",
    ...sources.map((source) => `${source.label}: ${source.url}`),
  ].join("\n\n");
}

const gunlanceSources = [
  { label: "방어구 구성", url: "https://game8.jp/mhwilds/670772" },
  { label: "무기 강화 참고", url: "https://gamewith.jp/mhwilds/484932" },
  { label: "건랜스 기술·콤보", url: "https://gamewith.jp/mhwilds/461264" },
  { label: "장전·자원 설명", url: "https://wilds.redgauge.app/en/guides/weapons/gunlance/" },
  ...controlsSources,
];

const swordAndShieldSources = [
  { label: "완성 세팅", url: "https://gamewith.jp/mhwilds/484912" },
  { label: "한손검 메타 가이드", url: "https://docs.google.com/document/d/1AUrozQQ77v71PAN-HkXdCjHSzC4QM0zFlDmT6RhEZSM/edit" },
  { label: "메타 작성자의 키마 콤보 설명", url: "https://www.reddit.com/r/MonsterHunterMeta/comments/1wj5s5g/mh_wilds_tu456_sns_meta_sets_amendment_update_and/" },
  { label: "한손검 조작", url: "https://game8.jp/mhwilds/640273" },
  { label: "키마 백스텝·저스트 러시", url: "https://records0307.tistory.com/188" },
  ...controlsSources,
];

const dualBladesSources = [
  { label: "쌍검 완성 세팅", url: "https://gamewith.jp/mhwilds/484913" },
  { label: "장식주 한국어 명칭", url: "https://mhwilds.kiranico.com/ko/data/decorations" },
  { label: "쌍검 상태·게이지 설명", url: "https://gamewith.jp/mhwilds/461259" },
  { label: "쌍검 메타 가이드와 키마 입력", url: "https://docs.google.com/document/d/1X68k4cL2Lo9R4nqsbpTsFvA6Z74L1RafAteXKiWguxc/edit" },
  ...controlsSources,
];

export const MONSTER_HUNTER_REFERENCES: readonly GameReference[] = [
  {
    id: "gunlance", label: "건랜스 · 확산형 회복 참고 세팅",
    description: "가져온 참고 · 모아포격으로 용격 게이지를 채우고 용격포와 가속 재생을 활용하는 확산형 구성.",
    ...provenance, sources: gunlanceSources,
    cautions: [
      ...commonCautions,
      "통상형 풀버스트 중심 구성과 운용이 다릅니다. 용속성을 골라도 일반 포격이 용속성 공격으로 바뀌지는 않습니다.",
      "용격포에는 용격 게이지가 필요합니다. 가드 성능3은 가드 강화를 대신하지 않으므로 가드 불가 공격은 회피하세요.",
    ],
    record: {
      title: "건랜스 · 확산형 모아포격·용격포 + 회복 (가져온 참고)", status: "planned",
      fields: {
        version: "몬스터 헌터 와일즈 · 원문 2026-10-10 (현재 버전 재검증 전)",
        weapon: "건랜스",
        playstyle: "용속성 · 확산형 모아포격·용격포 + 회복. 포격으로 용격 게이지를 채우고 용격포로 큰 피해를 주며, 가속 재생으로 가드 중 받은 피해를 보충합니다. 통상형 풀버스트 중심과는 운용이 다릅니다.",
        charm: "감정 호석: 집중3 + 도전자1 / 무기[1] + 방어구[1]. 무기 슬롯 철벽주[1], 방어구 슬롯 가호주[1].\n타협: 집중3 대신 포술3이면 무기 포술주Ⅲ[3]을 집중주Ⅲ[3]으로 교체. 도전자1이 없으면 도전자4, 무기[1]이 없으면 가드 성능2.",
        augments: "용속성 / 생산 보너스: 기초 공격력 ×3\n속성 격화 → 확산형\n복원: 공격EX ×2 + 공격Ⅲ ×2 + 공격Ⅱ ×1\n시리즈: 흉조룡의 힘 / 그룹: 주인의 혼",
        skills: "포술3 · 포탄 장전2 · 집중3 · 공격적인 방어3 · 가드 성능3 · 연격5 · 도전자5\n회피 거리 UP1 · 귀마개2 · 정령의 가호2",
        setEffects: "연격 강화Ⅱ · 가속 재생Ⅰ · 근성【과감】. 무기 시리즈 ‘흉조룡의 힘’과 그룹 ‘주인의 혼’까지 맞춰야 합니다.",
      },
      tables: {
        equipment: [
          { slot: "무기", item: "전조의 프로페네시스", decorations: "증탄-철벽주[3], 포술주Ⅲ[3], 수세-철벽주[3]" },
          { slot: "머리", item: "호흉조룡헬름β · 한계 돌파", decorations: "도전주[3], 지속주[1]" },
          { slot: "몸통", item: "슈바르카메일γ", decorations: "도전주[3], 방음주[2]" },
          { slot: "팔", item: "호흉조룡암β · 한계 돌파", decorations: "자격주[3], 도약주[2]" },
          { slot: "허리", item: "고그코일α", decorations: "방음주[2], 지속주[1] ×2" },
          { slot: "다리", item: "슈바르카그리브γ", decorations: "도전주[3] ×2" },
          { slot: "호석", item: "집중3 + 도전자1 / 무기[1] + 방어구[1]", decorations: "무기: 철벽주[1] / 방어구: 가호주[1]" },
        ],
        combos: [
          { situation: "발도 중 · 평상시 주력", input: "RMB 길게 → 떼기 → R+RMB", result: "모아포격 → 퀵 리로드" },
          { situation: "발도 중 · 저스트 가드 반격 · 용격 게이지 필요", input: "공격에 맞춰 R → R+LMB+RMB", result: "저스트 가드 → 용격포" },
          { situation: "발도 중 · 긴 다운 · 용격 게이지 필요", input: "RMB → 방향키+LMB → LMB+RMB → LMB → R+LMB+RMB", result: "포격 → 이동 휘두르기 → 용항 풀버스트 → 연장 용항 풀버스트 → 용격포" },
          { situation: "상처가 있을 때 · 용격 게이지 필요", input: "집중 모드 → Shift로 상처 공격 → R+LMB+RMB", result: "집중 약점 공격 → 용격포" },
        ],
        goals: [],
      },
      notes: importedNotes([
        "발도 상태에서 RMB는 포격이며, 길게 누르면 모아포격입니다. R+RMB는 장전이고, 공격 직후 입력하면 퀵 리로드가 나갑니다.",
        "일반 리로드는 포탄과 용항을, 퀵 리로드는 포탄을 보충합니다.",
        "모아포격으로 게이지를 채우고, 저스트 가드나 상처 경직 뒤에 용격포를 넣는 흐름부터 연습하세요. 긴 풀버스트 콤보는 몬스터가 확실히 멈췄을 때 사용하세요.",
        "평소 가드를 계속 유지하기보다 공격 타이밍에 맞춰 저스트 가드를 성공시켜 공격적인 방어를 활용하세요.",
        "가드 성능3은 가드 강화를 대신하지 않습니다. 가드 불가 공격은 회피해야 합니다. 용속성을 골라도 일반 포격이 용속성 공격으로 바뀌지는 않습니다.",
      ].join("\n\n"), gunlanceSources),
    },
  },
  {
    id: "sword-and-shield", label: "한손검 · 마비 범용 참고 세팅",
    description: "가져온 참고 · 마비로 빈틈을 만들고 저스트 가드 반격과 짧은 공격을 이어가는 범용 구성.",
    ...provenance, sources: swordAndShieldSources,
    cautions: [
      ...commonCautions,
      "마비 범용 구성입니다. 몬스터별 최대 화력은 약점 속성에 맞춘 거극 아티어와 별도 방어구 구성이 필요합니다.",
      "공격 콤보는 방향키를 놓은 상태가 기본입니다. 방향키와 RMB를 함께 누르면 방패 공격 등으로 달라질 수 있습니다.",
    ],
    record: {
      title: "한손검 · 마비·가드 반격 범용 (가져온 참고)", status: "planned",
      fields: {
        version: "몬스터 헌터 와일즈 · 원문 2026-10-10 (현재 버전 재검증 전)",
        weapon: "한손검",
        playstyle: "마비 · 가드 반격 범용. 여러 몬스터를 상대로 한 벌을 계속 쓰기 위한 구성. 마비로 공격 기회를 만들고 저스트 가드로 공격적인 방어를 발동해 압박합니다.",
        charm: "감정 호석: 공격3 + 연격1 / 무기[1]. 공격주[1] 장착.\n타협: 공격3 + 약점 특효1 호석이면 동일 장식주 구성에서 연격3 · 약점 특효2. 무기[1]이 없으면 공격4 → 공격3.",
        augments: "마비 / 생산 보너스: 기초 공격력 ×3\n공격 격화\n복원: 공격EX ×2 + 공격Ⅲ ×1 + 회심EX ×1 + 예리도EX ×1\n시리즈: 흑식룡의 힘 / 그룹: 주인의 혼",
        skills: "공격4 · 슈퍼회심3 · 공격적인 방어3 · 명검3 · 장인2\n도전자5 · 연격4 · 혼신3 · 역습2 · 무아지경1 · 빨리 먹기3",
        setEffects: "흑식룡2 · 해룡2 · 동봉룡2 · 주인의 혼3. 무기 시리즈 ‘흑식룡의 힘’과 그룹 ‘주인의 혼’까지 맞춰야 합니다.",
      },
      tables: {
        equipment: [
          { slot: "무기", item: "파멸의 키리에 베르드", decorations: "명검-장인주[3], 수세-장인주[3], 초심주Ⅲ[3]" },
          { slot: "머리", item: "라기아헬름β", decorations: "연격주[3], 혼신주[2], 적응주[1]" },
          { slot: "몸통", item: "다하딜라메일γ", decorations: "역습주[2] ×2" },
          { slot: "팔", item: "라기아암β", decorations: "연격주[3]" },
          { slot: "허리", item: "다하딜라코일γ", decorations: "흡입주[1]" },
          { slot: "다리", item: "고어그리브β", decorations: "연격주[3], 흡입주[1] ×2" },
          { slot: "호석", item: "공격3 + 연격1 / 무기[1]", decorations: "무기: 공격주[1]" },
        ],
        combos: [
          { situation: "방향키를 놓은 상태 · 짧게 때리며 압박", input: "RMB → RMB → LMB+RMB 반복", result: "짧은 베기 루프" },
          { situation: "방향키를 놓은 상태 · 작은 빈틈", input: "RMB ×3 → LMB+RMB 짧게", result: "선풍 베기 마무리" },
          { situation: "방향키를 놓은 상태 · 중간 빈틈", input: "RMB ×3 → LMB+RMB 길게", result: "강화된 모아 베어내리기" },
          { situation: "방향키를 놓은 상태 · 긴 다운·마비", input: "RMB ×3 → LMB+RMB 짧게 → LMB+RMB 길게", result: "선풍 베기 → 모아 베어내리기" },
          { situation: "저스트 가드 성공", input: "LMB → LMB+RMB → 짧은 루프로 복귀", result: "반격 후 압박 유지" },
          { situation: "발도 중 · 위치 이동·회피", input: "R+LMB", result: "미끄러져 베기" },
          { situation: "공격 후", input: "캐릭터 기준 뒤 방향+RMB", result: "백스텝" },
          { situation: "백스텝 뒤 · 끝부분까지 맞힐 큰 틈", input: "LMB → 몸이 빛나는 타이밍에 맞춰 LMB를 이어 입력", result: "저스트 러시" },
          { situation: "발도 중 · 아이템 사용", input: "가드하면서 E", result: "납도 없이 아이템 사용" },
        ],
        goals: [],
      },
      notes: importedNotes([
        "아래 공격 콤보는 방향키를 놓은 상태가 기본입니다. 방향키를 누르며 RMB를 입력하면 방패 공격 등으로 달라질 수 있습니다.",
        "평상시에는 짧게 끊어 치고 마비·다운 때 선풍 베기와 모아 베어내리기까지 완주하세요. 모아 베어내리기는 연계 후에 쓰는 것이 핵심입니다.",
        "저스트 가드로 공격적인 방어 발동 → 약점에 짧은 공격 유지 → 마비 때 긴 콤보 흐름에 맞는 세팅입니다. 힘겨루기가 발생하면 동봉룡 세트 효과도 활용할 수 있습니다.",
        "미끄러져 베기 R+LMB로 위치를 바꾸며 공격·회피합니다. 백스텝은 공격 후 캐릭터 기준 뒤 방향+RMB. 백스텝 뒤 LMB로 저스트 러시를 시작하고 몸이 빛나는 타이밍에 LMB를 이어 입력하세요. 끝부분까지 맞힐 큰 틈에 사용합니다.",
        "가드하면서 E를 누르면 발도 중 아이템을 사용할 수 있어 회복 때마다 납도할 필요가 없습니다.",
        "이것은 마비 범용 구성입니다. 몬스터별 최대 화력은 약점 속성에 맞춘 거극 아티어와 별도 방어구 구성이 유리합니다.",
      ].join("\n\n"), swordAndShieldSources),
    },
  },
  {
    id: "dual-blades", label: "쌍검 · 5속성 공용 방어구 참고 세팅",
    description: "가져온 참고 · 불·물·번개·얼음·용 무기와 속성 장식주를 교체하는 공용 방어구 구성. 아래 장비 표는 용속성 예시입니다.",
    ...provenance, sources: dualBladesSources,
    cautions: [
      ...commonCautions,
      "불·물·번개·얼음·용 무기를 각각 준비하고 무기 속성과 첫 속성 장식주를 교체하는 구성입니다. 장비 표는 용속성 예시입니다.",
      "귀인화와 귀인강화는 별도 상태이며, 스태미나와 귀인 게이지도 별도 자원입니다.",
      "귀인연참Ⅰ → 난무Ⅱ → 난무Ⅲ 연계는 귀인화 해제 + 귀인강화 상태에서 게이지를 확보하고 시작해야 합니다.",
    ],
    record: {
      title: "쌍검 · 5속성 공용 방어구 (용속성 예시 · 가져온 참고)", status: "planned",
      fields: {
        version: "몬스터 헌터 와일즈 · 원문 2026-10-10 (현재 버전 재검증 전)",
        weapon: "쌍검",
        playstyle: "5속성 교체형 · 아래는 용속성 예시. 불·물·번개·얼음·용 무기를 각각 준비하고 공용 방어구에서 무기 속성과 속성 장식주만 교체합니다. 약점 속성에 맞춰 귀인화·귀인강화를 운용합니다.",
        charm: "감정 호석: 간파3 + 도전자1 / 방어구[1] 이상. 강주주[1] 장착.\n타협: 도전자1이 없으면 통격주[3] 하나를 도전주[3]로 교체해 도전자5 · 약점 특효4로 사용.",
        augments: "만들 속성의 부품 사용 / 생산 보너스: 기초 공격력 ×3\n속성 격화\n복원: 공격EX ×2 + 공격Ⅲ ×2 + 예리도EX ×1\n시리즈: 흑식룡의 힘 / 그룹: 주인의 혼",
        skills: "해당 속성 공격 강화3 · 슈퍼회심3 · 간파3 · 달인의 재주1 · 강화 지속1\n도전자5 · 약점 특효5 · 체술3 · 무아지경3 · 교격2 · 연격1 · 런너1",
        setEffects: "흑식룡2 · 거극룡2 · 주인의 혼3. 무기 시리즈 ‘흑식룡의 힘’과 그룹 ‘주인의 혼’까지 맞춰야 합니다.",
      },
      tables: {
        equipment: [
          { slot: "무기", item: "영결의 클라우클라이스 · 용속성 예시", decorations: "파룡-고양주[3], 초심주Ⅲ[3], 달예주[3]" },
          { slot: "머리", item: "퀸피어스α", decorations: "통격주[3], 체술주[1] ×2" },
          { slot: "몸통", item: "고그메일α", decorations: "통격주[3], 방음주[2]" },
          { slot: "팔", item: "슈바르카암γ", decorations: "체술주[1], 항광주[1]" },
          { slot: "허리", item: "다하딜라코일γ", decorations: "항광주[1]" },
          { slot: "다리", item: "고그그리브α", decorations: "통격주[3], 방음주[2], 항광주[1]" },
          { slot: "호석", item: "간파3 + 도전자1 / 방어구[1] 이상", decorations: "방어구: 강주주[1]" },
        ],
        combos: [
          { situation: "귀인화 중 · 게이지 충전", input: "LMB → LMB → LMB → RMB 반복", result: "기본 연격 → 귀인돌진연참" },
          { situation: "귀인화 해제 + 귀인강화 상태 · 게이지 확보", input: "LMB+RMB → R → LMB+RMB", result: "귀인연참Ⅰ → 난무Ⅱ → 난무Ⅲ (평소에는 난무Ⅱ에서 멈출 판단)" },
          { situation: "귀인화 중 · 긴 다운 · 게이지 확보", input: "LMB+RMB → LMB+RMB → LMB+RMB", result: "난무Ⅰ → Ⅱ → Ⅲ" },
          { situation: "귀인화 중 · 저스트 회피 성공", input: "공격에 맞춰 Space → LMB", result: "저스트 회피 → 스크류슬라이서" },
        ],
        goals: [],
      },
      notes: importedNotes([
        "5속성 교체표 — 첫 장식주만 교체: 불 화염-고양주[3] / 물 유수-고양주[3] / 번개 뇌광-고양주[3] / 얼음 빙결-고양주[3] / 용 파룡-고양주[3]. 한국어 장식주 명칭은 원문의 Kiranico 데이터 기준입니다.",
        "귀인화는 R로 켜며 스태미나를 지속 소비합니다. 귀인강화는 공격으로 귀인 게이지를 한 번 가득 채우면 확보하는 강화 상태이고, 귀인화를 해제해도 강화 기술을 사용할 수 있습니다.",
        "스태미나와 귀인 게이지는 별도 자원입니다. 귀인화 유지에는 스태미나, 난무·귀인연참 등에는 귀인 게이지가 사용됩니다.",
        "귀인화 해제 + 귀인강화 상태에서 게이지 확보 → LMB+RMB → R → LMB+RMB로 귀인연참Ⅰ → 난무Ⅱ → 난무Ⅲ을 연결합니다. 빠르게 큰 피해를 넣는 핵심 연계지만 평소에는 난무Ⅱ에서 멈출 판단이 필요하고, 난무Ⅲ은 다운·마비처럼 큰 틈에 연결하세요.",
        "실전 순서: 1. 몬스터 약점 속성 무기 장착 → 2. 귀인화 후 짧은 연격으로 귀인 게이지 충전 → 3. 스태미나가 바닥나기 전 귀인화를 해제하고 귀인강화 상태로 공격하며 회복 → 4. 빈틈에는 귀인연참Ⅰ → 난무Ⅱ, 큰 다운에는 난무Ⅲ까지 → 5. 공격에 맞춘 저스트 회피로 회피 강화와 교격 활용.",
        "난무 완주 횟수보다 맞는 속성으로 약점을 계속 때리고 회피할 스태미나를 남기는 것이 실제 사냥 속도에 더 큰 영향을 줍니다.",
      ].join("\n\n"), dualBladesSources),
    },
  },
];
