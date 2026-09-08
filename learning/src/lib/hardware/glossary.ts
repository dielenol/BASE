import type { GlossarySource } from "@learning/lib/content/glossary";

import { hardwareSources } from "./glossary-sources";

export const hardwareGlossaryCategories = [
  "시스템 구조",
  "프로세서",
  "메모리",
  "저장장치",
  "메인보드와 버스",
  "그래픽",
  "전원",
  "열과 소음",
  "디스플레이 패널",
  "디스플레이 신호",
  "오디오 신호",
  "오디오 변환기와 공간",
  "주변기기와 인터페이스",
  "진단과 운영",
] as const;

export type HardwareGlossaryCategory =
  (typeof hardwareGlossaryCategories)[number];

/**
 * 번외 하드웨어 트랙 전용 용어집.
 * 공통 커리큘럼 용어집과 형태는 같지만 별도 배열이라 용어 회상 큐에 섞이지 않는다.
 */
export type HardwareGlossaryEntry = {
  readonly id: string;
  readonly term: string;
  readonly aliases: readonly string[];
  readonly category: HardwareGlossaryCategory;
  readonly definition: string;
  readonly whyItMatters: string;
  readonly lookFor: string;
  readonly example: string;
  readonly related: readonly string[];
  readonly sources: readonly GlossarySource[];
};

export const hardwareGlossaryEntries: readonly HardwareGlossaryEntry[] = [
  {
    id: "von-neumann",
    term: "폰노이만 구조",
    aliases: [
      "von Neumann architecture",
      "저장 프로그램 구조",
      "프로그램 내장 방식",
    ],
    category: "시스템 구조",
    definition:
      "명령어와 데이터를 같은 기억장치에 함께 저장하고, CPU가 그 기억장치에서 명령어를 하나씩 가져와 해독하고 실행하는 구조입니다. 프로그램이 회로가 아니라 메모리 내용이므로 하드웨어를 바꾸지 않고도 다른 일을 시킬 수 있습니다. 오늘날 PC의 기본 골격이 여기에 해당합니다.",
    whyItMatters:
      "CPU와 메모리가 하나의 통로를 공유하기 때문에 연산 성능만 올려도 그 통로가 따라오지 못하면 소용이 없습니다. CPU만 좋으면 빨라진다는 생각은 이 구조를 놓친 오해이고, 메모리 대역폭과 지연이 함께 개선돼야 실제 처리량이 늘어납니다.",
    lookFor:
      "메인보드 블록 다이어그램에서 CPU와 메모리 슬롯을 잇는 경로를 확인합니다. 작업 관리자 성능 탭에서 CPU 사용률은 낮은데 메모리 활동만 계속 높은 구간이 있는지 함께 봅니다.",
    example: "CPU ↔ 메모리 단일 경로 · 명령어와 데이터 공용",
    related: [
      "memory-hierarchy",
      "bottleneck",
      "abstraction-stack",
      "memory-bandwidth",
    ],
    sources: [hardwareSources.vonNeumann, hardwareSources.computerArchitecture],
  },
  {
    id: "abstraction-stack",
    term: "추상화 계층",
    aliases: ["abstraction layer", "계층 구조", "레이어링"],
    category: "시스템 구조",
    definition:
      "트랜지스터에서 논리 회로, 명령어 집합, 펌웨어, 운영체제, 응용 프로그램으로 이어지는 층마다 아래 층의 세부를 감추고 정해진 인터페이스만 노출하는 설계입니다. 각 층은 아래 층이 어떻게 구현됐는지 몰라도 동작합니다.",
    whyItMatters:
      "증상이 어느 층에서 생겼는지 정하지 않으면 엉뚱한 층을 바꾸게 됩니다. 화면이 안 나오면 그래픽카드부터 의심하기 쉽지만, 케이블 규격이나 드라이버, 펌웨어처럼 완전히 다른 층이 원인인 경우가 흔합니다.",
    lookFor:
      "장치 관리자와 시스템 리포트에서 하드웨어, 드라이버 버전, 펌웨어 버전이 각각 다른 항목으로 표시되는지 봅니다. UEFI 화면과 OS 화면 중 어디까지 정상인지 나눠서 확인합니다.",
    example: "하드웨어 → 펌웨어 → 드라이버 → OS → 앱",
    related: ["von-neumann", "firmware", "isa", "binary-search-diagnosis"],
    sources: [hardwareSources.computerArchitecture],
  },
  {
    id: "isa",
    term: "명령어 집합 구조(ISA)",
    aliases: ["ISA", "명령어 집합", "instruction set"],
    category: "시스템 구조",
    definition:
      "CPU가 이해하는 명령어의 종류와 형식, 레지스터 구성, 메모리 접근 방식을 규정한 하드웨어와 소프트웨어 사이의 계약입니다. 같은 ISA를 따르면 내부 회로 설계가 서로 달라도 같은 실행 파일이 그대로 동작합니다. 그래서 ISA는 세대를 잇는 호환성의 기준선이 됩니다.",
    whyItMatters:
      "성능이 좋은 CPU면 어떤 프로그램이든 돌아간다는 오해가 여기서 생깁니다. ISA 계열이 다르면 실행 파일이 아예 호환되지 않고, 같은 계열 안에서도 AVX 같은 확장을 지원하지 않으면 프로그램이 실행을 거부합니다.",
    lookFor:
      "CPU 스펙표의 명령어 집합 확장 항목과 시스템 정보의 시스템 종류 표기를 확인합니다. 설치하려는 프로그램의 요구 사항에 적힌 최소 아키텍처 표기와 대조해 봅니다.",
    example: "x86-64 · AVX2 지원 여부 표기",
    related: ["x86-vs-arm", "simd", "word-size", "abstraction-stack"],
    sources: [hardwareSources.instructionSet],
  },
  {
    id: "word-size",
    term: "워드와 비트 폭",
    aliases: ["워드 크기", "word size", "비트 폭"],
    category: "시스템 구조",
    definition:
      "CPU가 한 번에 다루는 기본 데이터 단위의 크기이며, 레지스터 폭과 주소 폭을 함께 정합니다. 64비트 CPU는 64비트 레지스터로 정수를 처리하고 32비트보다 훨씬 넓은 주소 공간을 가리킬 수 있습니다. 메모리 버스 폭과는 별개의 값입니다.",
    whyItMatters:
      "32비트 프로그램은 64비트 운영체제 위에서도 자기 주소 공간 한계를 넘지 못합니다. 메모리를 많이 꽂으면 모든 프로그램이 더 쓸 수 있다는 생각은 틀렸고, 프로그램 자체가 64비트로 빌드돼야 큰 메모리를 활용합니다.",
    lookFor:
      "시스템 정보의 시스템 종류와 작업 관리자 세부 정보 탭의 32비트 표시를 확인합니다. 프로그램 내려받기 페이지의 x64와 x86 구분도 결국 같은 값을 가리킵니다.",
    example: "64비트 운영 체제, x64 기반 프로세서",
    related: ["isa", "virtual-memory", "memory-bus-width", "x86-vs-arm"],
    sources: [
      hardwareSources.computerArchitecture,
      hardwareSources.instructionSet,
    ],
  },
  {
    id: "clock",
    term: "클럭",
    aliases: ["클럭 속도", "clock speed", "동작 주파수"],
    category: "시스템 구조",
    definition:
      "디지털 회로의 동작 시점을 맞추는 주기 신호이며, 1초당 주기 수를 Hz로 셉니다. 3GHz는 초당 30억 번의 주기를 뜻하고, 회로가 한 주기 안에 안정될 수 있어야 그 속도로 동작합니다. 클럭이 오르면 같은 작업이 더 짧은 시간에 끝납니다.",
    whyItMatters:
      "클럭이 높은 쪽이 항상 빠르다는 비교는 세대나 아키텍처가 다르면 성립하지 않습니다. 실제 속도는 클럭에 IPC를 곱한 값에 가깝고, 전력과 발열 한계 때문에 표기된 최대 클럭이 계속 유지되지도 않습니다.",
    lookFor:
      "스펙표의 기본 클럭과 최대 부스트 클럭을 나눠 봅니다. 작업 관리자 성능 탭이나 모니터링 도구에서 부하가 걸린 동안 실제 동작 클럭이 몇 GHz에 머무는지 확인합니다.",
    example: "기본 3.4GHz · 최대 부스트 5.6GHz",
    related: ["boost-clock", "ipc", "tdp", "thermal-throttling"],
    sources: [
      hardwareSources.dynamicFrequencyScaling,
      hardwareSources.computerArchitecture,
    ],
  },
  {
    id: "latency-vs-throughput",
    term: "지연과 처리량",
    aliases: [
      "latency와 throughput",
      "응답 시간과 처리량",
      "지연 시간과 대역폭",
    ],
    category: "시스템 구조",
    definition:
      "지연은 요청 하나가 시작해서 끝날 때까지 걸린 시간이고, 처리량은 단위 시간당 끝낸 일의 양입니다. 두 값은 서로 다른 축을 재는 지표라 한쪽이 좋아진다고 다른 쪽이 따라 좋아지지 않으며, 요청을 여러 개 겹쳐 처리량을 키우면 대기가 쌓여 개별 요청의 지연은 오히려 늘어날 수 있습니다. 같은 부품이라도 어느 쪽이 중요한지는 작업이 정합니다.",
    whyItMatters:
      "대역폭 숫자가 큰 부품으로 바꿨는데 체감이 그대로인 경우가 여기서 생깁니다. 게임 로딩이나 앱 실행처럼 작은 요청이 많은 작업은 처리량보다 지연이 지배하므로, 순차 읽기 속도만 보고 고르면 판단을 틀립니다.",
    lookFor:
      "저장장치 스펙표의 순차 속도와 4K 랜덤 IOPS 항목을 나눠 봅니다. 메모리 스펙표에서도 대역폭과 CAS 레이턴시가 서로 다른 항목으로 적혀 있는지 함께 확인합니다.",
    example: "순차 MB/s 표기와 4K 랜덤 지연은 별개 항목",
    related: [
      "bottleneck",
      "iops-queue-depth",
      "memory-bandwidth",
      "cas-latency",
    ],
    sources: [hardwareSources.computerArchitecture, hardwareSources.iops],
  },
  {
    id: "bottleneck",
    term: "병목",
    aliases: ["보틀넥", "bottleneck", "성능 제한 지점"],
    category: "시스템 구조",
    definition:
      "전체 처리 속도를 결정하는 가장 느린 구간을 뜻합니다. 여러 부품이 직렬로 이어진 경로에서는 다른 구간을 아무리 빠르게 해도 이 구간이 정한 상한을 넘지 못합니다. 병목의 위치는 작업 종류와 설정에 따라 옮겨 다닙니다.",
    whyItMatters:
      "CPU 병목이나 GPU 병목을 부품의 고정된 성질로 여기는 오해가 흔합니다. 같은 조합이라도 해상도를 올리면 GPU 쪽으로, 낮추면 CPU 쪽으로 병목이 이동하므로 실제 사용하는 해상도와 설정에서 측정해야 판단할 수 있습니다.",
    lookFor:
      "모니터링 도구로 같은 장면에서 CPU와 GPU 사용률을 동시에 기록합니다. GPU 사용률이 100%에 붙어 있는지, 아니면 특정 CPU 스레드가 먼저 포화되는지 비교합니다.",
    example: "같은 장면에서 GPU 사용률 99% · CPU 40%",
    related: [
      "amdahl-law",
      "latency-vs-throughput",
      "monitoring-tool",
      "one-percent-low",
    ],
    sources: [hardwareSources.computerArchitecture, hardwareSources.benchmark],
  },
  {
    id: "amdahl-law",
    term: "암달의 법칙",
    aliases: ["Amdahl's law", "암달 법칙", "암달의 한계"],
    category: "시스템 구조",
    definition:
      "전체 작업 중 병렬로 나눌 수 없는 부분이 남아 있으면, 코어를 아무리 늘려도 전체 속도 향상이 그 순차 부분이 정한 상한을 넘지 못한다는 관계입니다. 순차 비율이 클수록 상한은 빠르게 낮아지고, 코어를 더 늘려서 얻는 이득도 점점 줄어듭니다.",
    whyItMatters:
      "코어 수를 두 배로 늘리면 시간이 절반이 될 것이라는 기대가 여기서 깨집니다. 게임이나 일반 응용처럼 순차 구간이 큰 작업은 코어를 더 사는 것보다 단일 스레드 성능이 높은 쪽이 유리한 경우가 많습니다.",
    lookFor:
      "벤치마크 결과에서 단일 스레드 점수와 멀티 스레드 점수를 나눠 봅니다. 작업 관리자 성능 탭의 코어별 그래프에서 한두 코어만 높고 나머지가 놀고 있는지 확인합니다.",
    example: "순차 구간 20%면 속도 향상 상한은 5배",
    related: ["bottleneck", "smt", "hybrid-core", "workload-profile"],
    sources: [hardwareSources.amdahlLaw],
  },
  {
    id: "firmware",
    term: "펌웨어",
    aliases: ["firmware", "장치 내장 소프트웨어", "펌웨어 리비전"],
    category: "시스템 구조",
    definition:
      "장치 안의 비휘발성 메모리에 저장돼 그 하드웨어를 직접 제어하는 소프트웨어입니다. 메인보드의 UEFI, SSD 컨트롤러 펌웨어, 모니터 스케일러 펌웨어처럼 부품마다 따로 존재합니다. 운영체제보다 아래 층에서 동작하기 때문에 OS를 다시 설치해도 그대로 남습니다.",
    whyItMatters:
      "하드웨어 결함처럼 보이는 증상이 실제로는 펌웨어 문제인 경우가 많습니다. 새 CPU가 지원 목록에 있어도 메인보드 UEFI를 올리지 않으면 부팅되지 않으며, SSD의 간헐적 멈춤이나 모니터의 VRR 깜빡임도 펌웨어 갱신으로 풀리는 사례가 있습니다.",
    lookFor:
      "UEFI 첫 화면이나 시스템 정보의 BIOS 버전과 날짜 항목을 확인합니다. SSD는 제조사 도구의 펌웨어 버전 항목, 모니터는 OSD 메뉴의 정보 항목에서 봅니다.",
    example: "BIOS 버전/날짜 항목 · SSD 펌웨어 리비전",
    related: [
      "uefi-bios",
      "driver-firmware-update",
      "abstraction-stack",
      "post",
    ],
    sources: [hardwareSources.firmware, hardwareSources.uefi],
  },
  {
    id: "memory-hierarchy",
    term: "기억장치 계층",
    aliases: ["memory hierarchy", "저장 계층"],
    category: "시스템 구조",
    definition:
      "레지스터, 캐시, 메인 메모리, SSD, 외부 저장소 순으로 용량은 커지고 속도는 느려지는 계층 구조입니다. 위층은 아래층에서 자주 쓰는 일부만 담아 두고, 찾는 데이터가 없으면 아래층으로 내려가 가져옵니다. 위층에서 찾는 비율이 높을수록 아래층의 느린 속도가 덜 드러납니다.",
    whyItMatters:
      "층 사이 속도 차이를 몇 배 정도로 생각하면 튜닝 판단이 틀립니다. 캐시와 메인 메모리, 메인 메모리와 SSD 사이는 자릿수 단위로 벌어지므로, 메모리가 부족해 디스크로 넘어가는 순간이 부품 등급 차이보다 훨씬 큰 손실을 만듭니다.",
    lookFor:
      "작업 관리자 성능 탭에서 메모리 사용량과 커밋 크기, 디스크 활동을 함께 봅니다. CPU 스펙표의 L2와 L3 캐시 용량 항목도 같은 계층의 위층 크기를 알려 줍니다.",
    example: "레지스터 → L1/L2/L3 → DRAM → NVMe SSD",
    related: [
      "cache-hierarchy",
      "virtual-memory",
      "memory-locality",
      "latency-vs-throughput",
    ],
    sources: [hardwareSources.cpuCache, hardwareSources.computerArchitecture],
  },
  {
    id: "cpu-pipeline",
    term: "파이프라인",
    aliases: ["instruction pipeline", "명령어 파이프라인", "파이프라이닝"],
    category: "프로세서",
    definition:
      "명령어 처리를 인출, 해독, 실행, 기록 같은 단계로 쪼개고 각 단계를 서로 다른 명령어가 동시에 통과하게 만드는 기법입니다. 명령어 하나의 처리 시간 자체는 줄지 않지만 단위 시간당 완료되는 명령어 수가 늘어납니다.",
    whyItMatters:
      "단계 수가 많을수록 좋다는 오해가 흔합니다. 단계를 잘게 나누면 클럭은 올리기 쉬워지지만 분기 예측이 틀렸을 때 버려야 하는 작업이 함께 늘어나, 분기가 많은 코드에서는 회수 비용이 커져 오히려 손해가 됩니다.",
    lookFor:
      "리뷰의 아키텍처 분석 문단에서 파이프라인 깊이와 프런트엔드 폭 설명을 찾아봅니다. 실제 효과는 클럭을 같은 값으로 맞춰 비교한 세대 간 성능 그래프에서 확인합니다.",
    example: "인출 → 해독 → 실행 → 메모리 → 기록",
    related: [
      "superscalar",
      "out-of-order",
      "branch-prediction",
      "ipc",
      "clock",
    ],
    sources: [hardwareSources.instructionPipelining],
  },
  {
    id: "superscalar",
    term: "슈퍼스칼라",
    aliases: ["superscalar", "다중 발행", "실행 폭"],
    category: "프로세서",
    definition:
      "한 클럭 주기에 여러 명령어를 동시에 발행해 여러 실행 유닛에 나눠 처리하는 구조입니다. 정수 연산기, 부동소수점 연산기, 로드와 스토어 유닛이 나란히 배치돼 서로 의존하지 않는 명령어를 함께 처리합니다. 한 주기에 몇 개까지 발행할 수 있는지가 그 설계의 폭입니다.",
    whyItMatters:
      "코어 하나가 한 번에 명령어 하나만 처리한다고 생각하면 IPC가 1을 넘는 이유를 설명할 수 없습니다. 실행 유닛이 남아도 명령어끼리 결과를 기다리면 채울 수 없어서, 폭이 넓은 CPU일수록 코드 성격에 따른 성능 차이가 크게 벌어집니다.",
    lookFor:
      "아키텍처 분석 기사에서 디코드 폭과 실행 포트 구성 설명을 확인합니다. 체감 효과는 클럭을 같은 값으로 맞춘 조건에서 비교한 세대 간 IPC 그래프에서 격차로 나타납니다.",
    example: "디코드 폭과 정수·부동소수점 포트 수 표기",
    related: ["cpu-pipeline", "out-of-order", "ipc", "simd"],
    sources: [
      hardwareSources.instructionPipelining,
      hardwareSources.computerArchitecture,
    ],
  },
  {
    id: "out-of-order",
    term: "비순차 실행",
    aliases: ["out-of-order execution", "OoO"],
    category: "프로세서",
    definition:
      "프로그램에 적힌 순서와 상관없이 입력이 준비된 명령어부터 먼저 실행하고, 결과는 원래 순서대로 확정하는 방식입니다. 메모리 대기 같은 긴 지연 동안 뒤쪽의 독립적인 명령어를 앞당겨 실행 유닛을 놀리지 않게 합니다. 확정 순서는 지키므로 프로그램이 보는 결과는 그대로입니다.",
    whyItMatters:
      "메모리 지연이 그대로 실행 시간에 더해진다고 보면 캐시 미스의 실제 비용을 과대평가하게 됩니다. 반대로 재정렬 창이 감춰 줄 수 있는 지연에는 한계가 있어, 앞 결과를 계속 기다리는 의존 사슬이 긴 코드에서는 지연이 그대로 드러납니다.",
    lookFor:
      "아키텍처 분석 문단에서 재정렬 버퍼 크기와 스케줄러 항목 수 설명을 봅니다. 효과는 메모리 지연에 민감한 벤치마크와 순수 연산 벤치마크 사이의 점수 차이로 나타납니다.",
    example: "재정렬 버퍼 항목 수 · 로드/스토어 큐 깊이",
    related: ["cpu-pipeline", "branch-prediction", "cache-miss", "superscalar"],
    sources: [
      hardwareSources.instructionPipelining,
      hardwareSources.computerArchitecture,
    ],
  },
  {
    id: "branch-prediction",
    term: "분기 예측",
    aliases: ["branch prediction", "브랜치 예측", "분기 예측기"],
    category: "프로세서",
    definition:
      "조건 분기의 결과가 확정되기 전에 어느 쪽으로 갈지 예측해 그 경로의 명령어를 미리 파이프라인에 채우는 기법입니다. 과거 분기 이력을 담은 표로 예측하며, 틀리면 잘못 채운 명령어를 모두 버리고 다시 채웁니다. 이때 이미 진행하던 작업이 통째로 사라집니다.",
    whyItMatters:
      "예측 실패 비용을 모르면 조건이 불규칙한 코드에서 생기는 성능 저하를 설명할 수 없습니다. 예측 정확도는 보통 매우 높지만 실패 한 번의 손실이 파이프라인 깊이에 비례하므로, 실패가 조금만 늘어도 체감 성능이 눈에 띄게 떨어집니다.",
    lookFor:
      "아키텍처 분석의 분기 예측기 구조와 분기 목표 버퍼 용량 설명을 봅니다. 실제 영향은 분기가 많은 압축이나 인터프리터 계열 벤치마크의 세대 간 점수 차이로 나타납니다.",
    example: "예측 실패 시 파이프라인 전체 재충전",
    related: ["cpu-pipeline", "out-of-order", "ipc", "cache-miss"],
    sources: [
      hardwareSources.branchPredictor,
      hardwareSources.instructionPipelining,
    ],
  },
  {
    id: "cache-hierarchy",
    term: "캐시 계층",
    aliases: ["cache hierarchy", "L1/L2/L3 캐시", "CPU 캐시"],
    category: "프로세서",
    definition:
      "코어에 가까운 순으로 L1, L2, L3 캐시를 두어 자주 쓰는 데이터를 CPU 옆에 보관하는 구조입니다. 위층일수록 작고 빠르며, L1과 L2는 보통 코어마다 따로 두고 L3는 여러 코어가 함께 씁니다. 어느 층에서 데이터를 찾느냐에 따라 접근 시간이 크게 달라집니다.",
    whyItMatters:
      "캐시 용량이 크면 무조건 빠르다는 단순화는 위험합니다. 작업 데이터가 캐시에 들어가는 크기인지에 따라 효과가 갈려서, 이미 다 들어가는 작업은 용량을 늘려도 변화가 거의 없고 데이터가 훨씬 큰 작업은 메모리 대역폭이 결과를 정합니다.",
    lookFor:
      "CPU 스펙표의 L2 캐시와 L3 캐시 용량 항목을 각각 봅니다. 실제 시스템에서는 작업 관리자 성능 탭의 CPU 항목에 L1, L2, L3 크기가 함께 표시됩니다.",
    example: "L2 코어당 용량 · L3 공유 용량 별도 표기",
    related: [
      "cache-line",
      "cache-miss",
      "memory-hierarchy",
      "memory-locality",
    ],
    sources: [hardwareSources.cpuCache],
  },
  {
    id: "cache-line",
    term: "캐시 라인",
    aliases: ["cache line", "캐시 블록", "라인 크기"],
    category: "프로세서",
    definition:
      "캐시가 메모리와 데이터를 주고받는 최소 단위 블록입니다. 1바이트만 필요해도 그 바이트가 속한 라인 전체를 가져오며, 오늘날 x86과 ARM에서 흔히 쓰이는 크기는 64바이트입니다. 실제로 쓰는 값이 라인 안에 얼마나 모여 있는지가 효율을 좌우합니다.",
    whyItMatters:
      "데이터를 조금만 읽으면 비용도 조금이라는 생각은 틀립니다. 흩어진 위치를 건드리면 라인마다 새로 가져와야 해 같은 양을 읽어도 훨씬 느려지고, 여러 코어가 같은 라인의 서로 다른 값을 고칠 때는 무효화가 오가며 성능이 떨어집니다.",
    lookFor:
      "작업 관리자와 시스템 정보에는 용량만 나오므로 라인 크기는 CPU 제조사 문서에서 확인합니다. 접근 패턴이 라인을 낭비하는지는 프로파일러의 캐시 미스 카운터로 봅니다.",
    example: "캐시 라인 64바이트 · 연속 접근이 유리",
    related: [
      "cache-hierarchy",
      "cache-miss",
      "memory-locality",
      "memory-bandwidth",
    ],
    sources: [hardwareSources.cpuCache, hardwareSources.localityOfReference],
  },
  {
    id: "cache-miss",
    term: "캐시 미스",
    aliases: ["cache miss", "적중 실패", "미스율"],
    category: "프로세서",
    definition:
      "CPU가 찾는 데이터가 해당 캐시 층에 없어 아래층이나 메인 메모리까지 내려가 가져와야 하는 상황입니다. 처음 접근해서 생기는 미스, 용량이 모자라 밀려나서 생기는 미스, 매핑이 겹쳐 생기는 미스로 나뉩니다. 더 아래층까지 내려갈수록 대기 시간이 길어집니다.",
    whyItMatters:
      "CPU 사용률이 100%면 CPU가 계속 연산 중이라고 읽기 쉽지만, 상당 부분이 메모리를 기다리는 시간일 수 있습니다. 이런 상태에서는 클럭이 더 높은 CPU로 바꿔도 개선 폭이 작고 메모리 지연과 접근 패턴을 손봐야 효과가 납니다.",
    lookFor:
      "프로파일러나 성능 카운터 도구의 캐시 미스율과 메모리 대기 사이클 항목을 봅니다. 리뷰에서는 캐시 용량만 다른 모델끼리 비교한 게임 최소 프레임 그래프가 같은 신호를 보여 줍니다.",
    example: "L1 적중 대비 DRAM 접근은 수십 배 지연",
    related: [
      "cache-hierarchy",
      "cache-line",
      "memory-locality",
      "out-of-order",
    ],
    sources: [hardwareSources.cpuCache, hardwareSources.localityOfReference],
  },
  {
    id: "tlb",
    term: "TLB",
    aliases: ["변환 색인 버퍼", "translation lookaside buffer"],
    category: "프로세서",
    definition:
      "가상 주소를 물리 주소로 바꾸는 페이지 테이블 조회 결과를 담아 두는 전용 캐시입니다. 적중하면 한 번에 주소가 나오고, 실패하면 메모리에 있는 페이지 테이블을 여러 단계 따라가야 해서 추가 메모리 접근이 발생합니다.",
    whyItMatters:
      "메모리 접근 비용을 데이터 캐시만으로 설명하면 큰 데이터셋에서 생기는 저하를 놓칩니다. 데이터가 캐시에 있어도 주소 변환에 실패하면 지연이 붙으며, 큰 페이지를 쓰면 같은 용량을 더 적은 항목으로 덮어 실패가 줄어듭니다.",
    lookFor:
      "가상화나 데이터베이스 설정 화면의 큰 페이지 사용 옵션에서 이 개념이 드러납니다. 성능 카운터 도구의 TLB 미스 항목과 프로세스별 페이지 폴트 수를 함께 확인합니다.",
    example: "큰 페이지 사용 시 TLB 항목 소모 감소",
    related: [
      "virtual-memory",
      "cache-hierarchy",
      "cache-miss",
      "memory-hierarchy",
    ],
    sources: [
      hardwareSources.translationLookasideBuffer,
      hardwareSources.virtualMemory,
    ],
  },
  {
    id: "simd",
    term: "SIMD",
    aliases: ["벡터 명령어", "단일 명령 다중 데이터"],
    category: "프로세서",
    definition:
      "명령어 하나로 여러 데이터를 동시에 처리하는 방식입니다. 넓은 벡터 레지스터에 값을 여러 개 담아 같은 연산을 한 번에 적용하며, x86의 SSE와 AVX, ARM의 NEON과 SVE가 여기에 해당합니다. 벡터 폭이 넓을수록 한 명령어가 다루는 값의 개수가 늘어납니다.",
    whyItMatters:
      "코어 수만 보고 연산 성능을 비교하면 이 폭을 놓칩니다. 영상 인코딩, 이미지 처리, 추론 연산처럼 같은 계산을 대량 반복하는 작업은 SIMD 지원 여부와 벡터 폭에 따라 코어 수보다 큰 차이가 납니다.",
    lookFor:
      "CPU 스펙표의 명령어 집합 확장 항목에서 AVX2, AVX-512, NEON 지원 여부를 확인합니다. 소프트웨어 요구 사항에도 필요한 확장이 최소 조건으로 적혀 있습니다.",
    example: "AVX2 256비트 · AVX-512 512비트 벡터",
    related: ["isa", "superscalar", "x86-vs-arm", "workload-profile"],
    sources: [hardwareSources.simd],
  },
  {
    id: "smt",
    term: "동시 멀티스레딩(SMT)",
    aliases: ["SMT", "하이퍼스레딩", "논리 프로세서"],
    category: "프로세서",
    definition:
      "물리 코어 하나가 여러 스레드의 상태를 동시에 유지하면서, 한 스레드가 대기할 때 다른 스레드의 명령어로 실행 유닛을 채우는 기법입니다. 운영체제에는 코어 하나가 논리 프로세서 두 개로 보입니다. 코어가 늘어난 것이 아니라 한 코어를 더 촘촘히 쓰는 방식입니다.",
    whyItMatters:
      "논리 프로세서 수를 코어 수로 착각하면 성능을 두 배로 기대하게 됩니다. 실행 유닛과 캐시는 그대로 공유하므로 이득은 작업에 따라 제한적이고, 코어를 다 쓰지 못하는 작업에서는 경합 때문에 오히려 손해가 나기도 합니다.",
    lookFor:
      "작업 관리자 성능 탭에서 코어 수와 논리 프로세서 수가 각각 몇으로 표시되는지 나눠 봅니다. UEFI 설정의 SMT 또는 하이퍼스레딩 항목에서 켜고 끌 수 있습니다.",
    example: "코어 8 · 논리 프로세서 16",
    related: ["hybrid-core", "cpu-pipeline", "amdahl-law", "workload-profile"],
    sources: [hardwareSources.simultaneousMultithreading],
  },
  {
    id: "hybrid-core",
    term: "성능 코어와 효율 코어",
    aliases: ["P코어와 E코어", "하이브리드 코어", "big.LITTLE"],
    category: "프로세서",
    definition:
      "한 CPU 안에 큰 성능 코어와 작고 전력 효율이 높은 효율 코어를 함께 넣은 구성입니다. 운영체제 스케줄러가 하드웨어 힌트를 받아 지연에 민감한 작업은 성능 코어로, 배경 작업은 효율 코어로 보냅니다. 두 종류는 같은 CPU 안에서 서로 다른 사양을 가집니다.",
    whyItMatters:
      "총 코어 수만 더해서 비교하면 성능을 잘못 예측합니다. 효율 코어는 성능 코어보다 클럭과 IPC가 낮고 일부 구현은 SMT나 특정 명령어 확장을 지원하지 않아, 단일 스레드 반응성은 성능 코어 쪽 사양이 결정합니다.",
    lookFor:
      "CPU 스펙표의 성능 코어 수와 효율 코어 수, 각각의 최대 클럭 항목을 나눠 봅니다. 작업 관리자 성능 탭의 코어별 그래프에서 부하가 어느 그룹에 실리는지 확인합니다.",
    example: "성능 코어 8 + 효율 코어 16 · 스레드 수 별도",
    related: ["smt", "ipc", "boost-clock", "tdp", "x86-vs-arm"],
    sources: [hardwareSources.computerArchitecture, hardwareSources.x86],
  },
  {
    id: "ipc",
    term: "IPC",
    aliases: ["instructions per cycle", "클럭당 명령어 수"],
    category: "프로세서",
    definition:
      "CPU가 한 클럭 주기에 완료하는 평균 명령어 수입니다. 파이프라인 폭, 분기 예측 정확도, 캐시 적중률이 함께 정하며, 같은 코드라도 데이터 접근 패턴이 달라지면 값이 달라집니다. 클럭이 같아도 IPC가 높으면 같은 시간에 더 많은 일을 끝냅니다.",
    whyItMatters:
      "클럭이 같은데 새 세대가 더 빠른 이유가 바로 IPC 차이입니다. 다만 IPC는 코드마다 다른 값이라 하나의 대표 숫자로 CPU를 줄 세울 수 없고, 자기 작업과 성격이 비슷한 벤치마크에서 비교해야 의미가 있습니다.",
    lookFor:
      "리뷰가 클럭을 같은 값으로 고정해 비교한 세대 간 성능 그래프에서 IPC 차이를 읽습니다. 스펙표에는 직접 표기되지 않으므로 성능 점수를 클럭으로 나눠 추정합니다.",
    example: "동일 클럭 고정 비교에서 나타난 세대 간 격차",
    related: [
      "clock",
      "cpu-pipeline",
      "superscalar",
      "benchmark-synthetic-real",
    ],
    sources: [
      hardwareSources.computerArchitecture,
      hardwareSources.instructionPipelining,
    ],
  },
  {
    id: "boost-clock",
    term: "부스트 클럭",
    aliases: ["boost clock", "터보 클럭", "최대 클럭"],
    category: "프로세서",
    definition:
      "전력, 전류, 온도에 여유가 있을 때 CPU나 GPU가 기본 클럭보다 높게 올라가는 동작 주파수입니다. 펌웨어의 전력 관리 로직이 조건을 실시간으로 보고 단계별로 클럭을 올리거나 내립니다. 표기된 최대 부스트는 조건이 맞을 때 도달 가능한 상한값입니다.",
    whyItMatters:
      "스펙표의 최대 부스트를 상시 클럭으로 오해하면 성능 예측이 어긋납니다. 이 값은 조건이 맞는 짧은 구간의 상한이고, 활성 코어가 늘거나 냉각이 부족하면 더 낮은 클럭에 오래 머물기 때문에 지속 성능은 냉각과 전력 설정이 정합니다.",
    lookFor:
      "스펙표에서 기본 클럭과 최대 부스트 클럭이 별도 항목인지 확인합니다. 모니터링 도구로 장시간 부하 중 클럭, 패키지 전력, 온도를 함께 기록해 유지 구간을 봅니다.",
    example: "기본 3.4GHz · 최대 부스트 5.6GHz(단기)",
    related: ["clock", "tdp", "thermal-throttling", "vrm"],
    sources: [
      hardwareSources.dynamicFrequencyScaling,
      hardwareSources.thermalDesignPower,
    ],
  },
  {
    id: "tdp",
    term: "TDP와 전력 한계",
    aliases: ["TDP", "열 설계 전력", "전력 한계"],
    category: "프로세서",
    definition:
      "제조사가 정한 냉각 설계 기준 전력이며, 칩이 지속적으로 낼 것으로 가정한 열량을 W로 표기합니다. 실제 동작은 여기에 더해 단기 전력 한계, 지속 전력 한계, 전류 한계 같은 별도의 값으로 제어되며, 이 값들이 유지되는 클럭을 결정합니다.",
    whyItMatters:
      "TDP를 최대 소비 전력으로 읽으면 전원과 쿨러를 잘못 고릅니다. 단기 부스트 구간에서는 TDP를 크게 넘는 전력을 끌어다 쓰며, 메인보드가 한계를 풀어 둔 기본 설정이면 표기값과 실제 소비 전력의 차이가 더 벌어집니다.",
    lookFor:
      "스펙표의 기본 전력과 최대 터보 전력이 별도 항목으로 적혀 있는지 확인합니다. UEFI의 전력 한계 설정값과 모니터링 도구가 보여 주는 패키지 전력 실측값을 함께 비교합니다.",
    example: "기본 전력(W)과 최대 터보 전력(W) 별도 표기",
    related: ["boost-clock", "thermal-throttling", "vrm", "wattage-headroom"],
    sources: [hardwareSources.thermalDesignPower],
  },
  {
    id: "process-node",
    term: "공정 노드",
    aliases: ["process node", "나노 공정"],
    category: "프로세서",
    definition:
      "반도체를 만드는 제조 공정 세대를 부르는 이름입니다. 5nm나 3nm 같은 숫자는 특정 구조의 실제 치수가 아니라 세대를 구분하는 명칭에 가까우며, 같은 숫자라도 회사마다 밀도와 전기적 특성이 다릅니다. 공정이 바뀌면 트랜지스터 구조와 배선 방식도 함께 달라집니다.",
    whyItMatters:
      "숫자가 작으면 무조건 좋다고 읽는 것이 대표적인 오해입니다. 세대가 오르면 같은 성능을 더 낮은 전력으로 내거나 같은 면적에 더 많은 트랜지스터를 넣을 수 있지만, 최종 성능은 설계와 전력 설정이 함께 정합니다.",
    lookFor:
      "CPU와 GPU 스펙표의 제조 공정 항목, 트랜지스터 수, 다이 면적 표기를 함께 봅니다. 세대 효과는 리뷰의 전력 대비 성능 그래프에서 가장 직접적으로 드러납니다.",
    example: "제조 공정 표기 · 트랜지스터 수 · 다이 면적",
    related: ["chiplet", "tdp", "boost-clock", "ipc"],
    sources: [hardwareSources.semiconductorFabrication],
  },
  {
    id: "chiplet",
    term: "칩렛",
    aliases: ["chiplet", "멀티 다이"],
    category: "프로세서",
    definition:
      "하나의 큰 다이 대신 기능별로 나눈 작은 다이 여러 개를 한 패키지 안에서 연결해 만드는 방식입니다. 연산 다이는 최신 공정으로, 입출력 다이는 다른 공정으로 만들어 수율과 비용을 조절할 수 있습니다. 다이 사이를 잇는 통로의 대역폭과 지연이 특성에 영향을 줍니다.",
    whyItMatters:
      "코어 수가 같으면 동작도 같다고 보면 지연 특성을 놓칩니다. 다이 사이를 오가는 통신은 같은 다이 안보다 지연이 크므로, 스레드가 다이를 넘나들면 성능이 흔들리고 코어 그룹을 고정하는 설정이 도움이 되는 경우가 있습니다.",
    lookFor:
      "제품 아키텍처 설명에서 연산 다이와 입출력 다이 구성, 다이 사이 연결 방식을 확인합니다. UEFI나 칩셋 드라이버의 코어 그룹 및 선호 코어 설정 항목에서도 구조가 드러납니다.",
    example: "연산 다이 2개 + 입출력 다이 1개 패키지",
    related: [
      "process-node",
      "integrated-memory-controller",
      "cache-hierarchy",
      "memory-channel",
    ],
    sources: [hardwareSources.chiplet],
  },
  {
    id: "x86-vs-arm",
    term: "x86과 ARM",
    aliases: ["CISC와 RISC", "아키텍처 계열"],
    category: "프로세서",
    definition:
      "서로 다른 두 ISA 계열입니다. x86은 길이가 가변인 명령어와 오랜 하위 호환을 유지해 왔고, ARM은 고정 길이 명령어와 단순한 형식을 기본으로 삼으며 여러 회사가 설계를 라이선스해 각자 구현합니다. 두 계열은 실행 파일 수준에서 서로 호환되지 않습니다.",
    whyItMatters:
      "ARM은 저전력, x86은 고성능이라는 이분법은 지금은 맞지 않습니다. 전력 효율과 성능은 ISA보다 구현과 공정이 더 크게 좌우하며, 구매에서 실제로 중요한 차이는 실행 파일 호환성과 번역 계층을 거칠 때 생기는 성능 손실입니다.",
    lookFor:
      "시스템 정보의 프로세서와 시스템 종류 항목에서 아키텍처 계열을 확인합니다. 앱 배포 페이지의 아키텍처별 설치 파일 구분과 작업 관리자의 에뮬레이션 표시도 함께 봅니다.",
    example: "x64 기반 프로세서 / ARM64 기반 프로세서",
    related: ["isa", "simd", "abstraction-stack", "hybrid-core"],
    sources: [hardwareSources.x86, hardwareSources.armArchitecture],
  },
  {
    id: "integrated-memory-controller",
    term: "내장 메모리 컨트롤러",
    aliases: ["IMC", "메모리 컨트롤러"],
    category: "프로세서",
    definition:
      "CPU 패키지 안에 들어간 DRAM 제어 회로입니다. 메모리 요청의 순서와 타이밍, 채널 분배를 담당하며 별도의 외부 칩을 거치지 않아 지연이 줄어듭니다. 지원하는 메모리 세대와 최대 속도의 상한도 이 회로가 함께 정합니다.",
    whyItMatters:
      "메모리 속도를 모듈만의 성질로 보면 안정성 문제를 풀지 못합니다. 표기 속도로 켜지지 않는 원인이 CPU 컨트롤러 품질이나 메인보드 배선인 경우가 많고, 슬롯 네 개를 모두 채우면 부담이 늘어 보장 속도가 내려갑니다.",
    lookFor:
      "CPU 스펙표의 지원 메모리 세대, 최대 속도, 채널 수 항목을 봅니다. 메인보드 문서의 메모리 지원 표에서 슬롯 수와 랭크 조합별 보장 속도를 함께 확인합니다.",
    example: "DDR5 2채널 · 슬롯 4개 장착 시 속도 하향",
    related: [
      "memory-channel",
      "xmp-expo",
      "memory-rank",
      "chiplet",
      "ddr-generation",
    ],
    sources: [hardwareSources.dram, hardwareSources.ddr5],
  },
  {
    id: "dram-cell",
    term: "DRAM 셀과 리프레시",
    aliases: ["DRAM 셀", "리프레시", "refresh"],
    category: "메모리",
    definition:
      "DRAM은 1비트를 트랜지스터 하나와 커패시터 하나에 담고 커패시터에 전하가 있는지로 0과 1을 구분합니다. 전하는 시간이 지나면 누설로 사라지므로 컨트롤러가 일정 주기마다 값을 읽어 다시 써 넣는 리프레시를 수행합니다. 이 단순한 셀 구조 덕분에 SRAM보다 집적도가 높고 용량당 단가가 낮습니다.",
    whyItMatters:
      "리프레시 중인 뱅크는 접근할 수 없어 지연이 늘고, 용량과 온도가 올라갈수록 리프레시 부담도 커집니다. 램은 전원이 끊기면 지워진다는 사실만 알면, 전원이 켜져 있는 동안에도 주기적 재기록이 계속 필요하다는 점과 발열이 안정성에 직접 영향을 준다는 점을 놓칩니다.",
    lookFor:
      "메인보드 UEFI의 메모리 타이밍 화면에서 tREFI와 tRFC 같은 리프레시 관련 항목을 확인합니다. 제품 스펙표에서는 DRAM 다이 밀도와 동작 온도 조건이 리프레시 주기와 이어집니다.",
    example: "DRAM 16Gb 다이 · UEFI의 tREFI/tRFC 항목",
    related: ["ddr-generation", "memory-bank", "memory-timing", "on-die-ecc"],
    sources: [hardwareSources.dram],
  },
  {
    id: "ddr-generation",
    term: "DDR 세대",
    aliases: ["DDR", "DDR4", "DDR5"],
    category: "메모리",
    definition:
      "DDR은 클럭의 상승과 하강 양쪽 가장자리에서 데이터를 전송하는 DRAM 인터페이스 규격이며, 세대가 오를 때마다 프리페치 폭과 전송률을 끌어올립니다. DDR5는 모듈 하나를 독립된 두 서브채널로 나누고 전원 관리 회로를 모듈 위에 올린 점이 DDR4와 구조적으로 다릅니다.",
    whyItMatters:
      "세대마다 슬롯 노치 위치와 전기 규격이 달라 물리적으로 호환되지 않으므로 CPU와 메인보드가 지원하는 세대를 먼저 확정해야 합니다. 세대가 오르면 전송률은 크게 늘지만 나노초로 환산한 절대 지연은 비슷하거나 오히려 늘어, 새 세대가 모든 작업에서 유리하지는 않습니다.",
    lookFor:
      "CPU와 메인보드 스펙표의 지원 메모리 항목에서 DDR 세대와 최대 지원 전송률을 확인합니다. Windows 작업 관리자 성능 탭의 메모리 화면이나 macOS 시스템 리포트에서 현재 장착된 세대와 속도를 볼 수 있습니다.",
    example: "DDR5-5600 · 288핀 · JEDEC 표준 1.1V",
    related: [
      "memory-bandwidth",
      "memory-channel",
      "xmp-expo",
      "lpddr",
      "dram-cell",
    ],
    sources: [hardwareSources.ddr5, hardwareSources.dram],
  },
  {
    id: "memory-channel",
    term: "메모리 채널",
    aliases: ["채널", "듀얼 채널", "memory channel"],
    category: "메모리",
    definition:
      "메모리 채널은 메모리 컨트롤러와 DRAM 사이를 잇는 독립된 데이터 경로입니다. 채널이 늘면 동시에 오갈 수 있는 데이터 폭이 넓어져 이론 대역폭이 채널 수에 비례해 커집니다. 메인보드는 보통 같은 색으로 표시한 슬롯끼리 서로 다른 채널로 묶습니다.",
    whyItMatters:
      "같은 총용량이라면 큰 모듈 한 장보다 절반 용량 두 장이 듀얼 채널로 동작해 대역폭에 민감한 작업, 특히 내장 GPU에서 유리합니다. 슬롯에 꽂기만 하면 자동으로 듀얼 채널이 된다고 오해하기 쉬운데, 매뉴얼이 지정한 슬롯 조합을 어기면 싱글 채널로 떨어집니다.",
    lookFor:
      "메인보드 매뉴얼의 슬롯 장착 순서표에서 A2와 B2처럼 우선 장착 슬롯을 확인합니다. 작업 관리자 성능 탭의 슬롯 사용 항목이나 CPU-Z의 Memory 탭에서 실제 채널 구성을 확인합니다.",
    example: "2×16GB 듀얼 채널 · A2/B2 슬롯 우선",
    related: [
      "memory-bandwidth",
      "memory-rank",
      "integrated-memory-controller",
      "igpu-dgpu",
    ],
    sources: [hardwareSources.dram, hardwareSources.ddr5],
  },
  {
    id: "memory-rank",
    term: "랭크",
    aliases: ["rank", "싱글 랭크"],
    category: "메모리",
    definition:
      "랭크는 하나의 칩 선택 신호에 함께 반응해 채널의 데이터 폭을 채우는 DRAM 칩 묶음입니다. 모듈 한 장에 랭크가 하나면 싱글 랭크, 둘이면 듀얼 랭크이며 컨트롤러는 한 순간에 한 랭크만 접근합니다. 랭크가 여럿이면 한쪽이 준비되는 동안 다른 쪽에 접근해 버스 공백을 줄일 수 있습니다.",
    whyItMatters:
      "듀얼 랭크는 접근 가능한 뱅크가 늘어 실사용 대역폭에서 유리한 편이지만, 컨트롤러 전기 부하가 커져 안정적으로 도달하는 최고 전송률은 낮아지는 경향이 있습니다. 용량이 크면 무조건 느려진다는 단순화보다, 랭크 수와 채널당 모듈 수가 안정 속도를 좌우한다고 보는 편이 정확합니다.",
    lookFor:
      "메모리 제품 스펙표의 1Rx8이나 2Rx8 같은 표기와 메인보드 매뉴얼의 메모리 지원 표를 함께 확인합니다. 지원 표에는 장착 모듈 수와 랭크 조합별 최대 전송률이 따로 적혀 있습니다.",
    example: "2Rx8 듀얼 랭크 · 채널당 2모듈 시 속도 하향",
    related: [
      "memory-channel",
      "memory-bank",
      "xmp-expo",
      "integrated-memory-controller",
    ],
    sources: [hardwareSources.dram, hardwareSources.ddr5],
  },
  {
    id: "memory-bank",
    term: "뱅크와 로우 버퍼",
    aliases: ["뱅크", "bank", "로우 버퍼"],
    category: "메모리",
    definition:
      "DRAM 내부는 여러 뱅크로 나뉘고 각 뱅크는 행과 열의 격자로 셀을 배치합니다. 데이터를 읽으려면 먼저 한 행 전체를 로우 버퍼로 옮겨 여는 과정이 필요하고, 그 뒤 같은 행 안의 열은 훨씬 짧은 대기로 읽습니다. 다른 행을 읽으려면 열린 행을 닫고 새 행을 다시 여는 비용이 듭니다.",
    whyItMatters:
      "같은 행에 이어서 접근하는 로우 히트와 행을 바꾸는 로우 미스는 지연 차이가 크며, 이것이 순차 접근이 임의 접근보다 유리한 물리적 이유입니다. 메모리 지연을 CAS 값 하나로만 판단하면 행을 여닫는 tRCD와 tRP가 실제 체감을 좌우한다는 사실을 놓칩니다.",
    lookFor:
      "UEFI의 메모리 타이밍 화면에서 tRCD, tRP, tRAS 항목을 확인합니다. 메모리 벤치마크 도구가 보여 주는 순차 접근과 임의 접근의 지연 그래프를 나란히 비교하면 차이가 드러납니다.",
    example: "tRCD/tRP/tRAS · 뱅크 그룹 단위 표기",
    related: ["memory-timing", "cas-latency", "dram-cell", "memory-locality"],
    sources: [hardwareSources.dram, hardwareSources.memoryTimings],
  },
  {
    id: "cas-latency",
    term: "CAS 레이턴시",
    aliases: ["CL", "CAS latency", "카스 레이턴시"],
    category: "메모리",
    definition:
      "CAS 레이턴시는 이미 열려 있는 행에 읽기 명령을 넣은 뒤 첫 데이터가 나오기까지 걸리는 클럭 사이클 수입니다. 시간이 아니라 사이클 수이므로 같은 CL이라도 동작 클럭이 다르면 실제 소요 시간이 달라집니다. 실제 시간은 CL을 메모리 클럭으로 나눠 환산합니다.",
    whyItMatters:
      "CL 숫자가 작을수록 무조건 빠르다는 판단은 틀립니다. 전송률이 올라가면 한 사이클이 짧아지므로 CL이 커도 나노초로 환산한 지연은 비슷하거나 더 짧을 수 있고, 두 모듈을 비교할 때는 전송률과 CL을 반드시 함께 환산해야 합니다.",
    lookFor:
      "메모리 제품 스펙표의 CL 표기와 UEFI 타이밍 화면의 tCL 항목을 확인합니다. 리뷰 사이트가 제공하는 나노초 단위 지연 측정 그래프에서 환산된 값을 비교합니다.",
    example: "DDR5-6000 CL30 · 30÷3000MHz = 10ns",
    related: [
      "memory-timing",
      "memory-bank",
      "xmp-expo",
      "latency-vs-throughput",
    ],
    sources: [hardwareSources.memoryTimings],
  },
  {
    id: "memory-timing",
    term: "메모리 타이밍",
    aliases: ["타이밍", "서브타이밍", "memory timings"],
    category: "메모리",
    definition:
      "메모리 타이밍은 DRAM 내부 동작 사이에 지켜야 하는 최소 대기 사이클을 모아 둔 설정값입니다. 스펙표에 흔히 적히는 네 숫자는 tCL, tRCD, tRP, tRAS이며 그 아래에는 훨씬 많은 서브타이밍이 있습니다. 값이 작을수록 대기가 짧지만 신호가 안정되기 전에 다음 동작을 시작하면 오류가 납니다.",
    whyItMatters:
      "타이밍만 조이면 성능이 오른다고 보고 무리하게 낮추면 부팅은 되어도 몇 시간 뒤 무작위 오류나 파일 손상으로 드러납니다. 타이밍은 전송률, 전압, 온도와 묶어서 판단해야 하고 변경한 뒤에는 반드시 메모리 테스트로 장시간 검증해야 합니다.",
    lookFor:
      "UEFI의 메모리 타이밍 화면과 CPU-Z의 Memory 탭에서 지금 적용된 값을 확인합니다. 리뷰 사이트는 같은 전송률에서 타이밍만 바꾼 비교 그래프로 효과 크기를 보여 줍니다.",
    example: "30-36-36-76 · 1.35V로 표기",
    related: ["cas-latency", "memory-bank", "xmp-expo", "memtest"],
    sources: [hardwareSources.memoryTimings],
  },
  {
    id: "memory-bandwidth",
    term: "메모리 대역폭",
    aliases: ["대역폭", "memory bandwidth", "메모리 처리량"],
    category: "메모리",
    definition:
      "메모리 대역폭은 단위 시간에 메모리와 주고받을 수 있는 데이터 양이며 GB/s로 셉니다. 이론값은 전송률과 버스 폭과 채널 수를 곱해 구하고, 실측값은 로우 미스와 리프레시 때문에 이론값보다 낮게 나옵니다. 지연과는 다른 축이라 대역폭이 넓어져도 한 번의 접근이 짧아지지는 않습니다.",
    whyItMatters:
      "내장 GPU, 대용량 데이터 처리, 코어가 많은 CPU처럼 메모리를 굶기는 작업에서는 대역폭이 병목이 되지만 단일 스레드 위주 작업에서는 지연이 더 중요합니다. 대역폭 숫자만 보고 모듈을 고르면 지연에 민감한 작업에서 기대한 차이가 나타나지 않습니다.",
    lookFor:
      "제품 스펙표의 전송률 표기와 채널 수를 곱해 이론 대역폭으로 환산해 봅니다. 메모리 벤치마크 도구나 리뷰 사이트가 보여 주는 읽기와 쓰기와 복사 대역폭 그래프에서 실측값이 이론값에 얼마나 근접하는지 확인합니다.",
    example: "DDR5-6000 2채널 · 이론 96GB/s",
    related: [
      "memory-channel",
      "latency-vs-throughput",
      "bottleneck",
      "igpu-dgpu",
    ],
    sources: [hardwareSources.ddr5, hardwareSources.dram],
  },
  {
    id: "xmp-expo",
    term: "XMP와 EXPO",
    aliases: ["XMP", "EXPO", "메모리 프로파일"],
    category: "메모리",
    definition:
      "XMP와 EXPO는 메모리 모듈의 SPD 칩에 미리 저장해 둔 고성능 동작 프로파일입니다. 활성화하면 표준 JEDEC 기본값 대신 제조사가 검증한 전송률, 타이밍, 전압 묶음이 한 번에 적용됩니다. XMP는 Intel, EXPO는 AMD 플랫폼을 위한 이름이며 동작 원리는 같습니다.",
    whyItMatters:
      "프로파일을 켜지 않으면 고속 모듈을 사도 JEDEC 기본 속도로만 동작해 지불한 값을 쓰지 못합니다. 반대로 프로파일은 표준을 넘는 설정이라 모든 CPU 개체에서 보장되지 않으며, 적용 후 부팅 실패가 나면 모듈 불량이 아니라 메모리 컨트롤러의 한계일 수 있습니다.",
    lookFor:
      "UEFI 첫 화면의 XMP 또는 EXPO 토글과 적용 후 표시되는 전송률을 확인합니다. CPU-Z의 SPD 탭에서 모듈에 저장된 프로파일 목록과 JEDEC 기본값을 나란히 볼 수 있습니다.",
    example: "EXPO I · DDR5-6000 CL30 · 1.35V",
    related: [
      "memory-timing",
      "cas-latency",
      "uefi-bios",
      "memtest",
      "ddr-generation",
    ],
    sources: [hardwareSources.ddr5, hardwareSources.memoryTimings],
  },
  {
    id: "ecc-memory",
    term: "ECC 메모리",
    aliases: ["ECC", "오류 정정 메모리", "error-correcting memory"],
    category: "메모리",
    definition:
      "ECC 메모리는 데이터와 함께 검사 비트를 저장해 저장과 전송 중에 뒤집힌 비트를 검출하고 정정하는 메모리입니다. 널리 쓰이는 SECDED 방식은 1비트 오류를 정정하고 2비트 오류를 검출합니다. 정정한 사건은 로그로 남아 관리자가 모듈 열화를 미리 확인할 수 있습니다.",
    whyItMatters:
      "ECC는 오류를 없애는 장치가 아니라 검출하고 정정하고 기록하는 장치이며, 정정 불가 오류가 나면 시스템을 멈춰 손상된 데이터가 디스크로 퍼지는 것을 막습니다. ECC가 있으면 메모리 오버클럭 실패까지 막아 준다고 오해하기 쉬운데, 설정 오류가 만드는 대량 오류는 정정 범위를 넘습니다.",
    lookFor:
      "CPU와 메인보드 스펙표의 ECC 지원 항목과 모듈 표기에서 UDIMM ECC인지 RDIMM인지 함께 확인합니다. 서버 관리 도구나 OS 이벤트 로그의 정정 가능 오류 카운트로 실제 동작 여부를 봅니다.",
    example: "ECC UDIMM · 데이터 64비트당 검사 8비트",
    related: ["on-die-ecc", "dram-cell", "memtest", "smart-attribute"],
    sources: [hardwareSources.eccMemory],
  },
  {
    id: "on-die-ecc",
    term: "온다이 ECC",
    aliases: ["on-die ECC", "다이 내부 ECC", "ODECC"],
    category: "메모리",
    definition:
      "온다이 ECC는 DRAM 칩 내부에서 셀 배열과 입출력 회로 사이에 생긴 비트 오류를 칩이 스스로 정정하는 기능이며 DDR5에서 표준으로 들어갔습니다. 미세 공정에서 늘어난 셀 오류를 감춰 수율과 신뢰도를 유지하려는 목적입니다. 정정은 칩 안에서 끝나고 메모리 컨트롤러에 보고되지 않습니다.",
    whyItMatters:
      "DDR5는 모두 ECC라는 설명 때문에 별도 ECC 모듈이 필요 없다고 오해하기 쉽지만, 온다이 ECC는 칩 내부만 지키고 모듈에서 CPU까지 이어지는 링크 구간의 오류는 다루지 않습니다. 오류 로깅과 시스템 차원의 정정을 원한다면 여전히 ECC 모듈과 지원 플랫폼이 필요합니다.",
    lookFor:
      "DDR5 모듈 스펙표에서 on-die ECC와 ECC 지원이 서로 다른 항목으로 적혀 있는지 구분해 봅니다. 메인보드 스펙표의 ECC 지원 여부와 OS의 정정 오류 로그 유무로 실제 보호 범위를 판단합니다.",
    example: "on-die ECC 기본 탑재 · 모듈 ECC 미지원",
    related: ["ecc-memory", "ddr-generation", "dram-cell", "memtest"],
    sources: [hardwareSources.eccMemory, hardwareSources.ddr5],
  },
  {
    id: "lpddr",
    term: "LPDDR",
    aliases: ["저전력 DDR", "LPDDR5X"],
    category: "메모리",
    definition:
      "LPDDR은 모바일과 얇은 노트북을 겨냥해 저전력 조건에 맞춰 설계한 DRAM 규격 계열입니다. 동작 전압과 대기 전력을 낮추고 채널을 잘게 나누며, 패키지를 SoC 옆이나 기판에 직접 실장합니다. 신호가 지나는 거리가 짧아 높은 전송률을 얻는 대신 사용자가 교체할 수 없습니다.",
    whyItMatters:
      "LPDDR은 대개 기판에 납땜되어 있어 구매 시점의 용량이 그 기기의 최종 용량이므로 나중에 늘릴 계획을 세우면 안 됩니다. 저전력이라 느리다는 오해와 달리 최신 LPDDR은 전송률이 매우 높고, 대신 확장성과 절대 지연에서 데스크톱용 DIMM과 다른 절충을 택합니다.",
    lookFor:
      "노트북 스펙표의 메모리 항목에서 온보드, 솔더링, 확장 슬롯 없음 같은 표기를 확인합니다. macOS 시스템 리포트나 Windows 시스템 정보의 메모리 항목에서 유형과 슬롯 수를 봅니다.",
    example: "LPDDR5X 온보드 32GB · 슬롯 없음",
    related: [
      "ddr-generation",
      "memory-bandwidth",
      "integrated-memory-controller",
      "upgrade-priority",
    ],
    sources: [hardwareSources.dram, hardwareSources.ddr5],
  },
  {
    id: "memory-locality",
    term: "지역성",
    aliases: ["locality", "참조 지역성"],
    category: "메모리",
    definition:
      "지역성은 프로그램이 방금 쓴 주소를 다시 쓰거나 그 주변 주소를 이어서 쓰는 경향이며, 앞은 시간 지역성 뒤는 공간 지역성이라 부릅니다. 캐시와 프리페처, DRAM의 로우 버퍼는 모두 이 경향이 있다는 전제로 설계됐습니다. 지역성이 높으면 같은 하드웨어에서도 실효 지연이 크게 줄어듭니다.",
    whyItMatters:
      "지역성이 나쁜 접근 패턴은 캐시와 로우 버퍼를 계속 헛돌게 만들어 더 빠른 메모리를 사도 체감이 거의 없습니다. 성능 문제를 늘 부품 부족으로 해석하기 쉬운데, 자료 구조와 접근 순서가 지역성을 망가뜨리고 있는지 먼저 확인해야 합니다.",
    lookFor:
      "프로파일러가 보여 주는 캐시 미스율과 메모리 대기 비율을 확인하고, 리뷰 사이트의 순차 대비 임의 접근 지연 그래프와 비교합니다. 작업 관리자만으로는 드러나지 않으므로 전용 프로파일링 도구를 씁니다.",
    example: "프로파일러의 L2 미스율 · 메모리 스톨 비율",
    related: ["cache-hierarchy", "cache-line", "memory-bank", "virtual-memory"],
    sources: [hardwareSources.localityOfReference, hardwareSources.cpuCache],
  },
  {
    id: "virtual-memory",
    term: "가상 메모리와 페이징",
    aliases: ["가상 메모리", "페이징", "virtual memory"],
    category: "메모리",
    definition:
      "가상 메모리는 프로세스마다 연속된 주소 공간을 주고 그 주소를 페이지 단위로 물리 메모리 프레임에 매핑하는 방식입니다. 매핑은 페이지 테이블에 담고 하드웨어 MMU가 변환하며 자주 쓰는 변환은 TLB에 캐시합니다. 물리 메모리가 모자라면 일부 페이지를 저장장치의 스왑 영역으로 내보냅니다.",
    whyItMatters:
      "메모리가 부족할 때 시스템이 통째로 굳는 현상은 CPU 성능 문제가 아니라 페이지 폴트와 스왑 입출력이 몰린 결과입니다. 스왑을 늘리면 램 부족이 해결된다고 보기 쉬운데, 스왑은 용량만 빌려 줄 뿐 지연이 램보다 몇 자릿수 크므로 근본 해법은 램 증설입니다.",
    lookFor:
      "Windows 작업 관리자의 커밋 크기와 하드 폴트 항목, macOS 활성 상태 보기의 스왑 사용량과 메모리 압축 항목을 확인합니다. 페이지 파일과 스왑 설정 위치는 각 OS의 시스템 설정에서 봅니다.",
    example: "커밋 24/32GB · 하드 폴트/초 상승",
    related: ["tlb", "memory-hierarchy", "memory-locality", "nvme"],
    sources: [
      hardwareSources.virtualMemory,
      hardwareSources.translationLookasideBuffer,
    ],
  },
  {
    id: "hdd-mechanism",
    term: "플래터·헤드·탐색 시간",
    aliases: ["HDD 구조", "탐색 시간", "seek time"],
    category: "저장장치",
    definition:
      "HDD는 자성체를 입힌 플래터를 일정 속도로 회전시키고 액추에이터 암에 달린 헤드를 목표 트랙으로 옮겨 데이터를 읽고 씁니다. 한 번의 접근 시간은 헤드가 트랙을 찾는 탐색 시간과 원하는 섹터가 헤드 아래로 오기를 기다리는 회전 지연의 합으로 결정됩니다. 회전 속도가 높을수록 회전 지연이 줄어듭니다.",
    whyItMatters:
      "기계 동작이 끼어들기 때문에 임의 접근에서는 SSD와 자릿수 단위로 벌어지지만, 대용량 순차 읽기와 쓰기에서는 격차가 훨씬 작아 보관과 백업에는 여전히 합리적입니다. 용량당 가격만 보고 HDD를 시스템 드라이브로 쓰면 임의 접근이 많은 부팅과 앱 실행에서 체감이 크게 나빠집니다.",
    lookFor:
      "제품 스펙표에서 회전 속도, 평균 탐색 시간, 캐시 용량, 기록 방식이 CMR인지 SMR인지 확인합니다. 리뷰 사이트의 임의 4K 그래프와 순차 전송 그래프를 나눠 보면 용도 적합성이 드러납니다.",
    example: "7200rpm · CMR · 평균 탐색 시간 스펙 항목",
    related: [
      "nand-cell-level",
      "iops-queue-depth",
      "raid",
      "backup-321",
      "smart-attribute",
    ],
    sources: [hardwareSources.hardDiskDrive],
  },
  {
    id: "nand-cell-level",
    term: "SLC·MLC·TLC·QLC",
    aliases: ["셀 레벨", "TLC", "QLC"],
    category: "저장장치",
    definition:
      "NAND 플래시는 셀 하나에 저장하는 비트 수로 등급을 나눕니다. SLC는 1비트, MLC는 2비트, TLC는 3비트, QLC는 4비트를 담아 비트가 늘수록 같은 면적에 더 많은 용량이 들어갑니다. 대신 구분해야 할 전압 준위가 촘촘해져 읽기와 쓰기 시간이 길어지고 견딜 수 있는 소거 횟수가 줄어듭니다.",
    whyItMatters:
      "같은 인터페이스를 써도 셀 등급이 다르면 지속 쓰기 성능과 수명이 크게 달라지므로 카탈로그의 최대 속도만 비교해서는 안 됩니다. QLC가 언제나 나쁜 것은 아니며, 읽기 위주 보관용에는 합리적이고 대용량 연속 쓰기에는 불리하다는 식으로 용도로 갈라 판단해야 합니다.",
    lookFor:
      "제품 스펙표의 NAND 종류 표기와 TBW 항목을 함께 확인합니다. 리뷰 사이트의 대용량 연속 쓰기 그래프에서 캐시가 소진된 뒤 속도가 어디까지 내려가 유지되는지 봅니다.",
    example: "3D TLC · 캐시 소진 후 지속 쓰기 그래프",
    related: [
      "slc-cache",
      "endurance-tbw",
      "write-amplification",
      "nand-page-block",
    ],
    sources: [hardwareSources.flashMemory, hardwareSources.solidStateDrive],
  },
  {
    id: "nand-page-block",
    term: "페이지와 블록",
    aliases: ["페이지", "블록", "page and block"],
    category: "저장장치",
    definition:
      "NAND는 읽기와 쓰기를 페이지 단위로 하고 지우기는 여러 페이지를 묶은 블록 단위로만 합니다. 이미 값이 쓰인 페이지에 그대로 덮어쓸 수 없어 새 값은 빈 페이지에 쓰고 옛 페이지는 무효로 표시합니다. 블록에 무효 페이지가 쌓이면 유효 데이터를 옮긴 뒤 블록 전체를 지워 다시 씁니다.",
    whyItMatters:
      "지우기 단위가 쓰기 단위보다 훨씬 크다는 비대칭이 쓰기 증폭과 가비지 컬렉션과 TRIM이 존재하는 이유입니다. SSD를 HDD처럼 제자리 덮어쓰기 장치로 생각하면, 빈 공간이 부족할 때 왜 쓰기 성능이 떨어지는지 설명할 수 없습니다.",
    lookFor:
      "제품 자료의 페이지 크기와 블록 크기 표기, 그리고 오버프로비저닝 비율 항목을 확인합니다. 리뷰 사이트는 드라이브를 가득 채운 상태와 비운 상태의 쓰기 성능을 나눠 측정해 보여 줍니다.",
    example: "페이지 단위 쓰기 · 블록 단위 삭제",
    related: [
      "write-amplification",
      "garbage-collection",
      "trim",
      "nand-cell-level",
      "wear-leveling",
    ],
    sources: [hardwareSources.flashMemory, hardwareSources.solidStateDrive],
  },
  {
    id: "write-amplification",
    term: "쓰기 증폭",
    aliases: ["WAF", "write amplification"],
    category: "저장장치",
    definition:
      "쓰기 증폭은 호스트가 요청한 양보다 실제로 NAND에 기록되는 양이 많아지는 현상이며 두 값의 비율을 WAF라고 부릅니다. 블록 단위 삭제 때문에 유효 페이지를 다른 블록으로 옮기는 복사가 계속 생겨 발생합니다. 작은 임의 쓰기가 많고 남은 공간이 적을수록 비율이 커집니다.",
    whyItMatters:
      "WAF가 크면 같은 작업량에도 수명이 더 빨리 닳고 지속 쓰기 성능도 함께 떨어집니다. 드라이브를 끝까지 채워 쓰는 습관은 용량을 알뜰하게 쓰는 것처럼 보이지만, 여유 공간 부족은 쓰기 증폭을 키워 수명과 속도를 동시에 갉아먹습니다.",
    lookFor:
      "S.M.A.R.T.의 호스트 기록량과 NAND 기록량 항목을 나눠 WAF를 추정합니다. 리뷰 사이트의 채움 상태별 지속 쓰기 그래프도 같은 현상을 다른 각도에서 보여 줍니다.",
    example: "호스트 기록 10TB · NAND 기록 15TB",
    related: [
      "garbage-collection",
      "nand-page-block",
      "endurance-tbw",
      "trim",
      "smart-attribute",
    ],
    sources: [
      hardwareSources.writeAmplification,
      hardwareSources.solidStateDrive,
    ],
  },
  {
    id: "garbage-collection",
    term: "가비지 컬렉션",
    aliases: ["GC", "블록 회수"],
    category: "저장장치",
    definition:
      "SSD의 가비지 컬렉션은 무효 페이지가 섞인 블록에서 유효 페이지만 다른 블록으로 옮기고 원래 블록을 지워 빈 블록을 확보하는 컨트롤러 내부 작업입니다. 보통 유휴 시간에 돌지만 빈 블록이 모자라면 호스트 요청을 처리하는 도중에도 끼어듭니다. 그때 지연이 튀고 쓰기 속도가 내려갑니다.",
    whyItMatters:
      "대용량 파일을 오래 복사할 때 속도가 계단처럼 떨어지는 이유는 부품 불량이 아니라 캐시 소진과 가비지 컬렉션 개입입니다. SSD도 조각 모음이 필요하다고 오해해 강제로 실행하면 쓸모없는 쓰기만 늘려 수명을 깎습니다.",
    lookFor:
      "리뷰 사이트의 장시간 연속 쓰기 그래프에서 속도가 떨어졌다가 회복되는 구간을 확인합니다. OS 저장소 설정에서 TRIM 활성 여부와 드라이브 여유 공간 비율도 함께 봅니다.",
    example: "연속 쓰기 중 속도 하락 후 회복 구간",
    related: [
      "write-amplification",
      "trim",
      "nand-page-block",
      "slc-cache",
      "wear-leveling",
    ],
    sources: [hardwareSources.solidStateDrive, hardwareSources.flashMemory],
  },
  {
    id: "wear-leveling",
    term: "웨어 레벨링",
    aliases: ["wear leveling", "마모 평준화"],
    category: "저장장치",
    definition:
      "웨어 레벨링은 특정 블록에만 쓰기가 몰려 먼저 닳는 일을 막으려고 컨트롤러가 논리 주소와 물리 블록의 대응을 계속 바꿔 가며 쓰기를 분산하는 기법입니다. 자주 바뀌는 데이터만 옮기는 동적 방식과 거의 바뀌지 않는 데이터까지 옮기는 정적 방식이 있습니다. 매핑은 컨트롤러의 FTL이 관리합니다.",
    whyItMatters:
      "같은 파일을 반복 저장해도 물리적으로 같은 자리에 쌓이지 않으므로 특정 구역만 먼저 망가진다는 걱정은 대체로 불필요합니다. 다만 분산 자체가 데이터 이동을 만들어 쓰기 증폭에 기여하므로, 여유 공간이 적으면 평준화할 여지도 줄어 수명 관리가 어려워집니다.",
    lookFor:
      "S.M.A.R.T.의 평균 소거 횟수, 남은 수명 비율, 예비 블록 항목을 확인합니다. 제품 스펙표에서는 TBW와 오버프로비저닝 비율이 같은 맥락을 다른 말로 표현한 지표입니다.",
    example: "Percentage Used 4% · 예비 블록 100",
    related: [
      "write-amplification",
      "endurance-tbw",
      "nand-page-block",
      "smart-attribute",
      "garbage-collection",
    ],
    sources: [hardwareSources.flashMemory, hardwareSources.solidStateDrive],
  },
  {
    id: "trim",
    term: "TRIM",
    aliases: ["트림", "DISCARD"],
    category: "저장장치",
    definition:
      "TRIM은 파일 시스템이 더 이상 쓰지 않게 된 논리 블록이 무엇인지 SSD 컨트롤러에 알려 주는 명령입니다. 삭제를 파일 시스템 안에서만 처리하면 컨트롤러는 그 페이지가 여전히 유효한 줄 알고 계속 옮깁니다. TRIM을 받으면 해당 페이지를 무효로 표시해 가비지 컬렉션이 옮길 데이터가 줄어듭니다.",
    whyItMatters:
      "TRIM이 전달되지 않으면 시간이 갈수록 쓰기 증폭이 커지고 쓰기 성능이 회복되지 않습니다. TRIM은 데이터를 즉시 지우는 명령이 아니어서 보안 삭제 수단으로 믿으면 안 되고, 폐기할 때는 별도의 보안 소거나 암호화 키 폐기를 써야 합니다.",
    lookFor:
      "Windows 드라이브 최적화 도구가 해당 드라이브를 다시 자르기로 표시하는지, macOS 시스템 리포트의 TRIM 지원 항목이 예인지 확인합니다. 외장 케이스나 일부 RAID 구성에서는 TRIM 전달이 끊기므로 따로 확인합니다.",
    example: "TRIM 지원: 예 · 주간 자동 최적화",
    related: [
      "garbage-collection",
      "write-amplification",
      "filesystem",
      "nand-page-block",
    ],
    sources: [hardwareSources.trim, hardwareSources.solidStateDrive],
  },
  {
    id: "slc-cache",
    term: "SLC 캐시",
    aliases: ["pSLC", "쓰기 버퍼"],
    category: "저장장치",
    definition:
      "SLC 캐시는 TLC나 QLC 셀 일부를 한 비트만 저장하는 모드로 임시 운용해 빠른 쓰기 버퍼로 쓰는 기법입니다. 들어온 쓰기를 먼저 이 영역에 받고 유휴 시간에 원래 등급 영역으로 옮깁니다. 남은 공간에 따라 캐시 크기를 늘렸다 줄이는 동적 방식이 흔합니다.",
    whyItMatters:
      "스펙표의 최대 쓰기 속도는 대개 캐시가 살아 있는 구간의 값이라 캐시를 넘기는 대용량 전송에서는 훨씬 낮은 속도가 이어집니다. 드라이브가 거의 찼을 때는 동적 캐시가 줄어 같은 제품도 체감 속도가 달라진다는 점을 함께 봐야 합니다.",
    lookFor:
      "리뷰 사이트의 장시간 연속 쓰기 그래프에서 첫 하락 지점과 그 이후 유지되는 속도를 확인합니다. 제품 스펙표는 캐시 크기를 밝히지 않는 경우가 많아 실측 그래프가 더 믿을 만합니다.",
    example: "초반 고속 구간 후 지속 쓰기 속도 하락",
    related: [
      "nand-cell-level",
      "garbage-collection",
      "dram-cache-hmb",
      "write-amplification",
    ],
    sources: [hardwareSources.solidStateDrive, hardwareSources.flashMemory],
  },
  {
    id: "dram-cache-hmb",
    term: "DRAM 캐시와 HMB",
    aliases: ["DRAM 캐시", "HMB", "Host Memory Buffer"],
    category: "저장장치",
    definition:
      "SSD 컨트롤러는 논리 주소와 물리 블록의 매핑 표를 빠르게 참조해야 하며 이를 담으려고 드라이브에 DRAM을 얹습니다. DRAM이 없는 제품은 HMB로 호스트 시스템 램의 일부를 빌려 매핑 표 일부를 올려 둡니다. 두 방식 모두 매핑 조회를 NAND에서 읽어 오는 것보다 짧은 지연으로 만듭니다.",
    whyItMatters:
      "DRAM 유무는 순차 속도보다 임의 접근과 다중 작업, 드라이브가 찼을 때의 일관성에서 차이로 드러납니다. DRAM이 없으면 무조건 느리다고 단정하기보다 HMB를 지원하는 OS 환경인지와 낮은 큐 깊이 임의 접근 그래프를 함께 확인해야 합니다.",
    lookFor:
      "제품 스펙표의 DRAM 캐시 항목이나 HMB 지원 표기를 확인합니다. 리뷰 사이트에서는 큐 깊이가 낮은 임의 4K 그래프와 드라이브를 채운 뒤의 성능 비교가 차이를 드러냅니다.",
    example: "DRAM 캐시 없음 · HMB 지원 표기",
    related: ["nvme", "iops-queue-depth", "slc-cache", "virtual-memory"],
    sources: [hardwareSources.solidStateDrive, hardwareSources.nvme],
  },
  {
    id: "nvme",
    term: "NVMe",
    aliases: ["NVM Express", "엔브이엠이"],
    category: "저장장치",
    definition:
      "NVMe는 PCIe에 직접 연결되는 비휘발성 저장장치를 위해 만든 명령 규격입니다. 디스크 회전을 전제로 설계된 옛 프로토콜과 달리 깊고 많은 큐를 두어 여러 CPU 코어가 동시에 명령을 넣을 수 있습니다. 명령 처리 경로가 짧아 소프트웨어 오버헤드와 지연도 함께 줄어듭니다.",
    whyItMatters:
      "NVMe의 이점은 대역폭만이 아니라 병렬성과 낮은 지연에 있으며 이는 큐가 깊은 서버 작업에서 특히 드러납니다. 일반 데스크톱 사용은 대체로 큐가 얕아, 세대만 올린 NVMe로 바꿔도 체감 차이가 크지 않은 경우가 많다는 점을 알고 골라야 합니다.",
    lookFor:
      "장치 관리자나 macOS 시스템 리포트의 NVMe 항목에서 실제 연결된 PCIe 세대와 레인 수를 확인합니다. 제품 스펙표에서는 인터페이스 표기와 지원하는 NVMe 버전을 봅니다.",
    example: "PCIe 4.0 x4 · NVMe 인터페이스",
    related: [
      "pcie-generation",
      "m2-slot-key",
      "iops-queue-depth",
      "sata-ahci",
      "dram-cache-hmb",
    ],
    sources: [hardwareSources.nvme, hardwareSources.pciExpress],
  },
  {
    id: "sata-ahci",
    term: "SATA와 AHCI",
    aliases: ["SATA", "AHCI", "시리얼 ATA"],
    category: "저장장치",
    definition:
      "SATA는 저장장치를 연결하는 직렬 인터페이스 규격이고 AHCI는 그 위에서 호스트가 장치를 다루는 컨트롤러 인터페이스입니다. AHCI는 명령 큐를 하나만 두어 회전식 디스크 시대에 맞게 설계됐습니다. SATA 3세대의 링크 속도는 6Gbps이며 인코딩 부담을 빼면 실효 전송률은 그보다 낮습니다.",
    whyItMatters:
      "SATA SSD는 순차 속도가 링크 한계에 막히지만 임의 접근 위주의 일상 작업에서는 NVMe와의 체감 차이가 스펙 숫자 비율만큼 크지 않습니다. 반대로 큐가 하나뿐인 구조 때문에 여러 작업이 동시에 몰릴 때는 NVMe와 확실히 벌어진다는 점도 함께 알아야 합니다.",
    lookFor:
      "UEFI의 저장장치 모드 항목에서 AHCI인지 RAID 모드인지 확인하고, 제품 스펙표의 인터페이스 항목에서 SATA 세대를 봅니다. OS 장치 관리자에서 컨트롤러 종류도 확인할 수 있습니다.",
    example: "SATA 6Gbps · 실효 약 550MB/s",
    related: ["nvme", "iops-queue-depth", "chipset", "hdd-mechanism"],
    sources: [hardwareSources.solidStateDrive, hardwareSources.hardDiskDrive],
  },
  {
    id: "iops-queue-depth",
    term: "IOPS와 큐 깊이",
    aliases: ["IOPS", "큐 깊이", "queue depth"],
    category: "저장장치",
    definition:
      "IOPS는 초당 처리한 입출력 요청 수이고 큐 깊이는 장치에 동시에 대기 중인 요청 수입니다. 큐가 깊을수록 장치가 병렬로 처리할 여지가 생겨 IOPS는 오르지만 요청 하나가 완료되기까지의 지연은 길어집니다. 그래서 성능은 블록 크기와 큐 깊이와 스레드 수를 함께 밝혀야 비교할 수 있습니다.",
    whyItMatters:
      "광고에 쓰이는 최대 IOPS는 대개 큐를 아주 깊게 채운 조건의 값이라 일반 사용자의 얕은 큐 환경을 대변하지 않습니다. 체감 반응성은 큐 깊이가 1에서 2인 임의 4K 성능과 지연 분포에 훨씬 가깝다는 점을 기준으로 삼아야 합니다.",
    lookFor:
      "제품 스펙표에서 IOPS 옆에 붙은 측정 조건, 즉 블록 크기와 큐 깊이와 스레드 수를 확인합니다. CrystalDiskMark나 fio 결과에서 큐 깊이 1 항목과 고큐 항목을 나눠 비교합니다.",
    example: "임의 4KB QD1 · QD32 조건 병기",
    related: [
      "nvme",
      "latency-vs-throughput",
      "sata-ahci",
      "benchmark-synthetic-real",
    ],
    sources: [hardwareSources.iops, hardwareSources.solidStateDrive],
  },
  {
    id: "endurance-tbw",
    term: "TBW와 DWPD",
    aliases: ["TBW", "DWPD", "내구도"],
    category: "저장장치",
    definition:
      "TBW는 보증 기간 안에 드라이브에 기록할 수 있다고 제조사가 보장한 총 기록량이고, DWPD는 보증 기간 동안 하루에 드라이브 용량의 몇 배를 쓸 수 있는지를 나타냅니다. 두 값은 용량과 보증 기간을 통해 서로 환산됩니다. 보증은 기간과 기록량 중 먼저 도달한 쪽에서 끝납니다.",
    whyItMatters:
      "TBW는 물리적 수명의 한계선이 아니라 보증 조건이므로 초과했다고 곧바로 고장 나지는 않지만 보증은 종료됩니다. 일반 사용자의 연간 기록량은 소비자용 제품의 TBW에 한참 못 미치는 경우가 많아, 수명 걱정만으로 과도한 등급을 사는 선택이 늘 합리적이지는 않습니다.",
    lookFor:
      "제품 스펙표의 TBW 또는 DWPD 항목과 보증 기간을 함께 확인합니다. S.M.A.R.T.의 총 호스트 기록량과 남은 수명 비율로 지금까지 얼마나 소모했는지 계산합니다.",
    example: "600TBW · 5년 보증(1TB 기준 약 0.33 DWPD)",
    related: [
      "write-amplification",
      "nand-cell-level",
      "smart-attribute",
      "wear-leveling",
      "rma-warranty",
    ],
    sources: [hardwareSources.solidStateDrive, hardwareSources.flashMemory],
  },
  {
    id: "smart-attribute",
    term: "S.M.A.R.T.",
    aliases: ["스마트 정보", "SMART 속성"],
    category: "저장장치",
    definition:
      "S.M.A.R.T.는 저장장치가 스스로 모은 상태 지표를 호스트가 읽어 갈 수 있게 한 규격입니다. 항목마다 원시값과 정규화값과 임계값이 있으며 HDD는 재할당 섹터와 대기 섹터를, SSD는 남은 수명과 기록량을 주로 보고합니다. 항목 정의가 제조사마다 조금씩 달라 해석에 주의가 필요합니다.",
    whyItMatters:
      "재할당 섹터가 늘기 시작하면 전체 검사에서 정상으로 나와도 교체를 준비해야 합니다. 반대로 S.M.A.R.T.가 정상이면 안전하다고 믿는 것은 위험한데, 예고 없이 죽는 고장도 흔해서 이 지표가 백업을 대신할 수는 없습니다.",
    lookFor:
      "CrystalDiskInfo나 smartctl, macOS 디스크 유틸리티의 S.M.A.R.T. 상태 항목에서 원시값을 확인합니다. 재할당 섹터 수, 대기 중 섹터 수, 총 기록량, 남은 수명 비율을 시간에 따라 기록해 두면 추세가 보입니다.",
    example: "Reallocated Sector Ct 0 · Percentage Used 3%",
    related: [
      "endurance-tbw",
      "wear-leveling",
      "backup-321",
      "failure-bathtub",
      "rma-warranty",
    ],
    sources: [hardwareSources.smart],
  },
  {
    id: "raid",
    term: "RAID",
    aliases: ["레이드", "디스크 어레이"],
    category: "저장장치",
    definition:
      "RAID는 여러 저장장치를 묶어 하나의 논리 볼륨처럼 보이게 하는 구성 방식입니다. 스트라이핑으로 처리량을 늘리는 0, 미러링으로 사본을 두는 1, 패리티로 한 대 고장을 견디는 5, 두 대까지 견디는 6 같은 수준이 있습니다. 구현은 메인보드 칩셋과 전용 카드와 OS 소프트웨어 어느 쪽에서도 가능합니다.",
    whyItMatters:
      "RAID의 목적은 가용성과 처리량이지 백업이 아닙니다. 실수로 지운 파일, 랜섬웨어, 컨트롤러 오류는 모든 디스크에 그대로 반영되므로 RAID를 갖췄으니 백업이 필요 없다는 판단은 데이터를 잃는 대표적인 경로입니다.",
    lookFor:
      "UEFI의 저장장치 모드와 RAID 구성 화면, 또는 OS의 디스크 관리와 저장소 공간 도구에서 어레이 상태를 확인합니다. 어레이가 저하 상태인지, 어느 디스크가 빠졌는지 관리 도구 로그에서 봅니다.",
    example: "RAID 1 미러 · 어레이 상태 Degraded",
    related: ["backup-321", "smart-attribute", "filesystem", "hdd-mechanism"],
    sources: [hardwareSources.raid],
  },
  {
    id: "filesystem",
    term: "파일 시스템",
    aliases: ["file system", "포맷"],
    category: "저장장치",
    definition:
      "파일 시스템은 저장장치의 블록 위에 파일과 디렉터리 구조, 메타데이터, 여유 공간 관리 규칙을 얹는 계층입니다. 저널링은 변경을 먼저 기록해 두어 갑작스러운 전원 차단 뒤에도 구조가 깨지지 않게 합니다. NTFS, APFS, ext4, exFAT처럼 OS마다 기본 선택이 다릅니다.",
    whyItMatters:
      "외장 디스크가 다른 OS에서 열리지 않는 문제는 장치 고장이 아니라 파일 시스템 호환 문제인 경우가 많습니다. 저널링이 있으면 데이터가 안전하다고 오해하기 쉬운데, 저널은 구조 손상을 줄일 뿐 파일 내용의 무결성까지 보장하지 않으므로 백업이 여전히 필요합니다.",
    lookFor:
      "Windows 디스크 관리와 macOS 디스크 유틸리티에서 볼륨의 파일 시스템과 파티션 방식이 GPT인지 MBR인지 확인합니다. 외장 저장장치는 속성 창의 파일 시스템 표기와 최대 파일 크기 제한을 함께 봅니다.",
    example: "APFS(GPT) · 공유용 볼륨은 exFAT",
    related: ["trim", "backup-321", "raid", "virtual-memory"],
    sources: [hardwareSources.fileSystem],
  },
  {
    id: "backup-321",
    term: "3-2-1 백업",
    aliases: ["3-2-1 규칙", "백업 원칙"],
    category: "저장장치",
    definition:
      "3-2-1은 데이터 사본을 모두 3개 두고, 서로 다른 매체 2종에 저장하며, 그중 1개는 물리적으로 떨어진 장소에 두라는 백업 원칙입니다. 하나의 사고가 모든 사본을 동시에 없애지 못하도록 실패 원인을 분산하는 것이 핵심입니다. 최근에는 오프라인이나 변경 불가 사본을 더하는 확장형도 씁니다.",
    whyItMatters:
      "동기화는 백업이 아닙니다. 클라우드 동기화 폴더는 삭제와 암호화까지 그대로 옮겨 원본과 사본을 함께 잃게 만듭니다. 또 복원해 본 적 없는 백업은 백업이라 부를 수 없으므로 주기적으로 실제 복원 테스트를 해 봐야 합니다.",
    lookFor:
      "백업 도구의 마지막 성공 시각과 버전 이력 보존 기간 설정을 확인합니다. 외장 매체의 S.M.A.R.T. 상태와 원격 사본의 최신 시점을 같이 점검하면 사본 세 개가 실제로 살아 있는지 알 수 있습니다.",
    example: "사본 3 · 매체 2종 · 오프사이트 1",
    related: ["raid", "smart-attribute", "filesystem", "failure-bathtub"],
    sources: [hardwareSources.backup],
  },
  {
    id: "form-factor",
    term: "폼팩터",
    aliases: ["규격", "form factor", "보드 크기"],
    category: "메인보드와 버스",
    definition:
      "메인보드와 케이스, 전원 공급 장치가 서로 맞물리도록 크기와 나사 구멍 위치, 후면 입출력 패널 영역, 전원 커넥터 위치를 규정한 표준입니다. ATX, Micro-ATX, Mini-ITX처럼 이름으로 구분하며, 같은 규격끼리는 제조사가 달라도 조립이 됩니다.",
    whyItMatters:
      "폼팩터를 확인하지 않으면 성능이 아니라 물리적 장착에서 막힙니다. 작은 규격이 항상 큰 케이스에 그대로 들어간다고 단정하면 안 되고, 케이스가 지원하는 규격 목록과 확장 슬롯 개수, 쿨러 높이 제한을 함께 봐야 합니다.",
    lookFor:
      "메인보드 스펙표의 폼팩터 항목과 치수(mm)를, 케이스 스펙표의 지원 메인보드 목록과 GPU 길이·CPU 쿨러 높이 제한에 대조합니다. 전원 공급 장치는 ATX인지 SFX인지 따로 표기됩니다.",
    example: "Micro-ATX · 244×244mm · 확장 슬롯 4",
    related: [
      "atx-standard",
      "socket-lga-pga",
      "chipset",
      "front-panel-header",
    ],
    sources: [hardwareSources.computerFormFactor, hardwareSources.atx],
  },
  {
    id: "chipset",
    term: "칩셋",
    aliases: ["chipset", "PCH", "사우스브리지"],
    category: "메인보드와 버스",
    definition:
      "CPU가 직접 담당하지 않는 입출력을 메인보드에서 확장해 주는 컨트롤러 칩입니다. 추가 PCIe 레인과 SATA 포트, USB 포트, 유선 네트워크를 제공하며 오버클럭 허용이나 레인 분기 지원 같은 기능 잠금도 칩셋 등급으로 나뉩니다.",
    whyItMatters:
      "소켓만 같으면 어떤 칩셋이든 결과가 같다고 오해하기 쉽지만, 칩셋은 확장성과 기능 잠금을 결정합니다. 메모리 오버클럭 프로파일 적용, M.2 슬롯 개수, USB 세대가 상위 칩셋에서만 열리는 경우가 많습니다.",
    lookFor:
      "메인보드 스펙표의 칩셋 이름과 그 아래 확장 슬롯·스토리지·USB 표를 봅니다. 제조사가 공개하는 블록 다이어그램에서 어떤 슬롯이 CPU 직결이고 어떤 슬롯이 칩셋 경유인지 확인합니다.",
    example: "B계열 칩셋 · M.2 3개 · USB 10Gbps 4포트",
    related: ["chipset-uplink", "pcie-lane", "form-factor", "uefi-bios"],
    sources: [hardwareSources.chipset],
  },
  {
    id: "chipset-uplink",
    term: "칩셋 업링크",
    aliases: ["DMI", "칩셋 링크", "uplink"],
    category: "메인보드와 버스",
    definition:
      "칩셋이 CPU와 연결되는 전용 링크입니다. 칩셋에 달린 모든 장치, 즉 추가 M.2와 SATA, USB, 유선 랜이 이 하나의 링크를 나눠 쓰기 때문에 칩셋 하위 장치들의 동시 전송 총량은 업링크 폭을 넘지 못합니다.",
    whyItMatters:
      "슬롯 개수만 보고 여러 SSD를 동시에 돌리면 각각의 최대 속도가 나오지 않습니다. 동시 전송이 겹칠 때 병목이 생기는 지점이 업링크이며, 같은 드라이브라도 CPU 직결 슬롯에 꽂았을 때와 결과가 달라집니다.",
    lookFor:
      "메인보드 매뉴얼의 블록 다이어그램에서 CPU와 칩셋 사이 링크의 세대와 레인 수 표기를 봅니다. 슬롯 표에 붙은 CPU 연결, 칩셋 연결 각주도 같은 정보를 담고 있습니다.",
    example: "CPU↔칩셋 x4 업링크 · 칩셋 장치가 공유",
    related: ["chipset", "pcie-lane", "pcie-generation", "bottleneck"],
    sources: [hardwareSources.chipset, hardwareSources.pciExpress],
  },
  {
    id: "pcie-lane",
    term: "PCIe 레인",
    aliases: ["레인", "lane", "PCIe 차선"],
    category: "메인보드와 버스",
    definition:
      "PCIe에서 데이터를 주고받는 최소 단위 배선입니다. 한 레인은 송신과 수신을 각각 담당하는 차동 신호 쌍으로 이루어져 양방향 동시 전송이 가능하며, 여러 레인을 묶어 x1, x4, x8, x16처럼 폭을 넓힙니다.",
    whyItMatters:
      "슬롯의 물리적 크기와 실제로 연결된 레인 수는 다를 수 있습니다. x16 모양 슬롯이 전기적으로는 x4로만 배선된 경우가 흔하고, 그래픽 카드와 M.2를 함께 쓰면 CPU 레인이 나뉘어 폭이 줄어들기도 합니다.",
    lookFor:
      "메인보드 스펙표에서 x16 슬롯(x4 모드) 같은 괄호 표기와 슬롯 공유 각주를 확인합니다. 실제 값은 GPU-Z나 SSD 진단 도구가 표시하는 현재 링크 폭에서 봅니다.",
    example: "PCIe x16 슬롯 · 전기적으로는 x4 배선",
    related: [
      "pcie-generation",
      "pcie-bifurcation",
      "chipset-uplink",
      "m2-slot-key",
    ],
    sources: [hardwareSources.pciExpress],
  },
  {
    id: "pcie-generation",
    term: "PCIe 세대와 대역폭",
    aliases: ["PCIe Gen", "PCIe 버전", "PCIe 세대"],
    category: "메인보드와 버스",
    definition:
      "PCIe 규격의 세대 번호로, 레인 하나가 옮길 수 있는 데이터 양을 정합니다. 3.0에서 4.0으로, 4.0에서 5.0으로 올라갈 때 레인당 전송률이 약 2배가 되며, 링크 대역폭은 레인당 값에 레인 수를 곱해 계산합니다.",
    whyItMatters:
      "세대가 높아도 레인 수가 적으면 총 대역폭은 오히려 낮을 수 있습니다. 또 링크는 장치와 슬롯 중 낮은 쪽 세대와 폭으로 맞춰지므로, 최신 SSD를 구세대 슬롯에 꽂으면 제품이 표기한 속도가 나오지 않습니다.",
    lookFor:
      "장치와 슬롯 양쪽 스펙표의 PCIe 4.0 x4 같은 표기를 함께 봅니다. 실제로 협상된 값은 GPU-Z나 SSD 제조사 진단 도구가 표시하는 현재 링크 세대와 폭에서 확인합니다.",
    example: "PCIe 4.0 x4 · 구세대 슬롯에서는 3.0 x4로 하향",
    related: ["pcie-lane", "nvme", "chipset-uplink", "memory-bandwidth"],
    sources: [hardwareSources.pciExpress],
  },
  {
    id: "pcie-bifurcation",
    term: "레인 분기",
    aliases: ["bifurcation", "레인 분할", "PCIe 분기"],
    category: "메인보드와 버스",
    definition:
      "CPU에서 나온 하나의 슬롯 레인 묶음을 여러 개의 독립 링크로 쪼개는 기능입니다. x16 한 덩어리를 x8과 x8로, 또는 x4 네 개로 나누어 별도의 스위치 칩 없이도 여러 장치를 CPU에 직접 연결할 수 있게 합니다.",
    whyItMatters:
      "분기는 CPU와 펌웨어가 지원해야 동작합니다. 지원하지 않는 보드에 다중 M.2 확장 카드를 꽂으면 첫 번째 드라이브만 인식되는데, 이를 카드 불량으로 오해하기 쉽습니다. 분기해도 레인 총량이 늘어나지는 않습니다.",
    lookFor:
      "UEFI 설정의 PCIe 슬롯 구성 항목에 x8/x8이나 x4/x4/x4/x4 같은 선택지가 있는지 봅니다. 메인보드 스펙표의 분기 지원 표기와 확장 카드가 요구하는 모드를 맞춰 봅니다.",
    example: "x16 → x8/x8 또는 x4/x4/x4/x4",
    related: ["pcie-lane", "pcie-generation", "m2-slot-key", "uefi-bios"],
    sources: [hardwareSources.pciExpress, hardwareSources.m2],
  },
  {
    id: "m2-slot-key",
    term: "M.2 슬롯과 키",
    aliases: ["M.2", "엠닷투 슬롯", "NGFF"],
    category: "메인보드와 버스",
    definition:
      "M.2는 카드 형태의 확장 장치를 메인보드에 직접 꽂는 규격입니다. 커넥터의 홈 위치를 키라고 부르며 저장장치에는 주로 M 키와 B 키를 쓰고, 길이는 폭 22mm와 길이를 붙여 2242, 2260, 2280처럼 표기합니다.",
    whyItMatters:
      "같은 M.2 슬롯이라도 PCIe만 되는 것, SATA만 되는 것, 둘 다 되는 것이 나뉩니다. 키가 맞아 물리적으로 꽂혀도 지원하지 않는 신호면 인식되지 않으며, 무선 랜용 A/E 키 슬롯에는 SSD가 들어가지 않습니다.",
    lookFor:
      "메인보드 스펙표의 M.2 슬롯별 지원 신호(PCIe x4 또는 SATA), 지원 길이, 연결 경로가 CPU인지 칩셋인지를 슬롯마다 따로 확인합니다. 매뉴얼의 슬롯 공유 각주도 함께 봅니다.",
    example: "M.2 2280 · M 키 · PCIe 4.0 x4 (SATA 미지원)",
    related: ["nvme", "sata-ahci", "pcie-lane", "chipset"],
    sources: [hardwareSources.m2, hardwareSources.nvme],
  },
  {
    id: "uefi-bios",
    term: "UEFI와 BIOS",
    aliases: ["UEFI", "바이오스", "펌웨어 설정"],
    category: "메인보드와 버스",
    definition:
      "전원이 들어온 뒤 운영체제를 띄우기 전까지 하드웨어를 초기화하고 부팅 장치로 제어를 넘기는 펌웨어입니다. UEFI는 구형 BIOS를 대체한 규격으로 GPT 파티션 부팅, 보안 부팅, 그래픽 설정 화면 같은 기능을 정의합니다.",
    whyItMatters:
      "설치 매체를 UEFI 모드로 띄웠는지 레거시 모드로 띄웠는지에 따라 요구하는 파티션 방식이 달라져 설치가 실패합니다. 또 CPU 지원 목록과 메모리 호환성은 펌웨어 버전으로 바뀌므로 버전 확인이 진단의 출발점입니다.",
    lookFor:
      "부팅 시 진입 키로 여는 설정 화면 상단의 펌웨어 버전과 날짜, Windows 시스템 정보의 BIOS 모드 항목, 제조사 지원 페이지의 버전별 변경 사항을 순서대로 확인합니다.",
    example: "BIOS 모드: UEFI · 보안 부팅: 사용",
    related: ["firmware", "post", "cmos-battery", "driver-firmware-update"],
    sources: [hardwareSources.uefi, hardwareSources.firmware],
  },
  {
    id: "post",
    term: "POST",
    aliases: ["자가 진단", "부팅 자체 점검"],
    category: "메인보드와 버스",
    definition:
      "전원 투입 직후 펌웨어가 CPU와 메모리, 화면 출력 같은 필수 장치를 순서대로 확인하는 자체 점검 절차입니다. 점검을 통과해야 부팅 장치 탐색으로 넘어가고, 실패하면 화면이 나오기 전에 코드나 소리로 멈춘 지점을 알립니다.",
    whyItMatters:
      "화면이 안 나오는 증상을 곧바로 모니터나 그래픽 카드 문제로 보면 진단이 어긋납니다. POST 단계에서 멈췄다면 메모리 장착이나 CPU 보조 전원처럼 더 앞쪽 원인일 수 있고, 단계 표시가 범위를 좁혀 줍니다.",
    lookFor:
      "메인보드의 진단 LED(CPU·DRAM·VGA·BOOT)나 두 자리 코드 표시, 비프음 패턴을 매뉴얼의 코드표와 대조합니다. 표시 장치가 없으면 최소 구성으로 줄여 어디까지 진행되는지 봅니다.",
    example: "DRAM LED 점등 상태에서 정지 · BOOT 단계 도달 못 함",
    related: ["post-code", "minimum-boot", "uefi-bios", "cmos-battery"],
    sources: [hardwareSources.powerOnSelfTest, hardwareSources.uefi],
  },
  {
    id: "cmos-battery",
    term: "CMOS 배터리",
    aliases: ["코인 셀", "CR2032", "RTC 배터리"],
    category: "메인보드와 버스",
    definition:
      "메인보드에 달린 소형 리튬 전지로, 외부 전원이 끊긴 동안에도 실시간 시계와 펌웨어 설정 값을 유지하는 데 쓰입니다. 보통 CR2032 코인 셀을 사용하며 전지를 빼거나 클리어 점퍼를 단락하면 설정이 기본값으로 돌아갑니다.",
    whyItMatters:
      "부팅할 때마다 시간이 어긋나거나 설정이 사라지면 운영체제 문제로 오해하기 쉽지만 전지 소모가 흔한 원인입니다. 반대로 전지를 갈면 속도가 빨라진다는 말은 근거가 없고, 초기화되면 오버클럭 설정도 함께 사라집니다.",
    lookFor:
      "부팅 시 날짜와 시간이 과거로 돌아가는지, 펌웨어 설정이 매번 초기화되는지 확인합니다. 메인보드에서 코인 셀 홀더와 CLR_CMOS 점퍼 또는 버튼 위치는 매뉴얼 도면으로 찾습니다.",
    example: "CR2032 코인 셀 · CLR_CMOS 점퍼",
    related: ["uefi-bios", "post", "front-panel-header", "minimum-boot"],
    sources: [hardwareSources.uefi, hardwareSources.firmware],
  },
  {
    id: "vrm",
    term: "VRM",
    aliases: ["전원부", "전압 조정 모듈", "VRM 페이즈"],
    category: "메인보드와 버스",
    definition:
      "전원 공급 장치가 보낸 12V를 CPU나 GPU가 요구하는 1V 안팎의 낮은 전압으로 바꾸는 회로입니다. 여러 페이즈가 번갈아 전류를 공급해 부하가 급변해도 전압을 유지하며, 변환 과정에서 생긴 열은 주변 방열판이 처리합니다.",
    whyItMatters:
      "페이즈 개수가 많을수록 좋다고 보기 쉬우나 실제로는 부품 등급과 방열이 지속 부하에서의 전압 안정성을 좌우합니다. VRM이 과열되면 CPU 온도가 낮아도 클럭이 떨어지므로 원인을 CPU 쿨러에서만 찾으면 안 됩니다.",
    lookFor:
      "메인보드 스펙표와 리뷰의 페이즈 구성 표기, 소켓 주변 방열판 크기를 보고, 모니터링 도구가 읽는 VRM 또는 MOS 온도 센서 값을 장시간 부하 중에 함께 기록합니다.",
    example: "12+2 페이즈 · VRM 방열판 · CPU 8핀 보조 전원",
    related: [
      "socket-lga-pga",
      "atx-standard",
      "thermal-throttling",
      "boost-clock",
    ],
    sources: [hardwareSources.voltageRegulatorModule],
  },
  {
    id: "socket-lga-pga",
    term: "소켓",
    aliases: ["socket", "LGA", "PGA"],
    category: "메인보드와 버스",
    definition:
      "CPU를 메인보드에 물리적, 전기적으로 연결하는 접점 구조입니다. LGA는 핀이 소켓 쪽에 있고 CPU에는 평평한 패드가 있으며, PGA는 CPU 쪽에 핀이 달려 있습니다. 접점 수와 배열이 세대마다 달라 서로 호환되지 않습니다.",
    whyItMatters:
      "소켓 이름이 같아도 칩셋과 펌웨어 버전이 지원해야 그 CPU가 동작합니다. 이름만 보고 구형 보드에 신형 CPU를 꽂으면 부팅되지 않을 수 있습니다. 접점이 휘면 특정 메모리 채널이나 슬롯만 안 잡히는 증상으로 나타납니다.",
    lookFor:
      "CPU와 메인보드 스펙표의 소켓 이름과 접점 수, 제조사가 공개하는 지원 CPU 목록과 그에 필요한 펌웨어 버전, 쿨러 스펙표의 호환 소켓 목록을 함께 대조합니다.",
    example: "LGA 소켓 · 지원 CPU 목록에 필요 펌웨어 버전 명시",
    related: ["form-factor", "chipset", "vrm", "uefi-bios"],
    sources: [hardwareSources.cpuSocket],
  },
  {
    id: "front-panel-header",
    term: "헤더와 커넥터",
    aliases: ["프론트 패널 헤더", "F_PANEL", "핀 헤더"],
    category: "메인보드와 버스",
    definition:
      "메인보드 위의 작은 핀 묶음으로, 케이스의 전원 버튼과 리셋 버튼, 상태 LED, 전면 USB와 오디오, 팬을 연결합니다. 핀 배치는 매뉴얼 도면으로 정의되며 극성을 지켜야 하는 신호와 그렇지 않은 신호가 섞여 있습니다.",
    whyItMatters:
      "전원 버튼이 반응하지 않는 증상의 상당수는 부품 고장이 아니라 헤더 연결 실수입니다. LED는 극성을 뒤집으면 켜지지 않지만 스위치 신호는 극성이 없습니다. 팬도 CPU_FAN과 케이스 팬 헤더의 제어 방식이 다릅니다.",
    lookFor:
      "메인보드 매뉴얼의 F_PANEL 핀 배치도와 케이스 케이블 표기(PWRBTN, RESET, PLED, HDD_LED)를 하나씩 대조합니다. 팬 헤더는 이름과 4핀·3핀 여부를 확인합니다.",
    example: "F_PANEL 9핀 · PWRBTN·RESET·PLED·HDD_LED",
    related: ["form-factor", "post", "minimum-boot", "fan-curve"],
    sources: [hardwareSources.computerFormFactor, hardwareSources.atx],
  },
  {
    id: "rasterization",
    term: "래스터화",
    aliases: ["래스터라이제이션", "Rasterization", "스캔 변환"],
    category: "그래픽",
    definition:
      "3차원 공간의 삼각형을 화면 좌표로 투영한 뒤, 각 픽셀 중심이 그 삼각형 안에 들어오는지 판정해 조각(fragment)으로 바꾸는 단계입니다. 빛의 경로를 추적하지 않고 기하 정보를 화면 격자에 맞춰 채우기 때문에, 비용은 삼각형 수와 화면 픽셀 수에 비례해 늘어납니다.",
    whyItMatters:
      "래스터화가 조명 계산 자체라고 오해하면 해상도를 올렸을 때 무엇이 무거워지는지 잘못 짚습니다. 그림자와 반사는 별도의 셰이더 연산이고 래스터화는 어떤 픽셀을 칠할지 정하는 단계이므로, 해상도를 낮추면 픽셀 단위 비용은 줄지만 삼각형 처리량은 거의 그대로 남습니다.",
    lookFor:
      "GPU 스펙표의 ROP 개수와 픽셀 채움률 항목, 그리고 게임 옵션의 해상도와 안티에일리어싱 설정이 이 단계의 부하를 직접 건드립니다. 실행 중에는 GPU 프로파일러의 래스터라이저 또는 ROP 사용률 그래프에서 확인합니다.",
    example: "ROP 개수 · 픽셀 채움률 GPixel/s 표기",
    related: ["shader", "render-pipeline", "ray-tracing-core", "frame-time"],
    sources: [hardwareSources.rasterisation, hardwareSources.gpu],
  },
  {
    id: "shader",
    term: "셰이더",
    aliases: ["Shader", "셰이더 프로그램", "음영 처리기"],
    category: "그래픽",
    definition:
      "GPU의 통합 연산 유닛에서 실행되는 작은 프로그램으로, 정점 위치 변환과 픽셀 색 계산, 범용 계산 같은 단계별 작업을 담당합니다. 같은 코드를 수천 개 스레드가 서로 다른 데이터에 대해 동시에 실행하는 구조라, 분기와 메모리 접근 패턴이 성능을 크게 좌우합니다.",
    whyItMatters:
      "셰이더가 고정된 회로라고 오해하면 드라이버 갱신이나 셰이더 컴파일 단계에서 왜 성능과 끊김이 달라지는지 설명하지 못합니다. 게임 첫 실행 때의 컴파일 지연, 조명과 그림자 품질 옵션은 모두 이 프로그램의 길이와 실행 횟수를 바꾸는 문제입니다.",
    lookFor:
      "GPU 스펙표에서는 셰이더 유닛 수가 스트리밍 프로세서 또는 연산 유닛 항목으로 표기됩니다. 실행 상황은 게임 로딩 화면의 셰이더 컴파일 안내와 프로파일러의 GPU 코어 점유율 그래프에서 확인합니다.",
    example: "스트리밍 프로세서 4096개 · 셰이더 모델 6.6",
    related: [
      "rasterization",
      "render-pipeline",
      "graphics-api",
      "tensor-core",
    ],
    sources: [hardwareSources.shader, hardwareSources.gpu],
  },
  {
    id: "render-pipeline",
    term: "렌더 파이프라인",
    aliases: ["Render Pipeline", "그래픽 파이프라인", "렌더링 파이프라인"],
    category: "그래픽",
    definition:
      "정점 처리, 기하 단계, 래스터화, 픽셀 셰이딩, 출력 병합으로 이어지는 정해진 순서의 처리 흐름입니다. 각 단계가 앞 단계의 결과를 받아 서로 다른 구간을 동시에 처리하므로, 한 단계가 밀리면 전체 프레임 시간이 그 단계에 묶입니다.",
    whyItMatters:
      "GPU 성능을 하나의 숫자로만 보면 어느 단계가 막혔는지 알 수 없습니다. 정점이 많은 장면과 픽셀 셰이딩이 무거운 장면은 해결책이 반대이며, 해상도를 낮춰도 프레임이 오르지 않는다면 픽셀 단계가 아니라 CPU의 드로우 콜이나 정점 단계가 병목일 가능성이 큽니다.",
    lookFor:
      "게임 그래픽 옵션이 어느 단계를 건드리는지 대조합니다. 해상도는 픽셀 단계, 오브젝트 밀도와 시야 거리는 정점 단계입니다. GPU 프로파일러의 단계별 시간 분해 그래프와 리뷰의 해상도별 프레임 변화 폭이 단서가 됩니다.",
    example: "정점 → 래스터화 → 픽셀 셰이딩 → 출력 병합",
    related: ["rasterization", "shader", "graphics-api", "frame-time"],
    sources: [hardwareSources.rasterisation, hardwareSources.vulkan],
  },
  {
    id: "vram",
    term: "VRAM",
    aliases: ["비디오 메모리", "그래픽 메모리"],
    category: "그래픽",
    definition:
      "GPU가 텍스처와 프레임 버퍼, 기하 데이터, 셰이더 자원을 담아 두는 전용 메모리로 보통 GDDR이나 HBM을 씁니다. 용량이 모자라면 필요한 데이터를 시스템 메모리에서 PCIe를 거쳐 다시 읽어야 하므로 접근 지연이 급격히 커집니다.",
    whyItMatters:
      "VRAM 용량이 클수록 프레임이 오른다는 오해가 흔하지만, 이미 충분한 구간에서는 용량을 늘려도 프레임이 거의 변하지 않습니다. 용량은 모자랄 때 갑작스러운 끊김과 텍스처 품질 저하로 나타나는 임계값 성격이라, 평균 프레임보다 1% low와 프레임 타임 튐으로 판단해야 합니다.",
    lookFor:
      "제품 스펙표의 메모리 용량과 종류 항목, 작업 관리자 성능 탭의 전용 GPU 메모리 사용량에서 확인합니다. 게임 옵션 화면의 VRAM 예상 사용량 표시와 리뷰의 프레임 타임 그래프도 임계 초과를 드러냅니다.",
    example: "GDDR6 16GB · 전용 GPU 메모리 13.8/16.0GB",
    related: ["memory-bus-width", "memory-bandwidth", "upscaling", "igpu-dgpu"],
    sources: [hardwareSources.gpu, hardwareSources.dram],
  },
  {
    id: "memory-bus-width",
    term: "메모리 버스 폭",
    aliases: ["버스 폭", "메모리 인터페이스", "Bus Width"],
    category: "그래픽",
    definition:
      "GPU와 메모리 칩 사이에서 한 번에 오가는 데이터 선의 개수를 비트로 나타낸 값입니다. 메모리 대역폭은 버스 폭과 데이터 전송률의 곱으로 정해지므로, 메모리 속도가 같다면 버스 폭이 절반인 제품은 대역폭도 절반이 됩니다.",
    whyItMatters:
      "용량 숫자만 보고 고르면 버스 폭이 좁아 고해상도에서 먼저 막히는 제품을 놓칩니다. 다만 좁은 버스를 큰 온칩 캐시로 보완한 설계도 있으므로, 버스 폭만으로 단정하지 말고 캐시 용량과 고해상도에서의 실제 성능 하락 폭을 함께 봐야 합니다.",
    lookFor:
      "제품 스펙표의 메모리 인터페이스 항목에 128bit, 192bit, 256bit처럼 표기됩니다. 리뷰에서는 1080p 대비 4K에서 성능이 얼마나 더 떨어지는지 보여 주는 해상도별 그래프가 버스 폭 부족을 드러냅니다.",
    example: "메모리 인터페이스 192bit · GDDR6",
    related: ["vram", "memory-bandwidth", "memory-channel"],
    sources: [hardwareSources.gpu, hardwareSources.dram],
  },
  {
    id: "ray-tracing-core",
    term: "레이 트레이싱 코어",
    aliases: ["RT 코어", "레이 액셀러레이터", "Ray Tracing Core"],
    category: "그래픽",
    definition:
      "광선과 삼각형의 교차 판정, 그리고 가속 구조(BVH) 탐색을 전담하는 고정 기능 하드웨어입니다. 이 계산은 분기와 불규칙한 메모리 접근이 많아 일반 셰이더로 돌리면 매우 느리기 때문에, 별도 유닛으로 분리해 처리합니다.",
    whyItMatters:
      "레이 트레이싱 코어가 있으면 반사와 그림자가 공짜라고 오해하기 쉽습니다. 실제로는 광선 수와 반사 횟수만큼 셰이딩과 노이즈 제거 비용이 따라붙으므로, 코어 유무보다 옵션 단계별 프레임 하락 폭과 VRAM 사용 증가를 함께 확인해야 합니다.",
    lookFor:
      "GPU 스펙표의 RT 코어 개수 또는 레이 액셀러레이터 항목과 게임 옵션의 레이 트레이싱 품질 단계에서 확인합니다. 리뷰에서는 켬과 끔을 나눈 프레임 비교 그래프, 업스케일링을 함께 켰는지 여부를 봅니다.",
    example: "스펙표: RT 코어 개수 · 옵션: 레이 트레이싱 높음",
    related: ["rasterization", "render-pipeline", "upscaling", "shader"],
    sources: [hardwareSources.rayTracing, hardwareSources.gpu],
  },
  {
    id: "tensor-core",
    term: "텐서 코어",
    aliases: ["Tensor Core", "AI 가속 유닛", "행렬 연산 유닛"],
    category: "그래픽",
    definition:
      "행렬 곱셈과 누산을 한 명령으로 처리하는 전용 연산 유닛으로, FP16이나 INT8 같은 낮은 정밀도에서 처리량이 크게 올라갑니다. 신경망 추론이 대부분 행렬 곱으로 이루어지기 때문에 업스케일링과 프레임 생성, 로컬 AI 모델 실행에 쓰입니다.",
    whyItMatters:
      "텐서 코어가 게임 프레임을 직접 올려 준다는 오해가 있지만, 실제로는 신경망을 쓰는 기능이 켜져 있을 때만 동원됩니다. 반대로 로컬 AI 모델을 돌릴 때는 텐서 연산 성능보다 VRAM 용량이 먼저 한계가 되는 경우가 많습니다.",
    lookFor:
      "GPU 스펙표의 텐서 코어 또는 AI 가속기 항목과 지원 정밀도 표기를 봅니다. 실행 중에는 작업 관리자 GPU 탭의 엔진별 그래프, AI 도구가 표시하는 초당 처리량 지표에서 확인합니다.",
    example: "텐서 코어 지원 정밀도: FP16 · BF16 · INT8",
    related: ["simd", "upscaling", "shader", "ray-tracing-core"],
    sources: [hardwareSources.gpu, hardwareSources.simd],
  },
  {
    id: "hardware-encoder",
    term: "하드웨어 인코더",
    aliases: ["미디어 엔진", "하드웨어 인코딩", "Video Encode Engine"],
    category: "그래픽",
    definition:
      "GPU 안에 따로 들어 있는 영상 압축 전용 블록으로, H.264와 HEVC, AV1 같은 코덱의 인코딩과 디코딩을 셰이더와 무관하게 처리합니다. 렌더링과 동시에 돌아가기 때문에 녹화나 방송을 켜도 GPU 연산 자원을 크게 나눠 쓰지 않습니다.",
    whyItMatters:
      "인코더 성능이 GPU 등급을 그대로 따라간다고 오해하기 쉽지만, 같은 세대라면 하위 모델도 대체로 동일한 인코더 블록을 씁니다. 결과 화질은 GPU 가격이 아니라 지원 코덱과 인코더 세대, 그리고 설정한 비트레이트에서 갈립니다.",
    lookFor:
      "제품 스펙표의 인코더와 디코더 코덱 지원 목록, 동시 인코딩 세션 수 항목을 봅니다. 실행 중에는 작업 관리자 GPU 탭의 Video Encode 엔진 그래프와 방송 도구의 인코더 선택 목록에서 확인합니다.",
    example: "인코딩: H.264 · HEVC · AV1 / 디코딩: AV1 지원",
    related: ["display-engine", "capture-card", "graphics-api"],
    sources: [hardwareSources.gpu, hardwareSources.videoCapture],
  },
  {
    id: "graphics-api",
    term: "그래픽 API",
    aliases: ["Graphics API", "그래픽스 API", "렌더링 API"],
    category: "그래픽",
    definition:
      "애플리케이션이 GPU에 작업을 지시하는 표준 인터페이스로 DirectX, Vulkan, Metal, OpenGL 등이 있습니다. 드라이버가 API 호출을 GPU 명령으로 번역하므로, 같은 하드웨어라도 API와 드라이버 구현에 따라 CPU 오버헤드와 프레임이 달라집니다.",
    whyItMatters:
      "게임 성능이 GPU만으로 정해진다고 보면 API 선택에서 손해를 봅니다. 드로우 콜이 많은 장면에서는 저수준 API가 CPU 부담을 줄여 유리하지만 구현이 미성숙하면 오히려 불안정하므로, 옵션에서 두 경로를 실제로 바꿔 가며 비교해야 합니다.",
    lookFor:
      "게임 실행 옵션의 DirectX 12 또는 Vulkan 선택 항목, 시스템 정보의 DirectX 버전, GPU 드라이버 릴리스 노트의 API 지원 표기를 봅니다. 리뷰에서는 같은 게임을 API별로 나눠 측정한 프레임 그래프가 차이를 보여 줍니다.",
    example: "DirectX 12 Ultimate · Vulkan 1.3 지원",
    related: [
      "shader",
      "render-pipeline",
      "driver-firmware-update",
      "rasterization",
    ],
    sources: [hardwareSources.vulkan, hardwareSources.gpu],
  },
  {
    id: "igpu-dgpu",
    term: "내장 GPU와 외장 GPU",
    aliases: ["iGPU와 dGPU", "통합 그래픽", "외장 그래픽카드"],
    category: "그래픽",
    definition:
      "내장 GPU는 CPU 패키지 안에 있으면서 시스템 메모리를 나눠 쓰고, 외장 GPU는 별도 카드로 전용 VRAM과 자체 전력·냉각을 갖고 PCIe로 연결됩니다. 메모리 대역폭과 전력 예산의 차이가 두 방식의 성능 격차를 대부분 설명합니다.",
    whyItMatters:
      "내장 GPU는 무조건 느리다고만 보면 노트북의 화면 출력 구조를 잘못 이해합니다. 많은 노트북은 패널이 내장 GPU에 물려 있어 외장 GPU의 결과를 내장 쪽으로 넘겨 표시하므로, 출력 경로 설정에 따라 같은 하드웨어에서도 프레임과 배터리 소모가 달라집니다.",
    lookFor:
      "장치 관리자와 작업 관리자 성능 탭에 GPU가 두 개로 나타나는지 확인하고, 시스템 정보에서 어느 GPU가 디스플레이에 연결되어 있는지 봅니다. 노트북은 BIOS/UEFI의 그래픽 모드와 제조사 유틸리티의 출력 경로 항목을 확인합니다.",
    example: "GPU 0: 내장 그래픽 / GPU 1: 외장 그래픽 (PCIe x16)",
    related: ["pcie-lane", "vram", "memory-bandwidth", "display-engine"],
    sources: [hardwareSources.gpu, hardwareSources.pciExpress],
  },
  {
    id: "frame-time",
    term: "프레임 타임",
    aliases: ["Frame Time", "프레임 간격", "프레임타임"],
    category: "그래픽",
    definition:
      "한 프레임을 완성하는 데 걸린 시간을 밀리초 단위로 기록한 값으로, 초당 프레임 수는 이 값들을 시간으로 환산해 평균 낸 결과입니다. 개별 프레임의 편차가 체감 부드러움을 정하므로, 평균이 같아도 분포가 다르면 느낌이 크게 달라집니다.",
    whyItMatters:
      "평균 FPS만 보면 주기적으로 튀는 끊김을 놓칩니다. 평균이 높아도 특정 프레임 하나가 갑자기 길어지면 눈에 띄는 버벅임으로 느껴지므로, 비교는 평균값이 아니라 프레임 타임 그래프와 1% low 지표로 해야 합니다.",
    lookFor:
      "모니터링 도구의 프레임 타임 그래프와 최소값, 1% low 항목에서 확인합니다. 리뷰 사이트가 함께 싣는 시간축 프레임 타임 라인 차트도 같은 정보이며, 숫자만 띄우는 FPS 오버레이는 짧은 튐을 가립니다.",
    example: "16.7ms = 60fps · 33.3ms 스파이크 = 순간 30fps",
    related: ["one-percent-low", "refresh-rate", "stutter-judder", "vrr"],
    sources: [hardwareSources.benchmark, hardwareSources.refreshRate],
  },
  {
    id: "upscaling",
    term: "업스케일링",
    aliases: ["Upscaling", "해상도 업스케일", "초해상도"],
    category: "그래픽",
    definition:
      "낮은 내부 해상도로 렌더링한 뒤 출력 해상도로 확대 복원하는 기법으로, 공간 필터 방식과 시간 누적 방식, 신경망 방식이 있습니다. 픽셀 셰이딩 부하가 내부 해상도에 비례해 줄어들기 때문에 화질 손실과 프레임 이득을 맞바꾸는 선택입니다.",
    whyItMatters:
      "업스케일링을 켜면 언제나 프레임이 오른다는 오해가 있지만, CPU나 정점 단계가 병목이면 내부 해상도를 낮춰도 프레임이 거의 그대로입니다. 프레임 생성 기능은 입력 지연을 줄여 주지 않으므로 반응성이 중요한 상황에서는 따로 판단해야 합니다.",
    lookFor:
      "게임 옵션의 업스케일링 항목과 품질 단계에서 내부 해상도 비율을 확인합니다. 리뷰에서는 같은 출력 해상도 기준으로 켬과 끔의 프레임, 확대 스크린샷 비교, 입력 지연 측정치를 함께 봅니다.",
    example: "출력 3840×2160 · 내부 렌더 2560×1440 (품질)",
    related: ["tensor-core", "frame-time", "resolution-ppi", "render-pipeline"],
    sources: [hardwareSources.imageScaling, hardwareSources.gpu],
  },
  {
    id: "display-engine",
    term: "디스플레이 엔진",
    aliases: ["Display Engine", "디스플레이 컨트롤러", "출력 엔진"],
    category: "그래픽",
    definition:
      "GPU 안에서 완성된 프레임 버퍼를 읽어 타이밍 신호를 붙이고 HDMI나 DisplayPort 전송 형식으로 내보내는 블록입니다. 지원 가능한 해상도와 주사율, 색심도 조합, 동시 출력 화면 수, DSC 압축 사용 여부가 이 블록의 능력으로 정해집니다.",
    whyItMatters:
      "연산 성능이 높은 GPU면 어떤 해상도든 출력된다고 오해하기 쉽습니다. 실제로는 디스플레이 엔진과 포트 규격이 상한을 정하므로, 렌더링은 충분한데 특정 주사율이 목록에 뜨지 않거나 색심도가 자동으로 낮아지는 일이 생깁니다.",
    lookFor:
      "제품 스펙표의 최대 해상도와 주사율, 지원 포트 버전, 동시 출력 화면 수 항목을 봅니다. 실제 결과는 OS 디스플레이 설정의 주사율 목록과 GPU 제어판의 출력 색 형식·색 심도 표기에서 확인합니다.",
    example: "동시 출력 4화면 · DP 2.1 · HDMI 2.1 · DSC 지원",
    related: ["hdmi-version", "displayport-version", "dsc", "refresh-rate"],
    sources: [hardwareSources.gpu, hardwareSources.displayPort],
  },
  {
    id: "atx-standard",
    term: "ATX 전원 규격",
    aliases: ["ATX 규격", "ATX spec", "전원 규격"],
    category: "전원",
    definition:
      "전원 공급 장치와 메인보드, 케이스가 공유하는 전기적, 기계적 표준입니다. 24핀 메인 커넥터와 CPU 보조 전원, 대기 전력, 전원 켜짐 신호, 출력 전압의 허용 오차와 유지 시간을 정의하며 세대가 올라가며 항목이 추가됐습니다.",
    whyItMatters:
      "커넥터가 꽂히기만 하면 규격을 지킨 것이라고 보기 쉽지만 둘은 별개입니다. 최신 커넥터 유무만 보지 말고 부하 급변 대응과 정전 시 유지 시간 같은 조건을 함께 봐야 갑작스러운 재부팅을 예방할 수 있습니다.",
    lookFor:
      "PSU 스펙표의 준수 규격 표기와 커넥터 목록, 측면 라벨의 전압별 최대 전류표를 봅니다. 측정 리뷰에서는 전압 편차와 유지 시간(hold-up) 그래프가 같은 항목을 보여 줍니다.",
    example: "ATX 24핀 + EPS 8핀 2개 · 대기 전력 5VSB",
    related: ["form-factor", "psu-rail", "psu-transient", "pcie-12v2x6"],
    sources: [hardwareSources.atx, hardwareSources.powerSupplyUnit],
  },
  {
    id: "psu-rail",
    term: "레일과 단일 12V 출력",
    aliases: ["레일", "12V rail", "단일 레일"],
    category: "전원",
    definition:
      "전원 공급 장치가 내보내는 전압 계통을 레일이라고 합니다. 현대 시스템은 전력의 대부분을 12V에서 끌어 쓰고 3.3V와 5V는 보조 회로로 만듭니다. 단일 레일은 12V 전체를 하나의 과전류 보호 그룹으로 묶은 구성입니다.",
    whyItMatters:
      "멀티 레일이 더 위험하다거나 단일 레일이 무조건 낫다는 비교는 정확하지 않습니다. 차이는 과전류 보호를 몇 개 그룹으로 나누느냐이며, 멀티 레일에서는 한 커넥터 그룹에 부하가 몰리면 총 용량이 남아도 보호가 걸릴 수 있습니다.",
    lookFor:
      "PSU 측면 라벨의 전압별 최대 전류와 12V 합산 출력(W), 스펙표의 단일 또는 다중 12V 표기를 봅니다. 커넥터마다 어느 레일에 묶였는지는 매뉴얼의 배분도에서 확인합니다.",
    example: "+12V 단일 레일 · 12V 합산 출력(W) 라벨 표기",
    related: [
      "atx-standard",
      "wattage-headroom",
      "psu-protection",
      "psu-topology",
    ],
    sources: [hardwareSources.powerSupplyUnit, hardwareSources.atx],
  },
  {
    id: "efficiency-80plus",
    term: "80 PLUS 효율",
    aliases: ["80 PLUS", "효율 등급", "PSU 효율"],
    category: "전원",
    definition:
      "전원 공급 장치가 벽에서 받은 교류 전력 가운데 얼마를 직류 출력으로 내보내는지를 정해진 부하 지점에서 측정해 등급으로 표시한 인증입니다. Bronze, Gold, Platinum, Titanium 순으로 요구 효율이 높아집니다.",
    whyItMatters:
      "등급은 효율 지표일 뿐 품질이나 전압 안정성 보증이 아닙니다. 등급이 높다고 리플이 작거나 보호 회로가 잘 설계됐다는 뜻은 아니며, 효율 차이는 같은 출력에서 벽면 소비 전력과 내부 발열의 차이로 나타납니다.",
    lookFor:
      "제품 라벨과 스펙표의 인증 등급 표기, 인증 기관이 공개한 부하율별 효율표를 봅니다. 측정 리뷰에서는 부하-효율 곡선과 팬이 멈추는 저부하 구간 표기를 함께 확인합니다.",
    example: "80 PLUS Gold · 20/50/100% 부하 지점 측정",
    related: [
      "atx-standard",
      "wattage-headroom",
      "psu-topology",
      "power-factor",
    ],
    sources: [hardwareSources.eightyPlus, hardwareSources.powerSupplyUnit],
  },
  {
    id: "psu-transient",
    term: "트랜지언트 부하",
    aliases: ["트랜지언트", "순간 부하", "transient spike"],
    category: "전원",
    definition:
      "부하가 아주 짧은 시간 동안 크게 뛰었다가 떨어지는 현상입니다. 최신 CPU와 GPU는 밀리초보다 짧은 구간에서 평균 소비 전력보다 훨씬 큰 전류를 요구할 수 있어, 평균값만으로는 전원 공급 장치가 겪는 실제 부하를 설명하지 못합니다.",
    whyItMatters:
      "평균 소비 전력 합계가 정격보다 낮은데도 게임 도중 갑자기 재부팅되는 일이 생깁니다. 이때 그래픽 카드 고장으로 단정하면 안 되고, 순간 부하에 보호 회로가 반응했을 가능성을 같은 무게로 놓고 봐야 합니다.",
    lookFor:
      "GPU 스펙표의 권장 PSU 용량과 순간 전력 관련 주의 문구, PSU 스펙표의 최신 ATX 규격 준수 표기를 봅니다. 측정 리뷰에서는 부하 급변 시 12V 파형이 흔들리는 그래프를 확인합니다.",
    example: "평균 대비 짧은 구간의 피크 전류 · 순간 부하 대응 표기",
    related: ["atx-standard", "psu-protection", "wattage-headroom", "psu-rail"],
    sources: [hardwareSources.powerSupplyUnit, hardwareSources.atx],
  },
  {
    id: "pcie-12v2x6",
    term: "12V-2x6 커넥터",
    aliases: ["12V-2x6", "12VHPWR", "GPU 전원 커넥터"],
    category: "전원",
    definition:
      "그래픽 카드에 12V 전력을 하나의 커넥터로 공급하기 위한 규격입니다. 12개의 전력 핀과 4개의 사이드밴드 신호 핀으로 이루어지며, 사이드밴드로 전원 공급 장치가 허용하는 전력 등급을 카드에 알립니다. 앞선 12VHPWR의 개선판입니다.",
    whyItMatters:
      "완전히 체결되지 않은 상태에서 전류가 일부 핀에 몰리면 접점이 과열될 수 있습니다. 어댑터를 여러 단으로 겹치거나 커넥터 바로 옆에서 케이블을 급하게 꺾는 배선이 위험을 키우며, 케이블이 굵다고 안전이 보장되지는 않습니다.",
    lookFor:
      "GPU와 PSU 스펙표의 커넥터 명칭과 지원 전력 등급, 케이블이 PSU 쪽에도 전용 포트로 들어가는지를 확인합니다. 조립 뒤에는 걸쇠가 걸리고 커넥터가 끝까지 들어갔는지 눈으로 봅니다.",
    example: "12V-2x6 · 전력 핀 12개 + 사이드밴드 4핀",
    related: [
      "atx-standard",
      "psu-transient",
      "wattage-headroom",
      "psu-protection",
    ],
    sources: [hardwareSources.atx, hardwareSources.pciExpress],
  },
  {
    id: "psu-protection",
    term: "보호 회로",
    aliases: ["OCP/OVP", "protection"],
    category: "전원",
    definition:
      "전원 공급 장치가 비정상 상태를 감지하면 출력을 끊는 회로입니다. 과전류(OCP), 과전압(OVP), 저전압(UVP), 과전력(OPP), 단락(SCP), 과열(OTP) 같은 항목이 있으며 항목마다 감지 기준과 반응 시간이 다릅니다.",
    whyItMatters:
      "보호가 걸려 시스템이 꺼진 것을 부품 고장으로 오해하기 쉽습니다. 보호는 고장을 막아 준 결과일 수 있으므로 어떤 부하 조건에서 꺼졌는지를 먼저 봐야 합니다. 보호 항목이 많다는 표기가 감지 기준이 적절하다는 뜻은 아닙니다.",
    lookFor:
      "PSU 스펙표의 보호 회로 약어 목록과, 측정 리뷰가 실제로 트립 지점을 시험한 결과를 봅니다. 꺼진 시점의 부하 상황과 모니터링 도구의 전력 로그를 시간축으로 맞춰 봅니다.",
    example: "OCP·OVP·UVP·OPP·SCP·OTP 지원 표기",
    related: ["psu-rail", "psu-transient", "wattage-headroom", "atx-standard"],
    sources: [hardwareSources.powerSupplyUnit],
  },
  {
    id: "wattage-headroom",
    term: "용량 여유",
    aliases: ["헤드룸", "PSU 용량", "용량 마진"],
    category: "전원",
    definition:
      "시스템이 실제로 끌어 쓰는 전력과 전원 공급 장치 정격 사이에 남겨 두는 여유입니다. 부품별 최대 전력을 더한 뒤 순간 부하와 부품 노후화, 효율 곡선을 함께 고려해 정격을 고릅니다. 여유는 안정성과 팬 소음에도 영향을 줍니다.",
    whyItMatters:
      "여유가 클수록 무조건 좋다는 것도, 계산값에 딱 맞추면 된다는 것도 정확하지 않습니다. 과도하게 큰 정격은 저부하 구간에서 효율이 떨어질 수 있고, 여유가 없으면 순간 부하에서 보호가 걸립니다. TDP는 소비 전력의 상한이 아닙니다.",
    lookFor:
      "CPU와 GPU 스펙표의 전력 항목과 제조사 권장 PSU 용량을 확인하고, 모니터링 도구가 기록한 부하 중 패키지 전력과 GPU 보드 전력, 벽면 전력계 측정값을 함께 비교합니다.",
    example: "GPU 스펙표의 권장 PSU 용량 · 실측 시스템 전력",
    related: ["tdp", "psu-transient", "efficiency-80plus", "psu-rail"],
    sources: [
      hardwareSources.powerSupplyUnit,
      hardwareSources.thermalDesignPower,
    ],
  },
  {
    id: "power-factor",
    term: "역률과 PFC",
    aliases: ["역률", "PFC", "power factor"],
    category: "전원",
    definition:
      "교류 입력에서 실제로 일에 쓰이는 유효 전력과 겉보기 전력의 비율입니다. 스위칭 방식 전원은 입력 전류 파형이 왜곡되기 쉬워 역률이 낮아지므로, PFC 회로가 입력 전류를 전압 파형에 가깝게 맞춰 역률을 끌어올립니다.",
    whyItMatters:
      "역률과 효율을 같은 말로 쓰면 안 됩니다. 역률이 높아져도 유효 전력 자체가 줄지는 않으므로 가정용 전기 요금이 바로 내려가지 않습니다. 역률은 배선 용량과 UPS 용량 산정, 돌입 전류 대응에서 의미가 큽니다.",
    lookFor:
      "PSU 스펙표의 역률(PF) 값과 Active PFC 표기, 입력 전압 범위(100-240V) 항목을 봅니다. UPS 스펙표에서는 VA와 W가 따로 적혀 있는데 그 차이가 역률과 연결됩니다.",
    example: "Active PFC · 입력 100-240V · PF 값 표기",
    related: ["efficiency-80plus", "ups", "psu-topology", "atx-standard"],
    sources: [hardwareSources.powerFactor, hardwareSources.powerSupplyUnit],
  },
  {
    id: "ups",
    term: "UPS",
    aliases: ["무정전 전원 장치", "배터리 백업"],
    category: "전원",
    definition:
      "입력 전원이 끊기거나 전압이 흔들릴 때 내장 전지로 출력을 이어 주는 장치입니다. 대기형은 정전을 감지한 뒤 전지로 전환하고 온라인 방식은 항상 변환을 거쳐 출력하므로, 전환 시간과 출력 파형 품질이 서로 다릅니다.",
    whyItMatters:
      "UPS는 작업을 계속하기 위한 장비가 아니라 안전하게 저장하고 끄기 위한 시간을 벌어 주는 장비입니다. VA 표기를 W와 같게 보면 감당 시간을 과대평가하며, Active PFC 전원은 모의 정현파 출력과 궁합 문제가 생길 수 있습니다.",
    lookFor:
      "UPS 스펙표의 VA와 W, 출력 파형(정현파 또는 모의 정현파), 전환 시간(ms), 부하별 예상 백업 시간 표를 봅니다. 이를 벽면 전력계로 측정한 시스템 실제 소비 전력과 대조합니다.",
    example: "정현파 출력 · VA와 W 별도 표기 · 전환 시간(ms)",
    related: [
      "power-factor",
      "psu-protection",
      "wattage-headroom",
      "backup-321",
    ],
    sources: [hardwareSources.ups, hardwareSources.powerFactor],
  },
  {
    id: "psu-topology",
    term: "PSU 내부 토폴로지",
    aliases: ["토폴로지", "PSU 내부 구조", "topology"],
    category: "전원",
    definition:
      "전원 공급 장치가 교류를 직류로 바꾸는 내부 회로 구성 방식입니다. 1차 측의 공진형 변환과 2차 측의 동기 정류, 12V에서 3.3V와 5V를 따로 만드는 DC-DC 변환이 대표적이며 구성에 따라 효율과 전압 안정성이 달라집니다.",
    whyItMatters:
      "겉모습이나 정격 표기만으로는 내부 구성을 알 수 없습니다. 2차 측 구성이 다르면 12V에 부하가 치우쳤을 때 3.3V와 5V가 흔들리는 정도가 달라지므로, 인증 등급이 같아도 부하 조합에 따른 전압 편차는 같지 않습니다.",
    lookFor:
      "제조사 스펙표의 토폴로지 표기(LLC 공진, DC-DC 등)와 실제 제조 업체 정보를 봅니다. 측정 리뷰에서는 분해 사진과 크로스로드 시험의 전압 편차 표가 같은 내용을 보여 줍니다.",
    example: "LLC 공진 + 동기 정류 + DC-DC로 3.3V/5V 생성",
    related: ["efficiency-80plus", "ripple-noise", "psu-rail", "power-factor"],
    sources: [hardwareSources.powerSupplyUnit],
  },
  {
    id: "ripple-noise",
    term: "리플과 전압 정밀도",
    aliases: ["리플", "ripple", "전압 잡음"],
    category: "전원",
    definition:
      "직류 출력에 남아 있는 교류 성분과 스위칭 잡음입니다. 스위칭 방식 전원은 완전히 평탄한 직류를 만들 수 없어 일정 수준의 변동이 남으며, 규격은 전압별 허용 리플 범위(mV 피크-투-피크)와 출력 전압의 허용 오차를 함께 정합니다.",
    whyItMatters:
      "리플이 크면 시스템이 곧바로 꺼지기보다 간헐적 오류나 오디오 잡음처럼 원인 추적이 어려운 증상으로 나타납니다. 정격 용량이 크다고 리플이 작지는 않으며, 보통 부하가 무거워질수록 커지므로 저부하 측정만으로 판단하면 안 됩니다.",
    lookFor:
      "측정 리뷰가 공개하는 부하율별 리플 수치(mVp-p)와 전압 편차 표, 오실로스코프 파형 사진을 봅니다. 이 값을 규격이 정한 전압별 허용 한계와 나란히 놓고 비교합니다.",
    example: "12V 리플 mVp-p · 부하율별 전압 편차 표",
    related: ["psu-topology", "atx-standard", "psu-rail", "noise-floor"],
    sources: [hardwareSources.powerSupplyUnit, hardwareSources.atx],
  },
  {
    id: "heat-transfer-path",
    term: "열 전달 경로",
    aliases: ["열 경로", "Thermal Path", "열저항 사슬"],
    category: "열과 소음",
    definition:
      "칩 다이에서 생긴 열이 뚜껑, 서멀 인터페이스, 히트싱크 베이스, 히트파이프, 핀, 마지막으로 공기까지 차례로 넘어가는 직렬 경로입니다. 구간마다 열저항이 있고 그 합이 전체를 정하므로, 가장 큰 구간을 고치지 않으면 나머지를 바꿔도 온도가 잘 내려가지 않습니다.",
    whyItMatters:
      "쿨러만 큰 것으로 바꾸면 무조건 시원해진다고 보면 돈을 헛씁니다. 서멀 도포 불량이나 장착 압력 부족처럼 앞 구간의 열저항이 크면 대형 쿨러로 바꿔도 개선 폭이 작고, 반대로 케이스 배기가 막혀 있으면 마지막 구간이 전체를 붙잡습니다.",
    lookFor:
      "부하 중 코어 온도와 케이스 흡기 온도를 함께 기록해 어느 구간에서 온도 차가 크게 벌어지는지 봅니다. 쿨러 스펙표의 접촉면 재질과 히트파이프 개수, 케이스 리뷰의 온도 측정 표가 구간별 단서를 줍니다.",
    example: "다이 → TIM → 베이스 → 히트파이프 → 핀 → 공기",
    related: ["thermal-interface", "heatsink-fin", "thermal-delta", "tdp"],
    sources: [
      hardwareSources.heatSink,
      hardwareSources.thermalInterfaceMaterial,
    ],
  },
  {
    id: "heatsink-fin",
    term: "히트싱크",
    aliases: ["방열판", "Heatsink", "핀 스택"],
    category: "열과 소음",
    definition:
      "베이스로 받은 열을 얇은 금속 핀 여러 장으로 펼쳐 공기와 닿는 표면적을 키우는 부품입니다. 방열 성능은 표면적, 핀 사이를 실제로 지나가는 공기의 양, 그리고 핀 두께와 간격이 만드는 공기 저항의 균형으로 정해집니다.",
    whyItMatters:
      "핀이 촘촘할수록 좋다는 오해가 흔하지만, 간격이 좁으면 공기 저항이 커져 정압이 낮은 팬으로는 바람이 통과하지 못합니다. 낮은 회전수로 조용히 쓰려면 간격이 넓은 쪽이, 고정압 팬을 쓸 수 있다면 촘촘한 쪽이 유리합니다.",
    lookFor:
      "쿨러 스펙표의 방열 면적, 핀 간격과 두께, 권장 팬 사양, 그리고 케이스 간섭을 좌우하는 높이 항목을 봅니다. 리뷰에서는 소음을 같은 수준으로 맞춘 뒤 측정한 온도 비교 그래프가 실제 방열 능력을 보여 줍니다.",
    example: "타워형 · 히트파이프 6개 · 높이 158mm",
    related: [
      "heat-pipe",
      "fan-airflow-pressure",
      "heat-transfer-path",
      "thermal-delta",
    ],
    sources: [hardwareSources.heatSink, hardwareSources.computerFan],
  },
  {
    id: "heat-pipe",
    term: "히트파이프",
    aliases: ["Heat Pipe", "열관", "방열 파이프"],
    category: "열과 소음",
    definition:
      "내부를 진공에 가깝게 만들고 소량의 작동액과 심지 구조를 넣어 밀봉한 금속관입니다. 뜨거운 쪽에서 액체가 증발해 증기로 이동하고 차가운 쪽에서 응축되어 심지를 타고 돌아오는 순환으로, 같은 굵기의 통짜 금속보다 훨씬 많은 열을 옮깁니다.",
    whyItMatters:
      "히트파이프 개수가 많을수록 좋다고 단순화하면 배치와 접촉 품질을 놓칩니다. 파이프 하나가 옮길 수 있는 열량에는 한계가 있고 설치 방향에 따라 액체 회수가 불리해질 수 있어, 개수보다 발열원과의 접촉 방식과 사용 자세가 중요합니다.",
    lookFor:
      "쿨러 스펙표의 히트파이프 개수와 지름, 다이렉트 터치 여부 항목을 봅니다. 노트북은 분해 사진이나 제조사의 방열 구조 설명에서 CPU와 GPU가 파이프를 공유하는지 확인합니다.",
    example: "6mm 히트파이프 6개 · 다이렉트 터치 베이스",
    related: ["vapor-chamber", "heatsink-fin", "heat-transfer-path"],
    sources: [hardwareSources.heatPipe, hardwareSources.heatSink],
  },
  {
    id: "vapor-chamber",
    term: "베이퍼 챔버",
    aliases: ["Vapor Chamber", "증기 챔버", "평판 히트파이프"],
    category: "열과 소음",
    definition:
      "히트파이프와 같은 증발과 응축 원리를 넓고 납작한 판 형태로 구현한 부품으로, 발열원 바로 위에서 열을 이차원 방향으로 퍼뜨립니다. 접촉 면적이 넓어 열이 좁은 부분에 몰리는 지점의 온도 편차를 줄이고, 그만큼 뒤쪽 핀으로 열을 고르게 넘깁니다.",
    whyItMatters:
      "베이퍼 챔버를 쓰면 곧바로 온도가 낮아진다고 오해하기 쉽습니다. 이득은 발열이 좁은 면적에 집중될 때 커지고, 최종 온도는 결국 뒤에 이어지는 핀 면적과 공기 흐름이 정하므로 얇은 노트북처럼 확산이 병목인 설계에서 효과가 두드러집니다.",
    lookFor:
      "노트북과 그래픽카드 스펙표의 냉각 구조 설명에서 베이퍼 챔버 채택 여부와 덮는 면적을 봅니다. 측정 리뷰에서는 코어 온도와 핫스팟 온도의 차이가 줄어드는지로 확산 효과를 판단합니다.",
    example: "냉각 구조: 베이퍼 챔버 + 히트파이프 4개",
    related: ["heat-pipe", "heatsink-fin", "heat-transfer-path"],
    sources: [hardwareSources.heatPipe, hardwareSources.heatSink],
  },
  {
    id: "thermal-interface",
    term: "서멀 인터페이스",
    aliases: ["서멀 그리스", "TIM", "서멀 페이스트"],
    category: "열과 소음",
    definition:
      "칩 표면과 쿨러 베이스 사이의 미세한 요철 틈을 메워 그 자리의 공기층을 밀어내는 물질입니다. 공기는 열전도가 매우 낮아 틈이 남으면 그대로 큰 열저항이 되고, 반대로 물질 층이 두꺼워지면 그 층 자체가 다시 저항으로 작동합니다.",
    whyItMatters:
      "서멀 그리스를 많이 바를수록 좋다는 오해가 흔하지만, 실제로는 압착 후 남는 층이 얇고 고를수록 유리합니다. 온도 차이는 물질 종류보다 도포량과 장착 압력, 경화 상태에서 더 크게 벌어지므로 온도가 갑자기 오르면 재도포부터 점검합니다.",
    lookFor:
      "제품 표기의 열전도율(W/m·K)과 전기 전도성 여부, 사용 온도 범위를 봅니다. 상태는 쿨러를 분리한 뒤 압착 자국이 고르게 퍼졌는지, 마르거나 갈라진 흔적이 있는지로 확인합니다.",
    example: "열전도율 12.5W/m·K · 비전도성 · 쌀알 크기 도포",
    related: ["heat-transfer-path", "heatsink-fin", "thermal-delta"],
    sources: [
      hardwareSources.thermalInterfaceMaterial,
      hardwareSources.heatSink,
    ],
  },
  {
    id: "aio-liquid-cooler",
    term: "일체형 수랭",
    aliases: ["AIO 수랭", "일체형 수랭 쿨러", "AIO Cooler"],
    category: "열과 소음",
    definition:
      "펌프가 결합된 워터 블록과 튜브, 라디에이터, 팬을 공장에서 밀봉해 조립한 냉각 장치입니다. 액체가 칩의 열을 라디에이터까지 옮기고 그곳에서 공기로 버리므로, 열을 최종적으로 버리는 지점을 케이스의 다른 위치로 옮길 수 있습니다.",
    whyItMatters:
      "수랭이 공랭보다 항상 우수하다고 보면 조건을 놓칩니다. 최종 방열량은 라디에이터 면적과 팬 회전수가 정하므로 얇은 소형 라디에이터는 대형 공랭보다 불리할 수 있고, 펌프 소음과 펌프 고장이라는 실패 지점이 하나 더 생긴다는 점도 함께 봐야 합니다.",
    lookFor:
      "제품 스펙표의 라디에이터 규격과 두께, 펌프 회전수, 튜브 길이, 케이스 장착 호환 목록을 봅니다. 리뷰에서는 소음 수준을 같게 맞춘 조건의 온도 비교와 펌프 소음 측정치를 확인합니다.",
    example: "360mm 라디에이터 · 120mm 팬 3개 · 펌프 PWM 제어",
    related: ["heatsink-fin", "vapor-chamber", "fan-curve", "case-pressure"],
    sources: [hardwareSources.heatSink, hardwareSources.computerFan],
  },
  {
    id: "fan-airflow-pressure",
    term: "풍량과 정압",
    aliases: ["에어플로우", "Static Pressure", "풍압"],
    category: "열과 소음",
    definition:
      "풍량은 저항이 거의 없을 때 옮기는 공기의 양이고, 정압은 저항을 이기고 공기를 밀어내는 힘입니다. 두 값은 하나의 팬 곡선 위 양 끝점이며, 실제 동작점은 팬 곡선과 장착 대상의 저항 곡선이 만나는 지점에서 정해집니다.",
    whyItMatters:
      "CFM 숫자만 비교하면 라디에이터나 촘촘한 히트싱크에서 성능이 기대보다 낮은 이유를 설명하지 못합니다. 저항이 큰 곳에는 정압이 높은 팬을, 트인 케이스 흡배기에는 풍량 위주 팬을 써야 같은 소음에서 더 많은 공기를 실제로 통과시킬 수 있습니다.",
    lookFor:
      "팬 스펙표의 최대 풍량(CFM 또는 m³/h)과 최대 정압(mmH2O), 회전수 범위, 소음 수치를 한 세트로 봅니다. 리뷰에서는 라디에이터나 히트싱크에 붙인 상태로 측정한 소음 대비 온도 그래프가 실제 동작점을 보여 줍니다.",
    example: "최대 풍량 60CFM · 최대 정압 2.5mmH2O · 500~2000rpm",
    related: ["heatsink-fin", "case-pressure", "fan-curve", "noise-dba"],
    sources: [hardwareSources.computerFan, hardwareSources.heatSink],
  },
  {
    id: "case-pressure",
    term: "양압과 음압",
    aliases: ["케이스 압력", "Positive Pressure", "음압 세팅"],
    category: "열과 소음",
    definition:
      "케이스 안으로 들어오는 흡기량이 밖으로 나가는 배기량보다 많으면 양압, 그 반대면 음압이 됩니다. 양압에서는 공기가 필터를 거친 흡기구로만 들어오고, 음압에서는 케이스의 틈새로도 빨려 들어와 먼지가 여과 없이 유입됩니다.",
    whyItMatters:
      "팬을 많이 달수록 시원해진다고 보면 먼지와 소음에서 손해를 봅니다. 양압과 음압의 온도 차이는 대체로 작고 실질적인 차이는 먼지 유입 경로와 청소 주기에서 나타나므로, 필터가 있는 흡기 쪽을 조금 우세하게 두는 편이 유지 관리에 유리합니다.",
    lookFor:
      "케이스의 흡기와 배기 팬 개수, 장착 위치, 먼지 필터가 어느 면에 있는지 확인합니다. 실제 상태는 몇 주 사용한 뒤 필터가 없는 틈새에 먼지가 쌓였는지, 얇은 종이가 틈에서 안쪽으로 빨려 드는지로 판단합니다.",
    example: "흡기 3 · 배기 2 · 전면 먼지 필터 (약한 양압)",
    related: ["fan-airflow-pressure", "fan-curve", "heat-transfer-path"],
    sources: [hardwareSources.computerFan, hardwareSources.computerFormFactor],
  },
  {
    id: "fan-curve",
    term: "팬 커브",
    aliases: ["Fan Curve", "팬 제어 곡선", "팬 프로파일"],
    category: "열과 소음",
    definition:
      "기준 온도 값에 대응하는 팬 회전수를 미리 정해 둔 제어 곡선으로, 보통 PWM 신호의 듀티 비율로 지정합니다. 어떤 센서를 기준으로 삼을지, 구간별 기울기를 얼마로 둘지, 반응 지연을 얼마나 줄지까지 함께 설정합니다.",
    whyItMatters:
      "회전수를 낮게만 두면 조용해진다고 보면 오히려 소음이 더 거슬립니다. 사람 귀는 절대 음량보다 변화에 민감해서 온도가 오르내릴 때 회전수가 자주 출렁이면 낮은 회전수에서도 신경 쓰이므로, 기울기를 완만하게 하고 지연 시간을 넣는 편이 낫습니다.",
    lookFor:
      "BIOS/UEFI의 팬 제어 화면이나 메인보드 유틸리티에서 곡선을 편집하고 기준 센서를 지정합니다. 부하 중 회전수와 온도를 모니터링 도구로 함께 기록하면 곡선이 어느 구간에서 진동하는지 눈에 보입니다.",
    example: "40℃ 30% → 65℃ 55% → 85℃ 100% · 반응 지연 3초",
    related: [
      "noise-dba",
      "fan-airflow-pressure",
      "thermal-throttling",
      "monitoring-tool",
    ],
    sources: [
      hardwareSources.computerFan,
      hardwareSources.pulseWidthModulation,
    ],
  },
  {
    id: "noise-dba",
    term: "소음(dBA)",
    aliases: ["dBA", "소음도", "A 가중 음압 레벨"],
    category: "열과 소음",
    definition:
      "음압 수준을 로그 척도로 나타낸 뒤 사람 귀의 주파수 감도를 반영한 A 가중을 적용한 값입니다. 로그 척도이므로 값의 차이가 배수 관계를 뜻하고, 같은 소음원이 두 개로 늘어도 합은 두 배가 아니라 약 3dB 증가에 그칩니다.",
    whyItMatters:
      "제조사 표기 dBA를 그대로 비교하면 체감과 어긋납니다. 측정 거리와 배경 소음 조건이 다르면 값이 크게 달라지고, A 가중은 저주파를 낮게 계산하므로 펌프의 웅웅거림이나 팬 진동음처럼 실제로 거슬리는 성분이 수치에 잘 드러나지 않습니다.",
    lookFor:
      "제품 스펙표의 소음 수치와 함께 적힌 측정 거리, 회전수 조건을 반드시 같이 봅니다. 리뷰에서는 조용한 환경에서 동일 거리로 측정한 회전수별 소음 그래프와 주파수 스펙트럼을 확인합니다.",
    example: "1m 거리 기준 32dBA @ 1500rpm",
    related: ["fan-curve", "fan-airflow-pressure", "aio-liquid-cooler"],
    sources: [hardwareSources.decibel, hardwareSources.computerFan],
  },
  {
    id: "thermal-throttling",
    term: "열 스로틀링",
    aliases: ["Thermal Throttling", "온도 스로틀링", "발열 성능 저하"],
    category: "열과 소음",
    definition:
      "칩이 미리 정해진 온도 한계에 닿으면 클럭과 전압을 낮춰 발열을 줄이는 보호 동작입니다. 비슷한 모양의 클럭 하락은 전력 한계나 전류 한계에서도 일어나므로, 어떤 한계에 걸렸는지 구분하지 않으면 엉뚱한 대책을 세우게 됩니다.",
    whyItMatters:
      "온도가 한계 근처라는 이유만으로 불량이라고 판단하는 경우가 많지만, 요즘 부스트 설계는 한계에 붙어 동작하는 것이 정상 범위입니다. 문제는 절대 온도가 아니라 지속 부하에서 클럭과 프레임이 시간에 따라 계속 내려가는지로 판단합니다.",
    lookFor:
      "모니터링 도구에서 클럭과 온도, 전력 그래프를 같은 시간축에 놓고 어떤 한계에 닿을 때 클럭이 꺾이는지 봅니다. 일부 도구와 BIOS는 스로틀 원인을 온도·전력·전류 플래그로 직접 표시합니다.",
    example: "Thermal Limit 플래그 ON · 지속 부하 중 클럭 하락",
    related: ["tdp", "boost-clock", "fan-curve", "thermal-delta"],
    sources: [
      hardwareSources.thermalDesignPower,
      hardwareSources.dynamicFrequencyScaling,
    ],
  },
  {
    id: "thermal-delta",
    term: "온도 차(ΔT)",
    aliases: ["델타 온도", "ΔT", "온도 상승 폭"],
    category: "열과 소음",
    definition:
      "부품 온도에서 주변 흡기 공기의 온도를 뺀 값으로, 냉각 성능을 실내 온도와 분리해 비교하기 위한 지표입니다. 같은 쿨러라면 방 온도가 올라갈 때 절대 온도는 그만큼 따라 오르지만 ΔT는 대체로 비슷한 수준으로 유지됩니다.",
    whyItMatters:
      "겨울과 여름의 코어 온도를 그대로 비교해 쿨러가 나빠졌다고 판단하는 오해가 흔합니다. ΔT로 보면 실내 온도 변화를 걷어낼 수 있고, ΔT가 예전보다 커졌을 때만 서멀 열화나 먼지 막힘처럼 냉각 경로의 실제 문제를 의심하면 됩니다.",
    lookFor:
      "모니터링 도구의 부품 온도와 함께 케이스 흡기 쪽 온도를 메인보드 센서나 별도 온도계로 기록해 차이를 계산합니다. 쿨러 리뷰는 대부분 측정 시 실내 온도를 명시하거나 처음부터 ΔT 기준으로 그래프를 그립니다.",
    example: "코어 78℃ − 흡기 24℃ = ΔT 54K",
    related: [
      "heat-transfer-path",
      "thermal-interface",
      "fan-curve",
      "thermal-throttling",
    ],
    sources: [
      hardwareSources.thermalDesignPower,
      hardwareSources.thermalInterfaceMaterial,
    ],
  },
  {
    id: "panel-tn-va-ips",
    term: "TN·VA·IPS",
    aliases: ["액정 패널 방식", "LCD panel type", "TN/VA/IPS"],
    category: "디스플레이 패널",
    definition:
      "LCD 액정 분자를 어떻게 배열하고 구동하는지에 따라 나뉘는 세 가지 패널 유형입니다. TN은 액정을 비틀어 통과광을 조절하고, VA는 수직 배향된 액정을 기울여 차광 성능을 높이며, IPS는 액정을 화면과 평행하게 회전시켜 보는 각도에 따른 색과 감마 변화를 줄입니다.",
    whyItMatters:
      "세 유형은 명암비와 시야각, 응답 시간에서 서로 다른 절충을 하므로 용도에 맞춰 골라야 합니다. IPS가 항상 우월하다는 오해가 흔하지만 정면 기준 네이티브 명암비는 대체로 VA가 높고, IPS는 검정이 들뜨는 IPS 글로우가 함께 따라옵니다.",
    lookFor:
      "제품 스펙표의 패널 형식 항목에 TN, VA, IPS 또는 Fast IPS 같은 파생 표기가 적힙니다. 측정 리뷰에서는 네이티브 명암비 수치와 시야각별 색편차, 응답 시간 히트맵을 함께 봅니다.",
    example: "패널: Fast IPS · 명암비 1000:1 · 시야각 178°/178°",
    related: [
      "contrast-ratio",
      "response-time-gtg",
      "backlight",
      "panel-uniformity",
      "oled-panel",
    ],
    sources: [hardwareSources.ipsPanel, hardwareSources.lcd],
  },
  {
    id: "oled-panel",
    term: "OLED와 QD-OLED",
    aliases: ["유기 발광 다이오드", "OLED", "QD-OLED"],
    category: "디스플레이 패널",
    definition:
      "화소가 스스로 빛을 내는 자발광 디스플레이로, 백라이트가 없어 화소 단위로 완전히 꺼집니다. QD-OLED는 청색 OLED 발광층 위에 퀀텀닷 변환층을 얹어 적색과 녹색을 만들며, 컬러 필터로 빛을 깎아 내는 방식보다 색영역을 유지하기에 유리합니다.",
    whyItMatters:
      "화소 단위 소등 덕분에 검정이 사실상 0에 가까워 명암비가 압도적이지만, 밝기 특성은 LCD와 다릅니다. OLED가 무조건 더 밝다는 오해가 흔한데 전체 화면 흰색을 지속하는 휘도는 대개 고성능 LCD 쪽이 높습니다.",
    lookFor:
      "스펙표의 패널 형식과 창 크기별 피크 휘도 표기, 리뷰의 화면 평균 밝기별 휘도 측정 그래프에서 확인합니다. 서브픽셀 배열은 확대 사진이나 텍스트 색번짐 항목에서 드러납니다.",
    example: "QD-OLED · 3% 창 피크 1000nit · 전체 화면 약 250nit",
    related: [
      "burn-in",
      "contrast-ratio",
      "luminance-nit",
      "hdr-standard",
      "panel-coating",
    ],
    sources: [hardwareSources.oled, hardwareSources.screenBurnIn],
  },
  {
    id: "mini-led-fald",
    term: "미니LED와 로컬 디밍",
    aliases: ["미니LED 백라이트", "FALD", "로컬 디밍"],
    category: "디스플레이 패널",
    definition:
      "백라이트를 여러 구역으로 나누고 화면 내용에 따라 구역별 밝기를 따로 조절하는 방식입니다. 직하형 로컬 디밍은 패널 뒤 전면에 작은 LED를 깔아 구역 수를 늘리고, 어두운 영역의 광원을 낮춰 LCD의 낮은 네이티브 명암비를 보완합니다.",
    whyItMatters:
      "구역 수만 보고 고르면 실패합니다. 밝은 물체 주변이 뿌옇게 번지는 블루밍은 구역 수뿐 아니라 제어 알고리즘과 확산 구조에 좌우되고, 구역이 적은 엣지형 디밍은 화면 전체가 함께 어두워져 HDR 표현이 무너집니다.",
    lookFor:
      "스펙표의 로컬 디밍 존 개수와 백라이트 배치 방식, 즉 직하형인지 엣지형인지를 봅니다. 리뷰에서는 별 필드나 십자 패턴 사진의 블루밍 정도와 디밍 켬끔 명암비 비교를 확인합니다.",
    example: "Mini LED 직하형 · 로컬 디밍 1152존",
    related: [
      "backlight",
      "contrast-ratio",
      "hdr-standard",
      "luminance-nit",
      "panel-uniformity",
    ],
    sources: [hardwareSources.backlight, hardwareSources.lcd],
  },
  {
    id: "backlight",
    term: "백라이트",
    aliases: ["백라이트 유닛", "BLU", "Backlight"],
    category: "디스플레이 패널",
    definition:
      "스스로 빛을 내지 못하는 LCD 뒤에서 광원을 공급하는 층입니다. 오늘날에는 청색 LED에 형광체나 퀀텀닷을 씌워 백색광을 만들고, 도광판과 확산판을 거쳐 화면 전면에 고르게 퍼뜨린 뒤 액정과 컬러 필터가 그 빛을 깎아 화면을 만듭니다.",
    whyItMatters:
      "백라이트는 최대 휘도와 검정 수준, 색영역, 플리커를 한꺼번에 결정합니다. 패널 종류만 보면 색이 정해진다는 오해가 흔하지만 같은 IPS라도 일반 LED 백라이트와 퀀텀닷 백라이트는 색영역이 크게 달라집니다.",
    lookFor:
      "스펙표의 백라이트 배치와 광원 표기, 밝기 조절 방식이 DC인지 PWM인지를 확인합니다. 리뷰에서는 회색 화면 균일도 맵과 밝기 단계별 플리커 파형 측정을 봅니다.",
    example: "엣지형 W-LED · 퀀텀닷 필름 · DC 디밍",
    related: [
      "panel-tn-va-ips",
      "mini-led-fald",
      "color-gamut",
      "luminance-nit",
      "pwm-flicker",
    ],
    sources: [hardwareSources.backlight, hardwareSources.lcd],
  },
  {
    id: "contrast-ratio",
    term: "명암비",
    aliases: ["명암 대비", "Contrast Ratio", "네이티브 명암비"],
    category: "디스플레이 패널",
    definition:
      "같은 조건에서 잰 최대 백색 휘도와 최소 흑색 휘도의 비입니다. 로컬 디밍이 개입하지 않은 상태의 값을 네이티브 명암비라 부르고, 화면을 격자로 나눠 재는 ANSI 방식과 전체 화면을 흰색 검정으로 번갈아 재는 방식은 값이 다르게 나옵니다.",
    whyItMatters:
      "명암비는 체감 화질에 가장 크게 기여하지만 스펙표의 동적 명암비는 비교에 쓸 수 없습니다. 백라이트를 끈 상태를 흑색으로 삼아 수백만 대 1로 부풀린 수치이며, 실제로 봐야 할 값은 네이티브 또는 ANSI 명암비입니다.",
    lookFor:
      "스펙표에서 명암비와 동적 명암비 항목을 구분해 읽고, 측정 리뷰의 네이티브 명암비와 로컬 디밍 적용 명암비를 비교합니다. 어두운 방에서 검정 화면을 띄워 얼마나 들뜨는지로도 가늠할 수 있습니다.",
    example: "명암비 3000:1 (동적 명암비 80,000,000:1)",
    related: [
      "panel-tn-va-ips",
      "oled-panel",
      "mini-led-fald",
      "luminance-nit",
      "gamma",
    ],
    sources: [hardwareSources.contrastRatio, hardwareSources.lcd],
  },
  {
    id: "gamma",
    term: "감마",
    aliases: ["감마 곡선", "Gamma", "톤 응답 곡선"],
    category: "디스플레이 패널",
    definition:
      "입력 신호 값과 실제 화면 휘도의 관계를 나타내는 지수형 전달 함수입니다. sRGB 환경은 대략 2.2를 기준으로 삼으며, 값이 기준보다 크면 중간 톤이 어둡게 작아지면 들떠 보여 전체 밝기가 아니라 계조 배분이 달라집니다.",
    whyItMatters:
      "감마가 어긋나면 어두운 장면의 디테일이 뭉치거나 사진이 전체적으로 뿌옇게 보입니다. 화면이 어두우면 밝기를 올리면 된다는 대응은 틀릴 수 있는데, 원인이 감마 편차라면 밝기 조절은 중간 톤 왜곡을 그대로 남깁니다.",
    lookFor:
      "모니터 OSD의 감마 프리셋 항목과 운영체제의 색 프로파일 설정에서 현재 값을 확인합니다. 리뷰에서는 감마 추적 그래프와 계조별 편차 표, 감마 테스트 패턴 이미지로 실제 값을 가늠합니다.",
    example: "감마 프리셋 2.2 · 측정 평균 2.15",
    related: [
      "contrast-ratio",
      "display-calibration",
      "color-management-icc",
      "delta-e",
      "hdr-standard",
    ],
    sources: [hardwareSources.gammaCorrection, hardwareSources.contrastRatio],
  },
  {
    id: "color-gamut",
    term: "색영역",
    aliases: ["색재현율", "Color Gamut", "색역"],
    category: "디스플레이 패널",
    definition:
      "디스플레이가 실제로 표현할 수 있는 색의 범위를 색도 좌표 위의 영역으로 나타낸 것입니다. sRGB, DCI-P3, Adobe RGB 같은 표준 영역과 비교해 얼마나 덮는지를 뜻하는 커버리지와 얼마나 넘어서는지를 뜻하는 볼륨을 구분해 말합니다.",
    whyItMatters:
      "색영역이 넓다고 색이 정확해지지는 않습니다. sRGB로 제작된 콘텐츠를 넓은 색영역 화면에 보정 없이 띄우면 채도가 과장되므로, sRGB 클램프 모드나 색 관리 중 하나는 반드시 받쳐 줘야 합니다.",
    lookFor:
      "스펙표의 DCI-P3 95퍼센트 같은 표기에서 기준 색공간과 커버리지 볼륨 구분을 확인합니다. 리뷰의 CIE 색도도 그래프와 OSD에 sRGB 에뮬레이션 모드가 있는지를 함께 봅니다.",
    example: "DCI-P3 커버리지 98% · sRGB 볼륨 145%",
    related: [
      "color-management-icc",
      "delta-e",
      "color-bit-depth",
      "backlight",
      "display-calibration",
    ],
    sources: [hardwareSources.gamut, hardwareSources.srgb],
  },
  {
    id: "color-bit-depth",
    term: "색심도",
    aliases: ["비트 심도", "Color Depth", "계조 비트"],
    category: "디스플레이 패널",
    definition:
      "채널당 몇 비트로 계조를 나누는지를 뜻합니다. 8비트는 채널당 256단계, 10비트는 1024단계를 가지며 세 채널을 곱해 전체 색 수가 정해집니다. 패널이 8비트여도 프레임을 교대로 흔드는 FRC를 써서 10비트에 가까운 계조를 흉내내기도 합니다.",
    whyItMatters:
      "계조가 모자라면 그라데이션에 띠가 생기는 밴딩이 나타납니다. 10비트 지원이라는 표기만 믿으면 곤란한데 실제로는 8비트에 FRC를 더한 패널일 수 있고, 링크 대역폭이 부족하면 크로마 서브샘플링으로 떨어져 전송 계조가 줄어듭니다.",
    lookFor:
      "스펙표의 색상 항목에서 8bit+FRC와 네이티브 10bit 표기를 구분해 읽습니다. GPU 제어판의 출력 색심도 설정과 운영체제 디스플레이 정보에서 현재 링크가 몇 비트로 잡혔는지 확인합니다.",
    example: "10bit (8bit+FRC) · 약 10.7억 색",
    related: [
      "color-gamut",
      "dsc",
      "chroma-subsampling",
      "link-bandwidth",
      "gamma",
    ],
    sources: [
      hardwareSources.colorDepth,
      hardwareSources.displayStreamCompression,
    ],
  },
  {
    id: "delta-e",
    term: "ΔE 색 정확도",
    aliases: ["색차", "Delta E", "ΔE"],
    category: "디스플레이 패널",
    definition:
      "목표 색과 실제로 표시된 색의 차이를 하나의 수치로 나타낸 색차 지표입니다. 균등 색공간 위의 거리로 계산하며 ΔE76, ΔE94, ΔE2000처럼 공식마다 결과가 달라 같은 화면이라도 어떤 식으로 쟀는지에 따라 숫자가 바뀝니다.",
    whyItMatters:
      "값이 작을수록 기준색에 가깝고 대체로 1 안팎이면 나란히 두고도 구분하기 어렵다고 봅니다. 다만 평균만 보면 오해하기 쉬운데, 특정 색에서만 크게 튀면 평균이 낮아도 피부톤이 어긋나 보이므로 최댓값도 함께 봐야 합니다.",
    lookFor:
      "리뷰의 색 정확도 표에서 평균과 최대 ΔE, 사용한 공식, 대상 색공간을 함께 확인합니다. 캘리브레이션 소프트웨어의 검증 리포트에도 패치별 ΔE 목록이 그대로 나옵니다.",
    example: "sRGB 기준 평균 ΔE2000 0.8 · 최대 2.4",
    related: [
      "display-calibration",
      "color-management-icc",
      "color-gamut",
      "gamma",
      "panel-uniformity",
    ],
    sources: [hardwareSources.colorDifference, hardwareSources.srgb],
  },
  {
    id: "color-management-icc",
    term: "ICC 프로파일과 색 관리",
    aliases: ["색 관리", "ICC Profile", "컬러 매니지먼트"],
    category: "디스플레이 패널",
    definition:
      "장치가 실제로 내는 색을 기술해 둔 파일이 ICC 프로파일이고, 색 관리는 이 프로파일을 이용해 원본 색공간의 값을 그 장치의 값으로 변환하는 과정입니다. 변환은 운영체제의 색 관리 모듈과 이를 지원하는 애플리케이션이 수행합니다.",
    whyItMatters:
      "색 관리를 하지 않는 앱은 프로파일을 무시하고 값을 그대로 내보내므로 넓은 색영역 화면에서 sRGB 이미지가 과채도로 보입니다. 프로파일만 설치하면 모든 앱의 색이 맞는다는 오해가 흔하지만 앱이 대응해야 적용됩니다.",
    lookFor:
      "Windows 색 관리 설정이나 macOS 시스템 설정의 디스플레이 프로파일 목록에서 지금 적용된 ICC 파일을 확인합니다. 같은 이미지를 브라우저와 기본 뷰어로 나란히 열어 채도 차이로 대응 여부를 가늠합니다.",
    example: "프로파일: sRGB IEC61966-2.1 (기본값)",
    related: [
      "color-gamut",
      "display-calibration",
      "delta-e",
      "gamma",
      "color-bit-depth",
    ],
    sources: [hardwareSources.iccProfile, hardwareSources.srgb],
  },
  {
    id: "display-calibration",
    term: "캘리브레이션",
    aliases: ["색 보정", "Calibration", "모니터 캘리브레이션"],
    category: "디스플레이 패널",
    definition:
      "측정기로 화면의 색과 계조를 재어 목표 기준에 맞추는 작업입니다. OSD와 그래픽 카드 LUT로 백색점과 휘도, 감마를 조정하는 단계와, 남은 오차를 기술한 ICC 프로파일을 만들어 색 관리에 넘기는 특성화 단계로 나뉩니다.",
    whyItMatters:
      "측정기 없이 눈으로 맞춘 값은 기준이 아니라 취향입니다. 인터넷에서 받은 남의 ICC 프로파일을 그대로 쓰면 개체 편차와 노화 때문에 색이 더 틀어질 수 있으므로 같은 모델이라도 자기 화면을 직접 재야 합니다.",
    lookFor:
      "캘리브레이터 소프트웨어의 목표 설정 화면에서 백색점, 휘도, 감마 목표를 지정하고 검증 리포트로 결과를 확인합니다. 하드웨어 캘리브레이션 지원 여부는 스펙표의 내장 LUT 항목에 적힙니다.",
    example: "목표: D65 · 120cd/m² · 감마 2.2",
    related: [
      "color-management-icc",
      "delta-e",
      "gamma",
      "luminance-nit",
      "color-gamut",
    ],
    sources: [hardwareSources.iccProfile, hardwareSources.colorDifference],
  },
  {
    id: "hdr-standard",
    term: "HDR 규격",
    aliases: ["하이 다이내믹 레인지", "HDR10", "DisplayHDR"],
    category: "디스플레이 패널",
    definition:
      "SDR보다 넓은 휘도 범위와 색영역을 전달하기 위한 규격군입니다. HDR10은 절대 휘도를 지정하는 PQ 전달 함수를 쓰고 콘텐츠의 밝기 정보를 메타데이터로 함께 보내며, 장면마다 메타데이터를 갱신하는 방식과 방송용 HLG도 함께 쓰입니다.",
    whyItMatters:
      "HDR 신호를 받는 것과 HDR을 제대로 보여 주는 것은 다릅니다. 로컬 디밍도 자발광도 없이 최저 등급 인증만 받은 화면에서 HDR을 켜면 화면이 뿌옇거나 어두워져 오히려 SDR보다 못한 결과가 나오기도 합니다.",
    lookFor:
      "스펙표의 지원 규격과 인증 등급 표기를 보고, 운영체제의 HDR 사용 설정에서 실제 활성 여부를 확인합니다. 리뷰에서는 창 크기별 피크 휘도와 EOTF 추적 그래프가 실제 능력을 보여 줍니다.",
    example: "HDR10 지원 · DisplayHDR 600 · 디밍 존 384",
    related: [
      "luminance-nit",
      "mini-led-fald",
      "contrast-ratio",
      "color-gamut",
      "oled-panel",
    ],
    sources: [hardwareSources.hdrVideo, hardwareSources.candelaPerSquareMetre],
  },
  {
    id: "luminance-nit",
    term: "휘도(nit)",
    aliases: ["밝기", "nit", "cd/m²"],
    category: "디스플레이 패널",
    definition:
      "단위 면적이 특정 방향으로 내보내는 빛의 세기이며 1nit는 1cd/m²와 같습니다. 화면이 얼마나 밝게 보이는지를 나타내는 값으로, 조명이 표면에 도달하는 양을 재는 조도(lux)와는 측정 대상이 다른 별개의 물리량입니다.",
    whyItMatters:
      "피크 휘도 수치는 측정 창 크기와 지속 시간에 따라 크게 달라집니다. 1000nit 지원이라는 표기가 전체 화면을 그 밝기로 계속 유지한다는 뜻은 아니며, 특히 자발광 패널은 밝은 영역 비율이 커질수록 휘도가 내려갑니다.",
    lookFor:
      "스펙표의 밝기 항목은 nit 또는 cd/m²로 적히고 HDR 피크는 대개 별도 표기됩니다. 리뷰에서는 창 크기별 휘도 측정표와 시간이 지남에 따라 휘도가 유지되는지를 보여 주는 그래프를 봅니다.",
    example: "SDR 350cd/m² · HDR 피크 1000nit (10% 창)",
    related: [
      "contrast-ratio",
      "hdr-standard",
      "backlight",
      "oled-panel",
      "display-calibration",
    ],
    sources: [hardwareSources.candelaPerSquareMetre, hardwareSources.hdrVideo],
  },
  {
    id: "panel-uniformity",
    term: "균일도",
    aliases: ["화면 균일도", "Uniformity", "밝기 편차"],
    category: "디스플레이 패널",
    definition:
      "같은 신호를 넣었을 때 화면 전 영역의 휘도와 색이 얼마나 고르게 나오는지를 뜻합니다. 백라이트 배치와 확산 구조, 액정 셀의 제조 편차 때문에 가장자리가 어둡거나, 회색 화면에 얼룩과 세로줄이 보이거나, 구역마다 색온도가 다른 형태로 나타납니다.",
    whyItMatters:
      "균일도는 개체마다 달라 같은 모델이라도 편차가 큽니다. 스펙표에 적히지 않는 항목이라 리뷰 점수만 믿을 수 없고, 어두운 배경 작업이나 사진 보정처럼 넓은 단색을 보는 용도라면 수령 직후 직접 확인해야 합니다.",
    lookFor:
      "어두운 방에서 회색과 검정 전체 화면 패턴을 띄워 얼룩과 백라이트 누출을 눈으로 봅니다. 리뷰에서는 구역별 휘도 편차 백분율 표와 균일도 보정 기능 탑재 여부를 확인합니다.",
    example: "50% 회색 균일도 편차 최대 12% · 보정 기능 있음",
    related: [
      "backlight",
      "mini-led-fald",
      "delta-e",
      "panel-tn-va-ips",
      "display-calibration",
    ],
    sources: [hardwareSources.lcd, hardwareSources.backlight],
  },
  {
    id: "panel-coating",
    term: "패널 코팅",
    aliases: ["표면 처리", "안티글레어", "Anti-Glare"],
    category: "디스플레이 패널",
    definition:
      "화면 맨 앞면의 표면 처리로, 빛을 흩뜨리는 안티글레어와 거울처럼 되비추는 글로시로 나뉩니다. 헤이즈 값이 클수록 반사상이 흐려지지만 화소에서 나온 빛도 함께 산란되어 검정이 들뜨거나 텍스트 경계가 무뎌질 수 있습니다.",
    whyItMatters:
      "코팅 선택은 화질 등급이 아니라 설치 환경 문제입니다. 창을 마주 보는 자리에서 글로시 화면을 쓰면 반사상이 콘텐츠를 덮고, 반대로 조명이 통제된 어두운 방에서는 강한 무광 코팅이 검정 들뜸과 표면 반짝임으로 손해가 됩니다.",
    lookFor:
      "스펙표의 표면 처리 항목에서 안티글레어와 헤이즈 수치, 글로시 여부를 확인합니다. 리뷰의 반사 측정 사진과 화면을 끈 상태에서 주변이 얼마나 또렷하게 비치는지로 성격을 가늠합니다.",
    example: "표면 처리: 안티글레어 헤이즈 25% · 경도 3H",
    related: [
      "contrast-ratio",
      "oled-panel",
      "panel-uniformity",
      "luminance-nit",
      "backlight",
    ],
    sources: [hardwareSources.lcd, hardwareSources.oled],
  },
  {
    id: "burn-in",
    term: "번인",
    aliases: ["잔상", "Burn-in", "화면 열화"],
    category: "디스플레이 패널",
    definition:
      "화면 일부가 오래 고정된 밝기로 켜져 발광 소자가 국부적으로 열화하면서 잔상이 영구히 남는 현상입니다. 자발광 패널에서 발광층 수명이 색상마다 다르게 줄어들며 생기고, 전원을 껐다 켜도 사라지지 않는 점에서 일시적 이미지 리텐션과 구분됩니다.",
    whyItMatters:
      "번인은 사용 시간이 아니라 같은 화소가 누적한 발광량에 좌우됩니다. OLED는 몇 년 쓰면 무조건 번인이 온다는 말은 부정확하며, 고정된 UI를 높은 밝기로 장시간 띄우는 사용 패턴이 실제 위험 요인입니다.",
    lookFor:
      "제조사 보증 약관에서 번인 보상 포함 여부와 보장 기간을 먼저 확인합니다. 모니터 OSD의 픽셀 새로 고침과 화면 이동, 로고 밝기 조절 항목과 누적 사용 시간 카운터에서 관리 기능을 볼 수 있습니다.",
    example: "패널 번인 3년 보증 · 픽셀 리프레시 4시간마다",
    related: [
      "oled-panel",
      "luminance-nit",
      "panel-uniformity",
      "contrast-ratio",
      "rma-warranty",
    ],
    sources: [hardwareSources.screenBurnIn, hardwareSources.oled],
  },
  {
    id: "resolution-ppi",
    term: "해상도와 PPI",
    aliases: ["해상도", "픽셀 밀도", "PPI"],
    category: "디스플레이 신호",
    definition:
      "해상도는 화면을 이루는 가로세로 픽셀 수이고, PPI는 그 픽셀이 1인치 안에 몇 개 들어가는지를 나타내는 밀도입니다. 대각선 픽셀 수를 인치 단위 대각선 길이로 나눠 구하므로, 같은 해상도라도 화면이 커지면 PPI는 낮아집니다.",
    whyItMatters:
      "해상도가 높으면 무조건 선명하다고 알면 32인치 4K와 27인치 4K를 같은 화면으로 착각합니다. PPI가 오르면 같은 배율에서 글자가 작아져 스케일링 설정이 따라와야 하고, GPU가 그려야 할 픽셀 수도 늘어 프레임 타임에 영향을 줍니다.",
    lookFor:
      "제품 스펙표의 해상도와 화면 크기 두 항목을 함께 보고 PPI를 직접 계산합니다. OS 디스플레이 설정의 해상도 목록과 권장 배율, 리뷰의 서브픽셀 확대 사진이 실제 밀도를 보여 줍니다.",
    example: "3840×2160 · 27인치 · 약 163 PPI",
    related: [
      "display-scaling",
      "aspect-ratio",
      "link-bandwidth",
      "frame-time",
    ],
    sources: [hardwareSources.pixelDensity],
  },
  {
    id: "aspect-ratio",
    term: "화면비와 곡률",
    aliases: ["화면비", "종횡비", "aspect ratio"],
    category: "디스플레이 신호",
    definition:
      "화면비는 가로와 세로 픽셀 수의 비율을 16:9, 21:9, 32:9처럼 적은 값입니다. 곡률은 화면이 이루는 원호의 반지름을 밀리미터로 표기한 것이라 1000R은 반지름 1000mm 원의 일부라는 뜻이며, 숫자가 작을수록 더 많이 휘어 있습니다.",
    whyItMatters:
      "곡률 숫자가 클수록 많이 휜다고 오해하기 쉽지만 실제로는 반대입니다. 화면비는 게임의 시야 처리와 창 분할 방식까지 바꾸므로, 21:9 패널에서 16:9 콘텐츠에 좌우 검은 띠가 생기는 것을 제품 결함으로 오인하지 않아야 합니다.",
    lookFor:
      "스펙표의 화면비, 해상도, 곡률 표기를 같이 확인합니다. OS 디스플레이 설정의 해상도 목록에 그 비율의 네이티브 값이 있는지, 게임이 해당 화면비를 지원하는지도 봅니다.",
    example: "3440×1440 · 21:9 · 1800R",
    related: [
      "resolution-ppi",
      "display-scaling",
      "vesa-mount",
      "link-bandwidth",
    ],
    sources: [hardwareSources.displayAspectRatio],
  },
  {
    id: "display-scaling",
    term: "디스플레이 스케일링",
    aliases: ["스케일링", "DPI 배율", "HiDPI"],
    category: "디스플레이 신호",
    definition:
      "OS가 UI를 물리 픽셀이 아니라 논리 좌표로 그린 뒤 지정한 배율만큼 키워 출력하는 방식입니다. 200%처럼 정수배면 논리 픽셀이 픽셀 격자에 정확히 맞지만, 125%나 150%에서는 보간이 생겨 앱에 따라 글자 경계가 흐려질 수 있습니다.",
    whyItMatters:
      "고해상도 패널에서 글자가 작다고 해상도를 낮추면 비네이티브 신호가 되어 화면 전체가 뭉갭니다. 배율을 올리는 것과 해상도를 낮추는 것은 전혀 다른 조작이며, 배율만 바꾸면 GPU가 렌더링하는 픽셀 수는 그대로입니다.",
    lookFor:
      "Windows 디스플레이 설정의 배율 항목과 권장 값, macOS 디스플레이의 해상도 옵션에서 현재 상태를 확인합니다. 앱이 배율을 제대로 지원하는지는 글자와 아이콘 가장자리를 확대해 보면 드러납니다.",
    example: "3840×2160 · 배율 150% · 논리 2560×1440",
    related: ["resolution-ppi", "aspect-ratio", "upscaling"],
    sources: [hardwareSources.imageScaling, hardwareSources.pixelDensity],
  },
  {
    id: "refresh-rate",
    term: "주사율",
    aliases: ["재생 빈도", "refresh rate"],
    category: "디스플레이 신호",
    definition:
      "화면이 1초에 몇 번 새 프레임으로 갱신되는지를 Hz로 나타낸 값입니다. 60Hz는 약 16.7ms마다, 144Hz는 약 6.9ms마다 한 번씩 다시 그리므로, 주사율이 오르면 새 정보가 화면에 나타날 때까지의 대기 구간이 짧아집니다.",
    whyItMatters:
      "주사율만 올리면 무조건 부드러워진다고 여기지만 GPU가 그만큼의 프레임을 내지 못하면 체감 차이는 줄어듭니다. 또 연결만으로 최댓값이 자동 적용되지 않아, OS 설정이나 케이블 한계 탓에 60Hz로 남아 있는 경우가 흔합니다.",
    lookFor:
      "Windows 디스플레이 고급 설정의 재생 빈도, macOS 디스플레이의 주사율 항목에서 현재 값을 확인합니다. 스펙표에서는 최대 주사율과 그 값을 낼 수 있는 포트 조건이 각주로 붙어 있는지 봅니다.",
    example: "2560×1440 · 165Hz · DisplayPort 연결",
    related: ["vrr", "frame-time", "link-bandwidth", "screen-tearing"],
    sources: [hardwareSources.refreshRate],
  },
  {
    id: "vrr",
    term: "가변 주사율",
    aliases: ["VRR", "Adaptive-Sync"],
    category: "디스플레이 신호",
    definition:
      "모니터가 고정 간격 대신 GPU가 프레임을 다 그린 시점에 맞춰 갱신 주기를 늘였다 줄이는 기능입니다. VESA Adaptive-Sync가 표준이고 FreeSync와 G-SYNC Compatible은 그 위의 인증 이름이며, 지원 범위 아래에서는 같은 프레임을 배수로 반복해 범위 안으로 끌어올립니다.",
    whyItMatters:
      "VRR을 켜면 프레임이 올라간다고 오해하지만 성능은 그대로이고 찢어짐과 대기만 줄어듭니다. 지원 범위 하한 아래로 프레임이 떨어질 때 반복 보상이 없는 제품은 다시 찢어지거나 깜빡이므로 범위 표기를 확인해야 합니다.",
    lookFor:
      "모니터 OSD의 Adaptive-Sync 항목과 GPU 제어판의 활성 여부를 함께 확인합니다. 스펙표에는 지원 주사율 범위가 적혀 있어 하한이 얼마인지 바로 짚을 수 있습니다.",
    example: "Adaptive-Sync 48~165Hz · DP 연결에서 활성",
    related: ["refresh-rate", "screen-tearing", "frame-time", "stutter-judder"],
    sources: [hardwareSources.variableRefreshRate],
  },
  {
    id: "response-time-gtg",
    term: "응답 시간(GtG)",
    aliases: ["GtG", "응답 시간", "gray-to-gray"],
    category: "디스플레이 신호",
    definition:
      "픽셀이 한 회색 계조에서 다른 계조로 바뀌는 데 걸리는 시간을 밀리초로 적은 값입니다. 보통 목표 값의 10%에서 90% 구간만 재기 때문에 완전히 안정될 때까지의 시간보다 짧게 나오고, 계조 조합에 따라 값이 크게 달라집니다.",
    whyItMatters:
      "스펙표의 1ms는 가장 빠른 한 조합을 최대 오버드라이브로 측정한 값이라 평균과 다릅니다. 어두운 계조 사이 전환이 느린 패널은 그 표기에도 잔상이 보이므로, 단일 숫자가 아니라 계조별 측정표를 봐야 판단이 섭니다.",
    lookFor:
      "리뷰 사이트의 계조 전환 측정표와 오버슈트 비율 그래프에서 실제 분포를 확인합니다. 스펙표에서는 GtG인지 MPRT인지의 구분과 측정 조건 각주, 오버드라이브 단계 표기를 봅니다.",
    example: "응답 시간 1ms(GtG, 최대 오버드라이브 기준)",
    related: ["overdrive", "mprt", "refresh-rate", "input-lag"],
    sources: [hardwareSources.responseTime],
  },
  {
    id: "mprt",
    term: "MPRT와 지속 흐림",
    aliases: ["MPRT", "지속 흐림", "persistence blur"],
    category: "디스플레이 신호",
    definition:
      "MPRT는 움직이는 물체가 눈에 얼마나 오래 같은 자리에 머무는지를 나타내는 값으로, 픽셀 전환 속도가 아니라 한 프레임이 화면에 표시되는 지속 시간에 좌우됩니다. 표시가 계속 유지되는 방식의 패널에서는 주사율이 올라 프레임 지속 시간이 줄어야 흐림이 줄어듭니다.",
    whyItMatters:
      "GtG가 0에 가까워도 흐림이 남는 이유가 여기에 있습니다. 응답 시간만 보고 잔상 문제를 판단하면 원인을 잘못 짚으며, 흐림을 줄이려면 주사율을 올리거나 검은 프레임 삽입처럼 지속 시간을 끊는 방법이 필요합니다.",
    lookFor:
      "스펙표에서 GtG와 MPRT가 따로 적혀 있는지, MPRT 값에 백라이트 스트로빙 조건이 붙어 있는지 확인합니다. 리뷰에서는 움직이는 시험 패턴을 추적 촬영한 사진이 잔상 길이를 보여 줍니다.",
    example: "MPRT 1ms(스트로빙 켬) · GtG는 별도 표기",
    related: [
      "response-time-gtg",
      "black-frame-insertion",
      "refresh-rate",
      "overdrive",
    ],
    sources: [hardwareSources.responseTime],
  },
  {
    id: "overdrive",
    term: "오버드라이브와 역고스팅",
    aliases: ["오버드라이브", "역고스팅", "overshoot"],
    category: "디스플레이 신호",
    definition:
      "목표 계조에 필요한 전압보다 큰 전압을 잠깐 걸어 픽셀 전환을 앞당기는 패널 구동 방식입니다. 과하게 걸면 픽셀이 목표를 넘어갔다 되돌아오면서 물체 뒤에 밝은 테두리가 남고, 이 현상을 역고스팅 또는 오버슈트라고 부릅니다.",
    whyItMatters:
      "잔상이 보인다고 오버드라이브를 무조건 최댓값에 두면 오히려 흰 테두리가 생겨 더 지저분해집니다. 적정 단계는 주사율에 따라 달라지므로, VRR로 프레임이 오르내리는 환경에서는 가변 오버드라이브 지원 여부가 체감을 좌우합니다.",
    lookFor:
      "모니터 OSD의 Overdrive 또는 Response Time 항목에서 단계를 바꿔 가며 잔상과 테두리를 비교합니다. 리뷰의 오버슈트 비율 표와 주사율별 권장 단계 표가 균형점을 알려 줍니다.",
    example: "OSD Response Time: Normal(오버슈트 적음)",
    related: ["response-time-gtg", "mprt", "vrr", "refresh-rate"],
    sources: [hardwareSources.responseTime, hardwareSources.lcd],
  },
  {
    id: "input-lag",
    term: "입력 지연",
    aliases: ["input lag", "표시 지연"],
    category: "디스플레이 신호",
    definition:
      "입력 장치를 조작한 시점부터 그 결과가 화면 픽셀로 나타날 때까지의 전체 지연입니다. 장치 폴링, OS와 애플리케이션의 프레임 처리, GPU 렌더링, 모니터 내부 신호 처리와 픽셀 전환이 모두 더해지므로 모니터 하나만의 값이 아닙니다.",
    whyItMatters:
      "지연이 크면 모니터 탓부터 하지만 프레임 버퍼링과 수직 동기화 대기가 더 큰 비중일 때가 많습니다. 모니터 쪽 몫을 줄이려면 스케일러를 거치는 화면비 보정이나 후처리 기능을 끄고 네이티브 해상도로 입력해야 합니다.",
    lookFor:
      "리뷰 사이트의 총 입력 지연 측정 그래프에서 주사율별 값과 패널 처리 지연을 따로 확인합니다. 모니터 OSD의 저지연 게임 모드 항목, TV의 ALLM 지원 표기가 같은 역할을 합니다.",
    example: "OSD: Low Input Lag On · TV는 ALLM 지원",
    related: [
      "response-time-gtg",
      "screen-tearing",
      "polling-rate",
      "frame-time",
    ],
    sources: [hardwareSources.responseTime],
  },
  {
    id: "screen-tearing",
    term: "화면 찢어짐",
    aliases: ["테어링", "tearing"],
    category: "디스플레이 신호",
    definition:
      "모니터가 화면을 위에서 아래로 훑어 내보내는 도중에 GPU가 프레임 버퍼를 교체해, 한 화면에 두 프레임의 조각이 함께 나타나는 현상입니다. 경계가 가로선처럼 보이며 프레임 생성 시점과 화면 갱신 시점이 맞지 않아 생깁니다.",
    whyItMatters:
      "수직 동기화를 켜면 사라지지만 GPU가 다음 갱신까지 기다리므로 입력 지연이 늘고 프레임이 계단식으로 떨어질 수 있습니다. 찢어짐과 지연 중 무엇을 줄일지가 맞바꿈이며, VRR은 갱신 시점을 프레임에 맞춰 둘을 함께 완화합니다.",
    lookFor:
      "좌우로 빠르게 도는 장면에서 가로 경계선이 생기는지 보고, 게임의 수직 동기화 옵션과 GPU 제어판의 동기화 설정을 대조합니다. VRR이 실제 활성인지는 모니터 OSD의 표시 항목에서 확인합니다.",
    example: "게임 옵션: V-Sync Off · Adaptive-Sync On",
    related: ["vrr", "refresh-rate", "frame-time", "input-lag"],
    sources: [hardwareSources.screenTearing],
  },
  {
    id: "stutter-judder",
    term: "스터터와 저더",
    aliases: ["스터터", "저더", "judder"],
    category: "디스플레이 신호",
    definition:
      "스터터는 프레임마다 걸리는 시간이 들쭉날쭉해 화면이 순간적으로 멈칫하는 현상입니다. 저더는 콘텐츠의 프레임 레이트가 주사율의 정수배가 아니어서 프레임마다 표시 횟수가 달라질 때 생기는 규칙적인 덜컥거림이며, 24fps 영상을 60Hz로 볼 때가 대표적입니다.",
    whyItMatters:
      "평균 프레임 수가 높아도 프레임 타임이 튀면 체감은 나빠지므로 평균값만 보고 판단하면 안 됩니다. 저더는 성능 부족이 아니라 배수 불일치 문제라서, 주사율을 콘텐츠 배수에 맞추거나 VRR로 갱신 간격을 맞춰야 해결됩니다.",
    lookFor:
      "모니터링 도구의 프레임 타임 그래프에서 평균이 아니라 튀는 구간과 1% low를 봅니다. 영상 저더는 재생기의 주사율 자동 전환 옵션과 OS 해상도 목록의 낮은 주사율 항목으로 확인합니다.",
    example: "24fps → 60Hz: 3:2 반복으로 저더 발생",
    related: ["frame-time", "one-percent-low", "refresh-rate", "vrr"],
    sources: [hardwareSources.refreshRate],
  },
  {
    id: "black-frame-insertion",
    term: "BFI",
    aliases: ["검은 프레임 삽입", "백라이트 스트로빙"],
    category: "디스플레이 신호",
    definition:
      "프레임 사이에 검은 화면이나 백라이트가 꺼진 구간을 끼워 넣어 한 프레임이 눈에 머무는 시간을 줄이는 기법입니다. 픽셀 전환 속도를 바꾸지 않고도 움직임 흐림이 줄며, 백라이트를 짧게 점멸시키는 방식은 스트로빙이라고도 부릅니다.",
    whyItMatters:
      "흐림이 줄어드는 대신 화면이 꺼져 있는 시간이 생겨 휘도가 눈에 띄게 떨어지고, 깜빡임에 민감하면 피로가 커집니다. 또 많은 제품에서 VRR과 동시에 켤 수 없어 찢어짐 대책과 흐림 대책 중 하나를 골라야 합니다.",
    lookFor:
      "모니터 OSD의 Motion Blur Reduction 계열 항목과 그때 잠기는 설정을 확인합니다. 리뷰는 스트로빙을 켠 상태의 휘도 감소량과 크로스토크 사진을 함께 제공합니다.",
    example: "OSD: Motion Blur Reduction On(VRR 동시 사용 불가)",
    related: ["mprt", "refresh-rate", "vrr", "pwm-flicker"],
    sources: [hardwareSources.responseTime, hardwareSources.backlight],
  },
  {
    id: "hdmi-version",
    term: "HDMI 세대",
    aliases: ["HDMI", "HDMI 버전"],
    category: "디스플레이 신호",
    definition:
      "HDMI는 영상과 음성을 한 케이블로 전송하는 인터페이스이며 세대마다 링크 대역폭과 규정 기능이 달라집니다. 2.0 세대까지는 TMDS 방식을 쓰고 2.1 세대에서 FRL 방식으로 바뀌며 대역폭이 크게 늘었고, VRR과 ALLM, eARC 같은 기능도 세대별로 정의됩니다.",
    whyItMatters:
      "포트에 HDMI 2.1이라 적혀 있어도 그 대역폭과 기능 전부를 지원한다는 뜻은 아니라서 기능 목록을 따로 봐야 합니다. 케이블 등급이 낮으면 같은 포트에서도 고주사율 조합이 끊기므로 Ultra High Speed 인증 여부까지 확인해야 합니다.",
    lookFor:
      "제품 스펙표의 포트별 세대 표기와 지원 기능 목록을 봅니다. 연결한 뒤에는 GPU 제어판이나 모니터 OSD의 신호 정보에서 현재 링크 방식과 색 형식을 확인합니다.",
    example: "HDMI 2.1 · 4K 120Hz · VRR/ALLM 지원",
    related: ["link-bandwidth", "dsc", "chroma-subsampling", "cable-rating"],
    sources: [hardwareSources.hdmi],
  },
  {
    id: "displayport-version",
    term: "DisplayPort 세대",
    aliases: ["DP", "DisplayPort"],
    category: "디스플레이 신호",
    definition:
      "DisplayPort는 PC 모니터에서 주로 쓰는 영상 인터페이스로, 링크가 여러 레인의 묶음이며 레인당 속도 등급으로 세대를 구분합니다. HBR2와 HBR3를 거쳐 UHBR 등급으로 오면서 레인당 속도가 올랐고, 1.4 세대부터 DSC 압축을 함께 쓸 수 있습니다.",
    whyItMatters:
      "케이블만 꽂으면 최고 등급으로 붙는다고 여기기 쉽지만 실제 링크는 기기와 케이블 중 낮은 쪽에 맞춰집니다. 표기 세대가 같아도 지원하는 UHBR 등급이 다를 수 있어, 원하는 해상도와 주사율 조합이 가능한지는 계산으로 확인해야 합니다.",
    lookFor:
      "스펙표의 DisplayPort 세대와 UHBR 등급, DSC 지원 여부를 함께 봅니다. 연결 후에는 GPU 제어판의 링크 속도 표시와 모니터 OSD의 DP 버전 설정에서 현재 상태를 확인합니다.",
    example: "DisplayPort 2.1 UHBR20 · DSC 지원",
    related: ["link-bandwidth", "dsc", "usb-c-dp-alt", "refresh-rate"],
    sources: [hardwareSources.displayPort],
  },
  {
    id: "dsc",
    term: "DSC 압축",
    aliases: ["DSC", "디스플레이 스트림 압축"],
    category: "디스플레이 신호",
    definition:
      "DSC는 VESA가 정한 영상 스트림 압축 규격으로, 화면을 줄 단위로 압축해 링크에 필요한 대역폭을 낮춥니다. 원본과 완전히 같지는 않은 손실 압축이지만 시각적 무손실을 목표로 설계됐고, 압축과 복원이 실시간으로 이뤄져 추가 지연이 매우 작습니다.",
    whyItMatters:
      "DSC를 켜야만 나오는 해상도와 주사율 조합이 있는데, 이를 화질 저하로만 여겨 끄면 원하는 모드 자체를 쓸 수 없습니다. 반대로 DSC가 켜진 상태에서 다중 스트림이나 일부 해상도 목록이 제한되기도 해, 안 되는 조합의 원인이 여기일 수 있습니다.",
    lookFor:
      "스펙표의 DSC 지원 표기와, 그 기능이 있어야 가능한 조합을 각주로 밝혔는지 확인합니다. GPU 제어판의 디스플레이 정보나 모니터 OSD 신호 항목에서 활성 여부가 표시됩니다.",
    example: "DSC 활성 · 3840×2160 240Hz 10bit",
    related: [
      "link-bandwidth",
      "displayport-version",
      "hdmi-version",
      "chroma-subsampling",
    ],
    sources: [hardwareSources.displayStreamCompression],
  },
  {
    id: "usb-c-dp-alt",
    term: "USB-C DP Alt Mode",
    aliases: ["DP Alt Mode", "USB-C 영상 출력"],
    category: "디스플레이 신호",
    definition:
      "USB-C 커넥터의 고속 신호 핀 일부를 DisplayPort 신호로 바꿔 쓰는 방식입니다. 네 쌍을 모두 영상에 배정하면 영상 대역폭이 최대가 되지만 USB 3 이상의 데이터는 함께 지나가지 못하고, 두 쌍만 배정하면 영상 대역폭이 줄어드는 대신 데이터가 같이 흐릅니다.",
    whyItMatters:
      "USB-C로 연결했는데 해상도나 주사율이 낮게 잡히는 원인은 대개 이 레인 배분입니다. USB-C 포트가 있다고 모두 영상 출력을 지원하지도 않으므로, DP 아이콘이나 Alt Mode 표기를 먼저 확인해야 헛된 케이블 교체를 피합니다.",
    lookFor:
      "기기 포트 옆의 DP 아이콘과 스펙표의 DP Alt Mode 표기를 확인합니다. 연결 뒤에는 모니터 OSD의 USB-C 대역폭 설정에서 고해상도 우선인지 USB 3 우선인지 봅니다.",
    example: "USB-C DP Alt Mode · 4레인 영상 또는 2레인+USB 3",
    related: [
      "displayport-version",
      "usb-generation",
      "usb-pd",
      "dock-bandwidth",
    ],
    sources: [hardwareSources.usb, hardwareSources.displayPort],
  },
  {
    id: "link-bandwidth",
    term: "링크 대역폭 계산",
    aliases: ["링크 대역폭", "픽셀 클럭", "필요 대역폭"],
    category: "디스플레이 신호",
    definition:
      "영상 링크가 감당해야 할 속도는 가로 픽셀 수와 세로 픽셀 수, 주사율, 픽셀당 비트 수를 곱해 어림하고, 여기에 블랭킹 구간과 전송 부호화 오버헤드가 더해집니다. 8b/10b 부호화는 약 20%를 더 쓰고, 128b/132b 부호화는 몇 퍼센트만 더 씁니다.",
    whyItMatters:
      "포트 세대만 맞으면 된다고 여기지만 색심도와 크로마 형식까지 넣어야 실제 필요량이 나옵니다. 이 계산을 해 두면 원하는 조합이 안 될 때 해상도를 낮출지, 색심도를 8bit로 내릴지, DSC를 켤지 중 손해가 적은 선택을 고를 수 있습니다.",
    lookFor:
      "스펙표에서 최대 해상도와 주사율 조합에 붙은 각주를 확인합니다. GPU 제어판의 색 형식과 색심도를 바꿔 가며 어느 조합에서 주사율 목록이 사라지는지 보면 한계를 직접 짚을 수 있습니다.",
    example: "3840×2160 × 120Hz × 30bit + 부호화 오버헤드",
    related: [
      "displayport-version",
      "hdmi-version",
      "dsc",
      "chroma-subsampling",
      "color-bit-depth",
    ],
    sources: [hardwareSources.displayPort, hardwareSources.hdmi],
  },
  {
    id: "chroma-subsampling",
    term: "크로마 서브샘플링",
    aliases: ["색 서브샘플링", "4:2:0"],
    category: "디스플레이 신호",
    definition:
      "사람 눈이 밝기 변화보다 색 변화에 둔한 성질을 이용해 색차 정보를 밝기 정보보다 낮은 해상도로 담는 방식입니다. 4:4:4는 색을 픽셀마다 온전히 담고, 4:2:2는 가로로 절반, 4:2:0은 가로세로 모두 절반으로 줄여 필요한 대역폭을 낮춥니다.",
    whyItMatters:
      "영상에서는 차이를 알아채기 어렵지만 글자와 얇은 선에서는 색 번짐이 바로 보여, PC 모니터를 4:2:0으로 물리면 텍스트가 지저분해집니다. 주사율을 올리려다 크로마가 자동으로 낮아진 상태를 패널 불량으로 오해하는 경우가 많습니다.",
    lookFor:
      "GPU 제어판의 출력 색 형식 항목에서 RGB인지 YCbCr 4:4:4, 4:2:2, 4:2:0인지 확인합니다. 모니터 OSD의 신호 정보나 TV 입력 정보 화면에도 현재 형식이 표시됩니다.",
    example: "출력 색 형식: YCbCr 4:2:0(텍스트 번짐 발생)",
    related: ["link-bandwidth", "rgb-range", "color-bit-depth", "hdmi-version"],
    sources: [hardwareSources.chromaSubsampling],
  },
  {
    id: "rgb-range",
    term: "RGB 범위",
    aliases: ["동적 범위", "블랙 레벨"],
    category: "디스플레이 신호",
    definition:
      "디지털 영상에서 검정과 흰색에 어떤 코드 값을 배정할지 정하는 약속입니다. 전체 범위는 8bit 기준 0을 검정, 255를 흰색으로 쓰고, 제한 범위는 방송 관행을 따라 16을 검정, 235를 흰색으로 두고 그 바깥은 여유 구간으로 남깁니다.",
    whyItMatters:
      "출력 쪽과 표시 쪽 설정이 어긋나면 검정이 회색으로 뜨거나 어두운 계조가 뭉쳐 사라집니다. 이때 밝기와 명암비를 만지며 보정하면 원인을 덮게 되므로, 먼저 양쪽 범위를 맞추고 그다음에 화질 설정을 조정해야 합니다.",
    lookFor:
      "GPU 제어판의 출력 동적 범위와 모니터나 TV OSD의 블랙 레벨 항목을 짝지어 확인합니다. 어두운 계조 테스트 패턴에서 낮은 단계가 구분되는지 보면 어긋남이 드러납니다.",
    example: "동적 범위: Full 0~255 또는 Limited 16~235",
    related: [
      "chroma-subsampling",
      "color-bit-depth",
      "gamma",
      "contrast-ratio",
    ],
    sources: [hardwareSources.hdmi, hardwareSources.colorDepth],
  },
  {
    id: "edid",
    term: "EDID",
    aliases: ["디스플레이 식별 정보"],
    category: "디스플레이 신호",
    definition:
      "모니터가 자신이 지원하는 해상도와 주사율, 색 정보, 제조 정보를 담아 두었다가 연결 시 데이터 채널로 소스 기기에 알려 주는 데이터 블록입니다. 기본 블록 뒤에 확장 블록을 덧붙여 HDR이나 고대역 모드 같은 추가 정보를 전달합니다.",
    whyItMatters:
      "지원 해상도가 목록에 뜨지 않는 문제는 케이블이나 GPU가 아니라 EDID를 못 읽었거나 잘못 읽은 경우가 많습니다. 분배기나 도크, KVM을 거치면 EDID가 변형돼 최대 모드가 사라지므로 직결 연결과 비교하는 진단이 유효합니다.",
    lookFor:
      "OS 디스플레이 정보에서 모니터 이름이 제대로 뜨는지, 일반 PnP 모니터로만 잡히는지 확인합니다. 해상도 목록에 네이티브 값이 없거나 최대 주사율이 사라졌다면 EDID 전달 경로를 의심합니다.",
    example: "일반 PnP 모니터로 인식 · 네이티브 해상도 없음",
    related: [
      "link-bandwidth",
      "refresh-rate",
      "hdmi-version",
      "displayport-version",
    ],
    sources: [hardwareSources.edid],
  },
  {
    id: "vesa-mount",
    term: "VESA 마운트와 인체공학",
    aliases: ["VESA 홀", "베사 마운트", "모니터 암 규격"],
    category: "디스플레이 신호",
    definition:
      "모니터 뒷면 나사 구멍의 간격을 표준화한 규격으로 100×100mm나 75×75mm처럼 밀리미터 간격으로 표기합니다. 이 규격에 맞으면 기본 스탠드를 떼고 모니터 암이나 벽걸이 브래킷을 붙여 높이와 기울기, 회전을 원하는 대로 조절할 수 있습니다.",
    whyItMatters:
      "구멍 간격만 맞으면 된다고 생각하지만 암의 지지 하중과 화면 무게가 맞지 않으면 처지거나 떨어집니다. 화면 상단이 눈높이 근처에 오고 팔을 뻗은 정도의 거리를 두는 배치가 목 부담을 줄이므로 조절 범위부터 따져야 합니다.",
    lookFor:
      "스펙표의 VESA 규격 표기와 스탠드를 뺀 제품 무게, 모니터 암의 지지 하중 범위를 함께 확인합니다. 기본 스탠드의 높이와 틸트, 스위블, 피벗 지원 여부도 같은 표에 적혀 있습니다.",
    example: "VESA 100×100mm · 스탠드 제외 무게 표기 확인",
    related: ["aspect-ratio", "resolution-ppi", "display-scaling"],
    sources: [hardwareSources.vesaMount],
  },
  {
    id: "pwm-flicker",
    term: "PWM 플리커",
    aliases: ["PWM 디밍", "화면 깜빡임"],
    category: "디스플레이 신호",
    definition:
      "백라이트나 발광 소자의 밝기를 전류 세기 대신 켜고 끄는 시간 비율로 조절하는 방식이라, 밝기가 실제로 깜빡이며 유지됩니다. 깜빡임 주파수가 낮고 설정 밝기를 낮출수록 꺼져 있는 구간이 길어져 눈에 띌 가능성이 커집니다.",
    whyItMatters:
      "눈부심 때문에 밝기를 낮췄는데 오히려 눈이 더 피로해지는 경우가 여기에 해당합니다. 플리커 프리 표기는 특정 조건에서만 유효할 수 있어, 어떤 밝기 구간에서 어떤 주파수로 동작하는지를 봐야 실제 부담을 판단할 수 있습니다.",
    lookFor:
      "스펙표의 플리커 프리나 DC 디밍 표기와 리뷰의 휘도 파형 그래프에서 주파수와 변조 깊이를 확인합니다. 밝기를 낮춘 상태를 카메라 고속 셔터로 촬영하면 줄무늬로 드러납니다.",
    example: "PWM 디밍 · 밝기 50% 이하 구간에서 변조 확인",
    related: [
      "backlight",
      "black-frame-insertion",
      "luminance-nit",
      "oled-panel",
    ],
    sources: [hardwareSources.pulseWidthModulation, hardwareSources.backlight],
  },
  {
    id: "sound-wave",
    term: "소리의 물리",
    aliases: ["음파", "sound wave", "진폭과 주파수"],
    category: "오디오 신호",
    definition:
      "소리는 공기 같은 매질의 압력이 시간에 따라 오르내리며 전달되는 파동입니다. 초당 압력 변화 횟수가 주파수(Hz)로 음높이를 결정하고, 압력 변화의 크기인 진폭이 음량과 연결됩니다. 파장은 음속을 주파수로 나눈 값이라 저주파일수록 길어집니다.",
    whyItMatters:
      "저주파의 파장이 방 치수와 비슷해지기 때문에 같은 스피커라도 앉는 자리마다 베이스가 달라집니다. 기기를 바꿔도 방이 만드는 문제는 그대로 남습니다. 저음이 부족한 원인을 무조건 기기 탓으로 돌리는 판단이 자주 빗나가는 이유입니다.",
    lookFor:
      "제품 스펙표의 주파수 응답 범위(Hz)와 측정 리뷰의 주파수축 그래프에서 확인합니다. 방의 영향은 측정 앱으로 스윕 신호를 재생하며 자리를 옮겨 저음 크기가 달라지는지 들어 봅니다.",
    example: "20Hz~20kHz · 1kHz 파장 약 34cm",
    related: ["db-spl", "audio-frequency-response", "room-mode", "nyquist"],
    sources: [hardwareSources.sound],
  },
  {
    id: "db-spl",
    term: "dB SPL",
    aliases: ["음압 레벨", "sound pressure level", "데시벨"],
    category: "오디오 신호",
    definition:
      "dB SPL은 음압을 기준 음압 20마이크로파스칼에 대한 로그 비로 나타낸 단위입니다. 로그 척도라서 음압이 10배가 되면 20dB가 오르고, 같은 소리를 하나 더 더하면 약 3dB가 오릅니다. 절대량이 아니라 기준 대비 비율입니다.",
    whyItMatters:
      "볼륨을 두 배로 올린다고 dB가 두 배가 되지 않습니다. 체감 음량이 두 배가 되려면 대략 10dB가 더 필요합니다. 앰프 출력을 두 배로 늘려도 음압은 약 3dB만 오르므로 출력 숫자를 음량으로 바로 환산하는 계산은 어긋납니다.",
    lookFor:
      "헤드폰 스펙표의 감도 항목(dB/mW 또는 dB/V)과 스피커 스펙표의 능률(dB @ 1W/1m)에서 확인합니다. 실제 청취 음압은 소음계나 스마트폰 측정 앱의 A 가중 dB 값으로 읽습니다.",
    example: "감도 100dB/V · 능률 87dB @1W/1m",
    related: [
      "headphone-sensitivity",
      "noise-dba",
      "sound-wave",
      "headphone-amp",
    ],
    sources: [hardwareSources.decibel],
  },
  {
    id: "audio-frequency-response",
    term: "주파수 응답",
    aliases: ["주파수 특성", "frequency response", "FR 그래프"],
    category: "오디오 신호",
    definition:
      "입력 신호의 주파수마다 출력 레벨이 얼마나 유지되는지를 그린 곡선입니다. 가로축은 주파수(Hz), 세로축은 상대 레벨(dB)이며 평탄할수록 특정 대역이 덜 강조됩니다. 범위 숫자보다 곡선의 편차가 훨씬 많은 정보를 줍니다.",
    whyItMatters:
      "20Hz~20kHz라는 표기는 그 구간이 평탄하다는 뜻이 아니라 소리가 나온다는 뜻에 가깝습니다. 허용 편차(±dB)가 빠진 범위 표기만 보고 고르면 저음이 부풀거나 고음이 쏘는 기기를 평탄한 기기로 오해하게 됩니다.",
    lookFor:
      "스펙표의 Frequency Response 항목에 ±dB 편차가 함께 적혀 있는지 확인합니다. 측정 리뷰 사이트에서는 로그 주파수축 그래프와 타깃 곡선 대비 편차 표시를 함께 읽습니다.",
    example: "20Hz~20kHz (±3dB)",
    related: ["sound-wave", "harman-target", "speaker-crossover", "room-mode"],
    sources: [hardwareSources.frequencyResponse],
  },
  {
    id: "sample-rate",
    term: "샘플레이트",
    aliases: ["표본화 주파수", "sample rate", "sampling rate"],
    category: "오디오 신호",
    definition:
      "연속적인 아날로그 파형을 초당 몇 번 측정해 숫자로 바꾸는지를 나타내는 값이며 Hz나 kHz로 씁니다. 44.1kHz는 초당 44,100번 표본을 뜬다는 뜻입니다. 기록할 수 있는 최고 주파수는 이 값의 절반까지로 정해집니다.",
    whyItMatters:
      "샘플레이트를 올려도 가청 대역의 파형이 더 촘촘해지지는 않습니다. 늘어나는 것은 초음파 대역과 필터 설계 여유입니다. 표본이 계단처럼 이어져 성기다는 설명은 표본화 원리와 맞지 않으며, 파일 용량만 커지는 경우가 많습니다.",
    lookFor:
      "Windows 소리 설정의 기본 형식, macOS Audio MIDI 설정의 포맷 항목에서 현재 출력 샘플레이트를 확인합니다. DAC 스펙표의 지원 샘플레이트 목록과 재생 앱의 비트퍼펙트 표시도 함께 봅니다.",
    example: "44.1kHz/16bit · 최대 384kHz 지원",
    related: ["nyquist", "audio-bit-depth", "pcm-lossless-lossy", "dac"],
    sources: [hardwareSources.sampling],
  },
  {
    id: "audio-bit-depth",
    term: "비트 심도",
    aliases: ["비트 뎁스", "bit depth", "워드 길이"],
    category: "오디오 신호",
    definition:
      "표본 하나의 진폭을 몇 비트 정수로 기록하는지를 뜻합니다. 비트가 하나 늘 때마다 표현 단계가 두 배가 되고 이론적 다이내믹 레인지가 약 6dB 넓어집니다. 16bit는 약 96dB, 24bit는 약 144dB 범위에 해당합니다.",
    whyItMatters:
      "비트 심도는 파형의 해상도가 아니라 가장 큰 소리와 잡음 바닥 사이의 거리입니다. 재생 환경의 노이즈 플로어가 그대로면 24bit로 바꿔도 들리는 차이는 없습니다. 여유가 실제로 필요한 쪽은 주로 녹음과 믹싱 단계입니다.",
    lookFor:
      "OS 사운드 설정의 비트 심도 표기와 DAC 스펙표의 지원 워드 길이에서 확인합니다. 파일 자체의 값은 재생 앱의 파일 정보 화면이나 미디어 정보 도구에서 읽습니다.",
    example: "24bit · 이론 다이내믹 레인지 약 144dB",
    related: ["sample-rate", "noise-floor", "snr", "pcm-lossless-lossy"],
    sources: [hardwareSources.pulseCodeModulation],
  },
  {
    id: "nyquist",
    term: "나이퀴스트 주파수",
    aliases: ["표본화 정리", "Nyquist frequency", "앨리어싱 경계"],
    category: "오디오 신호",
    definition:
      "표본화로 원래 파형을 복원하려면 샘플레이트가 신호 최고 주파수의 두 배보다 커야 한다는 조건이며, 그 절반 지점을 나이퀴스트 주파수라고 부릅니다. 44.1kHz에서는 22.05kHz가 경계입니다. 경계를 넘는 성분은 낮은 주파수로 접혀 들어옵니다.",
    whyItMatters:
      "경계를 넘은 성분이 그냥 사라지는 것이 아니라 가청 대역에 없던 음으로 나타나는 앨리어싱이 핵심입니다. 그래서 ADC와 DAC 양쪽에 필터가 들어갑니다. 샘플이 계단 모양이라 원본과 다르다는 설명은 이 정리를 잘못 옮긴 것입니다.",
    lookFor:
      "측정 리뷰의 FFT 그래프에서 원신호와 무관한 위치에 솟은 스퍼로 앨리어싱 흔적을 봅니다. DAC 스펙표의 필터 모드(sharp/slow roll-off) 항목도 이 경계 처리와 연결됩니다.",
    example: "48kHz 샘플레이트 · 나이퀴스트 24kHz",
    related: ["sample-rate", "audio-bit-depth", "dac", "sound-wave"],
    sources: [hardwareSources.nyquistShannon],
  },
  {
    id: "pcm-lossless-lossy",
    term: "PCM·무손실·손실",
    aliases: ["오디오 포맷", "PCM", "무손실 압축"],
    category: "오디오 신호",
    definition:
      "PCM은 표본화한 진폭 값을 그대로 나열해 저장하는 비압축 방식입니다. FLAC이나 ALAC 같은 무손실 압축은 용량만 줄이고 디코딩하면 원래 PCM과 비트가 같습니다. MP3나 AAC 같은 손실 압축은 지각 모델로 일부 정보를 버려 되돌릴 수 없습니다.",
    whyItMatters:
      "무손실은 음질을 좋게 만드는 포맷이 아니라 원본과 동일함을 보장하는 포맷입니다. 반대로 손실 파일을 FLAC으로 변환해도 이미 버려진 정보는 돌아오지 않습니다. 손실 포맷 사이를 오가며 재인코딩하면 열화만 누적됩니다.",
    lookFor:
      "재생 앱의 파일 정보에서 코덱 이름과 비트레이트를 확인하고, 스트리밍 앱의 음질 설정에서 무손실 여부 표기를 봅니다. 확장자만 보고 판단하지 말고 실제 코덱 이름을 읽습니다.",
    example: "FLAC 44.1kHz/16bit · AAC 256kbps",
    related: [
      "audio-bitrate",
      "sample-rate",
      "audio-bit-depth",
      "bluetooth-codec",
    ],
    sources: [hardwareSources.pulseCodeModulation],
  },
  {
    id: "audio-bitrate",
    term: "비트레이트",
    aliases: ["전송률", "bitrate", "kbps"],
    category: "오디오 신호",
    definition:
      "오디오 1초를 표현하는 데 쓰는 데이터 양이며 보통 kbps로 씁니다. 비압축 PCM은 샘플레이트와 비트 심도와 채널 수의 곱으로 고정됩니다. 손실 코덱은 이 값을 목표로 정보를 버리므로 같은 비트레이트라도 코덱에 따라 결과가 달라집니다.",
    whyItMatters:
      "비트레이트가 같으면 음질도 같다고 보기 쉽지만 코덱 효율이 다르면 같은 kbps에서 결과가 갈립니다. 또 kbps와 KB/s를 혼동하면 용량과 전송량 계산이 8배 어긋납니다. 무손실 파일의 가변 비트레이트 수치는 음질 등급이 아닙니다.",
    lookFor:
      "스트리밍 앱의 음질 설정 화면과 재생 앱의 파일 정보에서 kbps 값과 CBR/VBR 표기를 확인합니다. 블루투스 연결은 OS의 개발자 옵션이나 오디오 상태 화면에서 협상된 비트레이트를 봅니다.",
    example: "1411kbps(CD PCM) · AAC 256kbps VBR",
    related: [
      "pcm-lossless-lossy",
      "bluetooth-codec",
      "sample-rate",
      "audio-bit-depth",
    ],
    sources: [hardwareSources.pulseCodeModulation],
  },
  {
    id: "dac",
    term: "DAC",
    aliases: [
      "디지털 아날로그 변환기",
      "digital-to-analog converter",
      "D/A 변환",
    ],
    category: "오디오 신호",
    definition:
      "디지털 표본 열을 아날로그 전압 파형으로 되돌리는 회로입니다. 변환 소자만이 아니라 재구성 필터와 아날로그 출력단이 함께 성능을 정합니다. 메인보드 내장 코덱, USB 동글, 독립 기기가 모두 같은 역할을 맡습니다.",
    whyItMatters:
      "스펙표의 칩 이름만 보고 고르면 정작 중요한 출력 임피던스와 잡음 성능을 놓칩니다. 또 변환과 증폭은 별개라서 임피던스가 높은 헤드폰은 DAC만 바꿔서는 음량이 확보되지 않습니다. 칩 등급이 곧 소리 등급은 아닙니다.",
    lookFor:
      "스펙표의 SNR, THD+N, 출력 레벨, 출력 임피던스 항목을 함께 읽습니다. 연결한 뒤에는 OS 사운드 설정의 출력 장치 목록과 지원 포맷에서 어떤 장치가 실제로 잡혔는지 확인합니다.",
    example: "USB DAC · 2Vrms 출력 · THD+N 0.0005%",
    related: [
      "headphone-amp",
      "snr",
      "thd",
      "output-impedance-rule",
      "sample-rate",
    ],
    sources: [hardwareSources.dac],
  },
  {
    id: "headphone-amp",
    term: "헤드폰 앰프",
    aliases: ["헤드폰 증폭기", "headphone amplifier", "앰프단"],
    category: "오디오 신호",
    definition:
      "DAC가 만든 작은 전압 신호를 헤드폰 드라이버를 움직일 수 있는 전압과 전류로 키우는 회로입니다. 필요한 전압은 임피던스가 높을수록 커지고, 필요한 전류는 임피던스가 낮을수록 커집니다. 많은 DAC 기기가 앰프를 함께 내장합니다.",
    whyItMatters:
      "앰프를 달면 소리가 좋아진다기보다 구동 여유가 부족할 때만 차이가 납니다. 감도가 높은 IEM에 출력이 큰 앰프를 물리면 오히려 잡음이 들리고 볼륨 조절 폭이 좁아집니다. 필요한 것은 최대 출력이 아니라 그 헤드폰에 맞는 출력입니다.",
    lookFor:
      "스펙표에서 임피던스별 출력(mW @ 32Ω, 300Ω)과 출력 임피던스, 게인 단 수를 확인합니다. 실사용에서는 노브를 조금만 올려도 충분한지, 끝까지 올려도 부족한지로 여유를 판단합니다.",
    example: "300Ω에서 250mW · 게인 로우/하이 2단",
    related: [
      "impedance",
      "headphone-sensitivity",
      "output-impedance-rule",
      "dac",
      "gain-staging",
    ],
    sources: [hardwareSources.headphones],
  },
  {
    id: "impedance",
    term: "임피던스",
    aliases: ["교류 저항", "impedance", "옴(Ω)"],
    category: "오디오 신호",
    definition:
      "교류 신호가 회로에서 받는 전기적 저항이며 옴(Ω)으로 표기합니다. 헤드폰의 임피던스는 주파수에 따라 변하지만 스펙에는 대표값 하나만 적히는 경우가 많습니다. 같은 전압을 걸었을 때 임피던스가 낮을수록 더 많은 전류가 흐릅니다.",
    whyItMatters:
      "임피던스가 높으면 무조건 구동이 어렵다고 오해하기 쉽지만 실제 음압은 감도와 함께 봐야 정해집니다. 고임피던스라도 감도가 높으면 작은 출력으로 충분하고, 저임피던스에 감도가 낮은 모델이 오히려 전류를 많이 요구합니다.",
    lookFor:
      "헤드폰 스펙표의 Impedance 항목(Ω)과 앰프 스펙표의 권장 임피던스 범위를 나란히 대조합니다. 측정 리뷰에서는 주파수별 임피던스 곡선이 특정 대역에서 크게 튀는지 확인합니다.",
    example: "32Ω(IEM) · 250Ω(스튜디오 헤드폰)",
    related: [
      "headphone-sensitivity",
      "headphone-amp",
      "output-impedance-rule",
      "dynamic-driver",
    ],
    sources: [hardwareSources.electricalImpedance],
  },
  {
    id: "headphone-sensitivity",
    term: "감도",
    aliases: ["민감도", "sensitivity", "능률"],
    category: "오디오 신호",
    definition:
      "정해진 입력에 대해 헤드폰이 만들어 내는 음압을 뜻하며 dB/mW 또는 dB/V로 표기합니다. 두 단위는 임피던스를 거쳐 환산되므로 같은 제품에서도 숫자가 다르게 나옵니다. 감도가 높을수록 같은 입력에서 더 큰 소리가 납니다.",
    whyItMatters:
      "dB/mW와 dB/V를 단위 확인 없이 나란히 비교하면 구동 난이도 판단이 통째로 어긋납니다. 감도만 높은 모델을 고르면 소스 기기의 잡음까지 크게 들리고, 감도가 낮은 모델은 볼륨을 끝까지 올려도 음량이 부족해집니다.",
    lookFor:
      "스펙표의 Sensitivity 항목에서 단위가 dB/mW인지 dB/V인지부터 확인합니다. 임피던스 값과 묶어 읽은 뒤 앰프 스펙표의 해당 임피던스 출력(mW)과 비교합니다.",
    example: "104dB/mW @32Ω · 110dB/V",
    related: ["impedance", "db-spl", "headphone-amp", "noise-floor"],
    sources: [hardwareSources.headphones, hardwareSources.decibel],
  },
  {
    id: "output-impedance-rule",
    term: "출력 임피던스 1/8 법칙",
    aliases: ["1/8 규칙", "damping factor 8", "출력 임피던스 정합"],
    category: "오디오 신호",
    definition:
      "소스 기기의 출력 임피던스를 연결할 헤드폰 임피던스의 8분의 1 이하로 두라는 경험 규칙입니다. 출력 임피던스가 높으면 헤드폰의 주파수별 임피던스 변화가 전압 분배를 통해 음색 변화로 나타나기 때문입니다. 감쇠 계수를 8 이상 확보하자는 뜻입니다.",
    whyItMatters:
      "같은 이어폰이 기기마다 다르게 들리는 원인이 대개 여기에 있습니다. 임피던스 곡선이 요동치는 멀티 BA 이어폰에서 특히 크게 나타납니다. 출력이 세서 소리가 달라졌다고 해석하기 쉬우나 실제로는 출력 임피던스 부정합인 경우가 많습니다.",
    lookFor:
      "소스 기기 스펙표의 Output Impedance 항목(Ω)을 헤드폰 임피던스로 나눠 봅니다. 스펙에 없으면 측정 리뷰의 출력 임피던스 측정치나 부하 유무에 따른 주파수 응답 비교 그래프를 참고합니다.",
    example: "출력 임피던스 1Ω · 32Ω 이어폰과 정합",
    related: ["impedance", "headphone-amp", "dac", "audio-frequency-response"],
    sources: [hardwareSources.electricalImpedance, hardwareSources.headphones],
  },
  {
    id: "snr",
    term: "SNR",
    aliases: ["신호 대 잡음비", "signal-to-noise ratio", "S/N비"],
    category: "오디오 신호",
    definition:
      "기준 신호 레벨과 그 아래 깔린 잡음 레벨의 비를 dB로 나타낸 값입니다. 값이 클수록 잡음이 상대적으로 낮다는 뜻입니다. 기준 출력 레벨, 측정 대역폭, A 가중 같은 조건이 함께 명시되어야 서로 비교할 수 있습니다.",
    whyItMatters:
      "조건이 다른 SNR 수치를 나란히 놓고 비교하면 순위가 뒤집힙니다. A 가중 적용 여부만으로도 값이 몇 dB 움직입니다. 또 헤드폰 출력의 SNR은 게인 단과 볼륨 위치에 따라 달라지므로 스펙 한 줄이 실사용을 대변하지 않습니다.",
    lookFor:
      "스펙표의 SNR 또는 Dynamic Range 항목에서 A-weighted 표기와 기준 출력 레벨을 확인합니다. 측정 리뷰에서는 FFT 그래프의 잡음 바닥 높이와 SINAD 값을 함께 읽습니다.",
    example: "SNR 120dB (A-weighted, 2Vrms)",
    related: ["noise-floor", "thd", "dac", "audio-bit-depth"],
    sources: [hardwareSources.signalToNoiseRatio],
  },
  {
    id: "thd",
    term: "THD",
    aliases: ["전고조파 왜곡", "total harmonic distortion", "THD+N"],
    category: "오디오 신호",
    definition:
      "입력에 없던 배음 성분이 출력에 얼마나 섞였는지를 원신호 대비 비율로 나타낸 값입니다. 잡음까지 함께 합산해 재면 THD+N이 됩니다. 퍼센트나 dB로 표기하며 측정 주파수와 출력 레벨이 달라지면 같은 기기에서도 값이 크게 달라집니다.",
    whyItMatters:
      "조건 없이 적힌 최솟값 하나만 보면 정작 자주 쓰는 구간의 성능을 놓칩니다. 스피커와 헤드폰은 음압이 커질수록 왜곡이 급격히 늘어납니다. 반대로 전자 회로 사이의 THD 차이는 이미 들리는 한계 아래인 경우가 많습니다.",
    lookFor:
      "스펙표의 THD 또는 THD+N 항목에 측정 주파수와 출력 조건이 함께 적혀 있는지 봅니다. 측정 리뷰에서는 출력 레벨을 가로축에 둔 THD+N 곡선과 SINAD 값을 확인합니다.",
    example: "THD+N 0.0008% (1kHz, 2Vrms)",
    related: ["snr", "noise-floor", "dac", "headphone-amp"],
    sources: [hardwareSources.totalHarmonicDistortion],
  },
  {
    id: "noise-floor",
    term: "노이즈 플로어",
    aliases: ["잡음 바닥", "noise floor", "배경 잡음"],
    category: "오디오 신호",
    definition:
      "신호가 없을 때도 남아 있는 잡음의 레벨입니다. 회로의 열잡음, 전원에서 들어온 잡음, 접지 경로로 유입된 간섭이 합쳐져 만들어집니다. 이 레벨보다 작은 신호는 묻혀 들리지 않으므로 실사용 다이내믹 레인지의 하한을 정합니다.",
    whyItMatters:
      "비트 심도를 올려도 노이즈 플로어가 높으면 얻는 것이 없습니다. 이어폰에서 들리는 화이트 노이즈는 대개 파일 문제가 아니라 소스 기기의 잡음과 높은 감도가 겹친 결과입니다. 게인을 낮췄을 때 줄어드는지로 원인을 나눌 수 있습니다.",
    lookFor:
      "측정 리뷰의 FFT 그래프에서 신호가 없는 구간의 바닥 높이를 봅니다. 실사용에서는 재생을 멈춘 채 볼륨과 게인 단을 바꿔 가며 잡음 크기가 따라 움직이는지 확인합니다.",
    example: "무신호 시 -120dBFS 부근 바닥",
    related: [
      "snr",
      "headphone-sensitivity",
      "gain-staging",
      "audio-bit-depth",
    ],
    sources: [hardwareSources.signalToNoiseRatio],
  },
  {
    id: "gain-staging",
    term: "게인 스테이징",
    aliases: ["이득 배분", "gain staging", "레벨 관리"],
    category: "오디오 신호",
    definition:
      "소스 앱, OS 볼륨, 앰프 게인, 기기 볼륨처럼 여러 단에 걸친 이득을 어디서 얼마나 줄지 배분하는 작업입니다. 앞단에서 과하게 키우면 클리핑이 생기고, 지나치게 줄이면 뒷단 잡음이 상대적으로 커집니다. 각 단이 정상 범위에 머물게 하는 것이 목표입니다.",
    whyItMatters:
      "OS 볼륨을 낮춰 두고 앰프만 끝까지 올리면 잡음도 함께 증폭됩니다. 반대로 소스를 최대로 두고 이퀄라이저를 걸면 디지털 단에서 클리핑이 납니다. 볼륨은 아무 단에서나 줄여도 같다는 생각이 잡음과 왜곡의 흔한 원인입니다.",
    lookFor:
      "OS 볼륨 슬라이더 위치, 재생 앱 자체 볼륨, 앰프의 게인 스위치와 노브 위치를 순서대로 점검합니다. 녹음 쪽은 오디오 인터페이스의 입력 게인과 클립 표시등, 녹음 앱 미터의 피크 값을 봅니다.",
    example: "OS 100% · 앰프 로우 게인 · 노브 9시",
    related: ["headphone-amp", "noise-floor", "audio-interface", "thd"],
    sources: [hardwareSources.decibel, hardwareSources.signalToNoiseRatio],
  },
  {
    id: "audio-latency",
    term: "오디오 지연과 버퍼",
    aliases: ["오디오 레이턴시", "audio latency", "버퍼 크기"],
    category: "오디오 신호",
    definition:
      "소리를 입력받거나 재생을 지시한 시점부터 실제로 소리가 나올 때까지 걸리는 시간입니다. 드라이버가 한 번에 처리하는 버퍼 크기와 샘플레이트로 대략 정해지며, 버퍼 샘플 수를 샘플레이트로 나누면 한 버퍼의 시간이 됩니다. 버퍼가 클수록 지연은 늘지만 끊김에는 강해집니다.",
    whyItMatters:
      "지연을 줄이려고 버퍼를 무작정 낮추면 CPU가 마감을 놓쳐 뚝뚝 끊기는 드롭아웃이 생깁니다. 반대로 실시간 모니터링이나 게임에서 버퍼가 크면 화면과 소리가 어긋납니다. 지연은 성능 결함이 아니라 안정성과 맞바꾸는 설정값입니다.",
    lookFor:
      "오디오 인터페이스 제어판이나 녹음 앱 설정의 버퍼 크기(샘플)와 표시된 입출력 지연(ms)을 확인합니다. 블루투스는 코덱과 기기 조합으로 크게 달라지므로 영상 립싱크로 체감합니다.",
    example: "버퍼 128샘플 @48kHz · 왕복 약 7ms",
    related: [
      "audio-driver-api",
      "audio-interface",
      "bluetooth-codec",
      "sample-rate",
    ],
    sources: [hardwareSources.audioLatency],
  },
  {
    id: "audio-driver-api",
    term: "ASIO·WASAPI·CoreAudio",
    aliases: ["오디오 드라이버 API", "audio API", "배타 모드"],
    category: "오디오 신호",
    definition:
      "앱이 오디오 장치에 접근하는 OS 계층의 규격입니다. Windows의 WASAPI는 공유 모드와 배타 모드를 제공하고, ASIO는 제조사 드라이버가 OS 믹서를 우회해 낮은 지연을 노립니다. macOS는 CoreAudio가 이 역할을 통합해 담당합니다.",
    whyItMatters:
      "공유 모드에서는 OS 믹서가 샘플레이트를 변환하므로 파일이 원본 그대로 나가지 않을 수 있습니다. 배타 모드나 ASIO는 이를 우회하는 대신 다른 앱 소리가 함께 나오지 않습니다. 비트퍼펙트는 기기 등급이 아니라 이 경로 선택의 문제입니다.",
    lookFor:
      "Windows 소리 설정의 고급 탭에서 배타 모드 허용 여부와 기본 형식을 확인하고, 재생 앱의 출력 장치 목록에서 WASAPI나 ASIO 항목을 봅니다. macOS는 Audio MIDI 설정에서 포맷을 확인합니다.",
    example: "WASAPI 배타 모드 · ASIO 버퍼 256샘플",
    related: ["audio-latency", "sample-rate", "audio-interface", "dac"],
    sources: [hardwareSources.soundCard, hardwareSources.audioLatency],
  },
  {
    id: "bluetooth-codec",
    term: "블루투스 코덱",
    aliases: ["무선 코덱", "BT codec", "SBC/AAC/LDAC"],
    category: "오디오 신호",
    definition:
      "블루투스는 전송 대역폭이 제한되어 오디오를 압축해 보내며 그 압축 방식이 코덱입니다. SBC와 AAC는 폭넓게 지원되고 LDAC이나 aptX 계열은 더 높은 비트레이트를 목표로 합니다. 송신 기기와 수신 기기가 모두 지원하는 코덱 중 하나로 협상됩니다.",
    whyItMatters:
      "헤드폰이 특정 코덱을 지원해도 스마트폰이나 PC가 지원하지 않으면 SBC로 내려갑니다. 또 최대 비트레이트는 전파 환경이 나쁘면 자동으로 낮아집니다. 무선 구간이 손실 압축인데도 무손실 재생으로 이해하는 오해가 흔합니다.",
    lookFor:
      "Android 개발자 옵션의 블루투스 오디오 코덱 항목이나 macOS 블루투스 상태 메뉴에서 실제 협상된 코덱을 확인합니다. 제품 스펙표의 지원 코덱 목록은 송신 기기 목록과 교집합으로 읽습니다.",
    example: "SBC/AAC/LDAC 지원 · 실제 협상 AAC",
    related: [
      "audio-bitrate",
      "pcm-lossless-lossy",
      "audio-latency",
      "wireless-24g-bt",
    ],
    sources: [hardwareSources.bluetooth],
  },
  {
    id: "spatial-audio",
    term: "공간 음향",
    aliases: ["입체 음향", "spatial audio", "HRTF 처리"],
    category: "오디오 신호",
    definition:
      "스테레오 두 채널이나 헤드폰만으로 소리의 방향과 거리를 느끼게 만드는 처리 기법입니다. 머리와 귓바퀴가 만드는 주파수 변형을 모델링한 HRTF를 적용하고, 머리 추적을 더해 고개를 돌려도 음상이 고정되게 만들기도 합니다.",
    whyItMatters:
      "스피커를 늘리는 것과는 다르며 원본이 스테레오라면 만들어 낸 방향감은 추정입니다. HRTF는 개인의 귀 형태에 따라 효과 차이가 커서 같은 기능도 사람마다 평가가 갈립니다. 음악 감상에서는 함께 생기는 음색 변화가 손해일 수 있습니다.",
    lookFor:
      "OS와 재생 앱의 공간 음향 설정 항목, 헤드폰 앱의 머리 추적 토글을 켜고 끄며 차이를 비교합니다. 콘텐츠 쪽은 스트리밍 앱에 표시되는 Dolby Atmos 같은 트랙 표기를 확인합니다.",
    example: "공간 음향 켬 · 머리 추적 · Atmos 트랙",
    related: [
      "audio-frequency-response",
      "harman-target",
      "speaker-placement",
      "bluetooth-codec",
    ],
    sources: [hardwareSources.spatialAudio],
  },
  {
    id: "transducer",
    term: "변환기",
    aliases: ["트랜스듀서", "transducer", "변환 소자"],
    category: "오디오 변환기와 공간",
    definition:
      "한 형태의 에너지를 다른 형태로 바꾸는 부품입니다. 오디오에서는 스피커와 헤드폰 드라이버가 전기 신호를 진동판의 기계적 움직임으로 바꾸고, 마이크는 공기의 압력 변화를 전기 신호로 되돌립니다. 신호 경로에서 실제 물체가 움직이는 유일한 구간이라 왜곡과 개체 편차가 가장 크게 생깁니다.",
    whyItMatters:
      "DAC나 앰프를 바꾸면 소리가 크게 달라진다고 기대하기 쉽지만, 실제 주파수 응답 편차는 대부분 변환기와 그것이 놓인 공간에서 발생합니다. 같은 예산이라면 전기 단계보다 변환기와 배치에 먼저 쓰는 편이 측정으로 확인되는 변화가 큽니다.",
    lookFor:
      "제품 스펙표의 드라이버 형식과 구경, 감도, 임피던스 항목이 변환기 정보입니다. 측정 리뷰 사이트에서는 주파수 응답 그래프와 왜곡 그래프가 변환기의 한계를 직접 보여 줍니다.",
    example: "다이내믹 40mm · 32Ω · 감도 100dB/mW",
    related: [
      "dynamic-driver",
      "planar-magnetic",
      "microphone-type",
      "audio-frequency-response",
      "thd",
    ],
    sources: [hardwareSources.sound, hardwareSources.loudspeaker],
  },
  {
    id: "dynamic-driver",
    term: "다이내믹 드라이버",
    aliases: ["무빙 코일 드라이버", "dynamic driver", "DD"],
    category: "오디오 변환기와 공간",
    definition:
      "보이스 코일이 자석의 자기장 안에 놓이고, 코일에 흐르는 전류가 만드는 힘으로 진동판을 앞뒤로 밀어 소리를 내는 변환기입니다. 스피커 유닛과 대부분의 헤드폰·이어폰이 이 방식을 쓰며, 진동판 면적이 넓을수록 같은 음압을 만드는 데 필요한 이동 거리가 줄어 저역에 유리합니다.",
    whyItMatters:
      "구경이 크면 무조건 낫다고 오해하기 쉽지만, 큰 진동판은 고역에서 면이 따로 노는 분할 진동이 생겨 응답이 거칠어집니다. 그래서 스피커는 대역을 나눠 여러 유닛에 맡기며, 드라이버 개수보다 대역 분할 설계와 응답 곡선을 봐야 합니다.",
    lookFor:
      "스펙표의 드라이버 형식과 구경(mm), 진동판 재질 항목을 확인합니다. 측정 리뷰의 주파수 응답 그래프에서 저역이 어디서부터 떨어지는지와 중고역의 굴곡을 보면 드라이버의 한계가 드러납니다.",
    example: "다이내믹 10mm · 진동판 PET · 32Ω",
    related: [
      "transducer",
      "planar-magnetic",
      "balanced-armature",
      "speaker-crossover",
      "speaker-enclosure",
    ],
    sources: [hardwareSources.loudspeaker, hardwareSources.headphones],
  },
  {
    id: "balanced-armature",
    term: "밸런스드 아마추어",
    aliases: ["BA 드라이버", "balanced armature", "아마추어형 드라이버"],
    category: "오디오 변환기와 공간",
    definition:
      "코일이 감긴 작은 금속 아마추어가 자기장 안에서 미세하게 기울고, 그 움직임이 연결 막대를 통해 작은 진동판에 전달되는 변환기입니다. 이어폰 안에 들어갈 만큼 소형화할 수 있고 특정 대역에 집중된 응답을 만들기 쉬워 대역을 나눈 다중 유닛 구성에 자주 쓰입니다.",
    whyItMatters:
      "유닛 개수가 많을수록 좋다고 오해하기 쉽지만, 대역을 나누는 크로스오버 설계가 나쁘면 이음매에서 응답이 튀고 위상이 어긋납니다. 또 움직일 수 있는 공기량이 적어 초저역은 다이내믹 드라이버가 맡는 하이브리드 구성이 흔합니다.",
    lookFor:
      "이어폰 스펙표의 드라이버 구성 항목에서 BA 개수와 하이브리드 여부, 몇 way인지 확인합니다. 측정 리뷰의 주파수 응답 그래프에서는 크로스오버 부근의 굴곡과 초저역 감쇠를 함께 봅니다.",
    example: "BA 2 + 다이내믹 1 하이브리드 · 3-way",
    related: [
      "dynamic-driver",
      "transducer",
      "speaker-crossover",
      "audio-frequency-response",
      "impedance",
    ],
    sources: [hardwareSources.headphones, hardwareSources.loudspeaker],
  },
  {
    id: "planar-magnetic",
    term: "평판형 드라이버",
    aliases: ["평판형", "planar magnetic", "오소다이나믹"],
    category: "오디오 변환기와 공간",
    definition:
      "얇은 필름 위에 도체 패턴을 인쇄한 진동판을 자석 배열 사이에 놓고, 진동판 전면에 고르게 힘을 가하는 변환기입니다. 힘이 코일 한 곳에서 시작되는 다이내믹 방식과 달리 면 전체가 함께 움직여 분할 진동이 줄어드는 대신 구조가 무겁고 두꺼워집니다.",
    whyItMatters:
      "평판형은 임피던스가 낮으면서 감도도 낮은 조합이 흔해, 휴대 기기에 직결하면 음량이 부족하거나 앰프가 왜곡 구간으로 들어갑니다. 형식만 보고 상위 등급이라 단정하지 말고 감도와 필요한 구동 능력을 함께 확인해야 합니다.",
    lookFor:
      "헤드폰 스펙표의 드라이버 형식, 임피던스(Ω), 감도(dB/mW 또는 dB/V) 항목을 함께 읽습니다. 측정 리뷰의 왜곡 그래프에서는 음압을 올렸을 때 왜곡이 급격히 늘어나는 지점을 확인합니다.",
    example: "평판형 · 32Ω · 94dB/mW",
    related: [
      "dynamic-driver",
      "transducer",
      "impedance",
      "headphone-sensitivity",
      "headphone-amp",
    ],
    sources: [hardwareSources.headphones, hardwareSources.loudspeaker],
  },
  {
    id: "speaker-enclosure",
    term: "인클로저",
    aliases: ["스피커 통", "enclosure", "캐비닛"],
    category: "오디오 변환기와 공간",
    definition:
      "드라이버를 담아 진동판 앞면과 뒷면에서 나온 음파가 서로 상쇄되는 것을 막는 상자입니다. 밀폐형은 갇힌 공기가 스프링처럼 작용해 저역이 완만하게 줄고, 포트를 뚫은 베이스 리플렉스형은 내부 공기의 공명을 이용해 특정 저역 구간의 출력을 보탭니다.",
    whyItMatters:
      "포트가 있으면 저음이 더 낫다고 단순화하기 쉽지만, 공명 주파수 아래에서는 출력이 급격히 떨어지고 큰 음량에서 포트 바람 소리가 섞입니다. 후면 포트 제품을 벽에 붙이면 저역이 부풀어, 소리와 배치 자유도를 함께 따져야 합니다.",
    lookFor:
      "스펙표의 인클로저 형식(밀폐 또는 베이스 리플렉스), 포트 위치, 저역 한계 주파수와 그 기준(-3dB 등)을 봅니다. 측정 리뷰에서는 저역 롤오프 기울기를 보여 주는 주파수 응답 그래프를 확인합니다.",
    example: "베이스 리플렉스(후면 포트) · -3dB 기준 50Hz",
    related: [
      "dynamic-driver",
      "subwoofer",
      "speaker-placement",
      "speaker-crossover",
      "audio-frequency-response",
    ],
    sources: [hardwareSources.loudspeaker],
  },
  {
    id: "speaker-crossover",
    term: "크로스오버",
    aliases: ["분주 회로", "crossover network", "네트워크"],
    category: "오디오 변환기와 공간",
    definition:
      "입력 신호를 주파수 대역별로 나눠 트위터와 우퍼 같은 유닛에 각각 보내는 필터 회로입니다. 패시브 방식은 앰프 뒤에서 코일과 커패시터로 나누고, 액티브 방식은 앰프 앞 단계에서 나눈 뒤 대역마다 별도의 앰프를 붙입니다.",
    whyItMatters:
      "크로스오버가 단순히 대역을 자르는 장치라고 생각하기 쉽지만, 두 유닛이 겹치는 구간에서 위상까지 맞춰야 하고 어긋나면 특정 각도에서 소리가 움푹 꺼집니다. 유닛 등급보다 이 이음매 설계가 최종 응답을 좌우하는 경우가 많습니다.",
    lookFor:
      "스펙표의 크로스오버 주파수(Hz)와 차수, 2-way·3-way 표기를 확인합니다. 측정 리뷰에서는 정면 응답과 각도별 응답을 겹쳐 놓은 그래프에서 이음매 부근이 무너지는지 봅니다.",
    example: "2-way · 크로스오버 2.2kHz · 12dB/oct",
    related: [
      "speaker-enclosure",
      "active-passive-speaker",
      "subwoofer",
      "audio-frequency-response",
      "balanced-armature",
    ],
    sources: [hardwareSources.audioCrossover, hardwareSources.loudspeaker],
  },
  {
    id: "active-passive-speaker",
    term: "액티브와 패시브 스피커",
    aliases: ["파워드 스피커", "active speaker", "passive speaker"],
    category: "오디오 변환기와 공간",
    definition:
      "액티브 스피커는 앰프와 크로스오버를 통 안에 내장해 라인 레벨 신호를 그대로 받고, 패시브 스피커는 외부 파워 앰프가 이미 증폭한 신호를 스피커 케이블로 받아 내부 패시브 크로스오버로 나눕니다. 액티브 쪽은 유닛마다 앰프를 배정하고 DSP 보정을 넣기 쉽습니다.",
    whyItMatters:
      "액티브 스피커에 파워 앰프를 다시 물리려다 입력 규격을 틀리는 경우가 흔합니다. 액티브는 라인 레벨 입력을 받으므로 앰프 출력을 넣으면 안 되고, 패시브는 앰프의 출력 용량과 임피던스 정합을 별도로 확인해야 합니다.",
    lookFor:
      "제품 뒷면의 입력 단자 종류(XLR·TRS·RCA인지 스피커 터미널인지)와 전원 케이블 유무로 구분합니다. 스펙표에서는 내장 앰프 출력(W)이 적혀 있는지, 정격 임피던스(Ω)가 적혀 있는지 확인합니다.",
    example: "액티브 · XLR/TRS 입력 · 내장 앰프 2채널",
    related: [
      "nearfield-monitor",
      "speaker-crossover",
      "audio-interface",
      "impedance",
      "headphone-amp",
    ],
    sources: [hardwareSources.loudspeaker, hardwareSources.audioCrossover],
  },
  {
    id: "nearfield-monitor",
    term: "니어필드 모니터",
    aliases: ["모니터 스피커", "studio monitor", "니어필드"],
    category: "오디오 변환기와 공간",
    definition:
      "청취자와 가까운 거리에서 듣도록 만든 작업용 스피커입니다. 직접음이 방의 반사음보다 크게 도달하는 거리에서 쓰기 때문에 방의 영향이 상대적으로 줄고, 특정 대역을 강조해 듣기 좋게 만들기보다 평탄한 응답을 목표로 설계합니다.",
    whyItMatters:
      "니어필드라는 이름이 방을 무시해도 된다는 뜻은 아닙니다. 파장이 긴 저역은 여전히 룸 모드의 지배를 받고, 책상 표면의 조기 반사는 중역을 흐립니다. 거리와 각도를 맞추지 않으면 평탄하게 측정된 스피커도 평탄하게 들리지 않습니다.",
    lookFor:
      "스펙표에서 권장 청취 거리, 저역 한계 주파수, 응답 허용 오차(± dB) 항목을 확인합니다. 측정 리뷰에서는 정면 응답과 각도별 응답을 함께 제공하는 그래프로 이음매와 지향 특성을 판단합니다.",
    example: "5인치 2-way · 45Hz~22kHz(±3dB)",
    related: [
      "speaker-placement",
      "room-mode",
      "active-passive-speaker",
      "absorption-diffusion",
      "audio-frequency-response",
    ],
    sources: [
      hardwareSources.loudspeaker,
      hardwareSources.architecturalAcoustics,
    ],
  },
  {
    id: "subwoofer",
    term: "서브우퍼",
    aliases: ["서브", "subwoofer", "저역 전용 스피커"],
    category: "오디오 변환기와 공간",
    definition:
      "저역만 담당하는 스피커로, 메인 스피커가 감당하기 어려운 낮은 주파수를 큰 진동판과 긴 왕복 거리로 재생합니다. 보통 로우패스 필터로 크로스오버 지점 아래만 받고 메인 스피커에는 하이패스를 걸어, 두 스피커가 같은 대역을 겹쳐 내지 않도록 역할을 나눕니다.",
    whyItMatters:
      "저역은 방향을 못 느끼니 아무 데나 둬도 된다는 말은 절반만 맞습니다. 위치에 따라 룸 모드와 결합하는 방식이 달라져 같은 서브우퍼가 어떤 자리에서는 웅웅거리고 다른 자리에서는 사라집니다. 음량 손잡이보다 위치와 크로스오버·위상 설정이 결과를 좌우합니다.",
    lookFor:
      "제품 뒷면의 크로스오버 조절 범위(Hz), 위상 스위치, 게인 손잡이와 스펙표의 저역 한계 주파수를 확인합니다. 실내 응답 측정 그래프에서 어느 주파수에 봉우리와 골이 생기는지 위치별로 비교합니다.",
    example: "크로스오버 40~120Hz 가변 · 위상 0/180도",
    related: [
      "room-mode",
      "speaker-placement",
      "speaker-crossover",
      "speaker-enclosure",
      "audio-frequency-response",
    ],
    sources: [hardwareSources.loudspeaker, hardwareSources.roomModes],
  },
  {
    id: "room-mode",
    term: "룸 모드와 정재파",
    aliases: ["정재파", "room mode", "standing wave"],
    category: "오디오 변환기와 공간",
    definition:
      "마주 보는 벽 사이 거리와 소리의 파장이 맞아떨어질 때 반사파가 겹쳐 위치마다 세기가 고정되는 현상입니다. 배가 되는 지점에서는 특정 저역이 크게 부풀고, 마디 위치에서는 같은 주파수가 거의 들리지 않습니다. 방 치수가 정하므로 낮은 주파수일수록 영향이 큽니다.",
    whyItMatters:
      "저음이 부족하다고 느껴 스피커나 이퀄라이저부터 바꾸기 쉽지만, 앉은 자리가 그 주파수의 마디이면 무엇을 바꿔도 채워지지 않습니다. 룸 모드는 방의 기하가 만드는 물리 현상이라 기기 교체로 사라지지 않고, 청취 위치와 스피커 위치를 옮기는 편이 효과가 큽니다.",
    lookFor:
      "측정 마이크와 실내 응답 측정 소프트웨어가 그리는 저역 응답 그래프에서 좁고 깊은 골과 뾰족한 봉우리를 찾습니다. 저역 사인 톤을 재생하며 방을 걸어 다니면 위치에 따른 크기 변화를 귀로도 확인할 수 있습니다.",
    example: "벽 간격 3.4m · 최저 축 모드 약 50Hz",
    related: [
      "rt60",
      "absorption-diffusion",
      "speaker-placement",
      "subwoofer",
      "nearfield-monitor",
    ],
    sources: [
      hardwareSources.roomModes,
      hardwareSources.architecturalAcoustics,
    ],
  },
  {
    id: "rt60",
    term: "잔향 시간(RT60)",
    aliases: ["잔향 시간", "RT60", "reverberation time"],
    category: "오디오 변환기와 공간",
    definition:
      "소리를 끊은 뒤 잔향의 음압 레벨이 60dB 줄어드는 데 걸리는 시간입니다. 실제 측정에서는 감쇠 구간의 기울기를 재서 60dB 감쇠로 환산하며, 방의 부피가 클수록 길어지고 흡음이 이뤄지는 면적이 넓을수록 짧아집니다.",
    whyItMatters:
      "잔향이 길면 앞선 소리가 남아 다음 소리를 덮어 말이 뭉개지고 저역이 지저분해집니다. 반대로 무작정 짧게 만들면 답답해지므로 목표는 제거가 아니라 대역별로 고르게 만드는 것입니다. 얇은 흡음재만 붙이면 고역만 줄어 균형이 오히려 나빠집니다.",
    lookFor:
      "실내 음향 측정 소프트웨어의 임펄스 응답 결과에서 RT60 또는 T30 값과 주파수 대역별 막대 그래프를 봅니다. 회의실과 강의실 설계 자료에는 용도별 권장 잔향 시간 범위가 표로 정리돼 있습니다.",
    example: "측정 결과 RT60 0.4초, 저역 대역만 0.8초",
    related: [
      "absorption-diffusion",
      "room-mode",
      "speaker-placement",
      "nearfield-monitor",
    ],
    sources: [
      hardwareSources.reverberation,
      hardwareSources.architecturalAcoustics,
    ],
  },
  {
    id: "absorption-diffusion",
    term: "흡음과 확산",
    aliases: ["음향 처리", "absorption", "diffusion"],
    category: "오디오 변환기와 공간",
    definition:
      "흡음은 소재 내부의 마찰로 음파 에너지를 열로 바꿔 반사를 줄이는 처리이고, 확산은 표면의 불규칙한 형상으로 반사를 여러 방향과 시간으로 흩어 놓는 처리입니다. 흡음 효과는 재료 두께와 파장의 관계에 좌우되어 얇은 재료는 고역에만 작용합니다.",
    whyItMatters:
      "방 전체를 얇은 스펀지로 덮으면 고역만 사라져 답답해지고 저역의 웅웅거림은 그대로 남습니다. 저역을 다루려면 두꺼운 흡음체가 필요하고, 좁은 방에서는 모든 면을 덮기보다 조기 반사 지점만 처리하고 나머지는 확산으로 남기는 편이 자연스럽습니다.",
    lookFor:
      "흡음재 스펙표의 두께와 주파수 대역별 흡음률(α) 표, NRC 값을 함께 확인합니다. 처리 전후를 실내 응답과 잔향 시간으로 측정해 비교하면 어느 대역이 실제로 줄었는지 그래프에서 확인할 수 있습니다.",
    example: "흡음 패널 두께 50mm · NRC 0.85",
    related: ["rt60", "room-mode", "speaker-placement", "nearfield-monitor"],
    sources: [
      hardwareSources.architecturalAcoustics,
      hardwareSources.reverberation,
    ],
  },
  {
    id: "speaker-placement",
    term: "스피커 배치",
    aliases: ["스피커 세팅", "speaker placement", "청취 삼각형"],
    category: "오디오 변환기와 공간",
    definition:
      "스피커와 청취 위치가 만드는 기하 구조를 정하는 일입니다. 두 스피커와 귀가 정삼각형에 가깝고 트위터가 귀 높이를 향할 때 좌우 균형과 정위가 안정되며, 벽과 바닥까지의 거리는 반사음이 직접음과 합쳐지는 시점을 바꿔 저역과 중역의 응답을 함께 바꿉니다.",
    whyItMatters:
      "같은 스피커도 벽에 붙이면 저역이 부풀고 떼면 특정 대역이 꺼집니다. 이 변화는 이퀄라이저로 완전히 되돌릴 수 없으므로 기기를 바꾸기 전에 거리와 각도, 높이를 먼저 조정해야 합니다. 좌우의 벽 조건이 다르면 무대가 한쪽으로 쏠립니다.",
    lookFor:
      "제품 매뉴얼의 권장 설치 거리, 벽 이격, 토인 각도 안내를 확인합니다. 실내 응답 측정 그래프로 위치를 조금씩 바꿔 가며 저역 봉우리와 골이 어떻게 이동하는지 비교하는 방법이 가장 확실합니다.",
    example: "좌우 간격 2m · 청취 거리 2m · 트위터 귀 높이",
    related: [
      "room-mode",
      "nearfield-monitor",
      "subwoofer",
      "absorption-diffusion",
      "speaker-enclosure",
    ],
    sources: [hardwareSources.loudspeaker, hardwareSources.roomModes],
  },
  {
    id: "harman-target",
    term: "하만 타깃",
    aliases: ["하만 커브", "Harman target", "선호 곡선"],
    category: "오디오 변환기와 공간",
    definition:
      "헤드폰과 이어폰이 어떤 주파수 응답을 가질 때 다수의 청취자가 선호하는지를 통제된 청취 실험으로 추정해 만든 목표 곡선입니다. 평탄한 직선이 아니라 저역을 완만히 올리고 귀와 측정 리그의 공진을 반영한 형태이며, 개정판과 리그에 따라 세부가 달라집니다.",
    whyItMatters:
      "타깃에 가까울수록 좋은 제품이라고 단정하기 쉽지만 이는 평균적인 선호이지 정답이 아닙니다. 귀 모양과 착용 상태에 따라 실제 고막에 도달하는 응답이 달라지고, 그래프 편차의 일부는 제품이 아니라 측정 리그 차이에서 옵니다.",
    lookFor:
      "측정 리뷰 사이트의 주파수 응답 그래프에서 제품 곡선과 타깃 곡선을 겹쳐 보여 주는 화면과 편차 지표를 봅니다. 그래프 옆에 적힌 측정 리그와 타깃 버전 표기를 확인해야 다른 사이트의 그래프와 비교할 수 있습니다.",
    example: "타깃 대비 저역 +3dB · 리그와 타깃 버전 병기",
    related: [
      "audio-frequency-response",
      "headphone-sensitivity",
      "dynamic-driver",
      "planar-magnetic",
      "transducer",
    ],
    sources: [hardwareSources.headphones, hardwareSources.frequencyResponse],
  },
  {
    id: "microphone-type",
    term: "마이크 종류",
    aliases: ["마이크 방식", "condenser mic", "dynamic mic"],
    category: "오디오 변환기와 공간",
    definition:
      "마이크는 소리를 전기로 바꾸는 방식에 따라 나뉩니다. 다이내믹은 코일과 자석의 전자기 유도로 동작해 별도 전원 없이 큰 음압을 견디고, 콘덴서는 진동판과 백플레이트 사이의 정전용량 변화를 읽어 감도와 고역 응답이 높은 대신 동작 전원이 필요합니다.",
    whyItMatters:
      "콘덴서가 상위 등급이라고 여겨 시끄러운 방에서 쓰면 키보드 소리와 방 잔향까지 크게 담깁니다. 음향 처리가 없는 공간에서는 감도가 낮고 가까운 소리 위주로 받는 다이내믹이 결과가 더 낫습니다. 또 콘덴서는 팬텀 파워를 공급할 입력이 있어야 동작합니다.",
    lookFor:
      "마이크 스펙표의 형식(다이내믹·콘덴서·리본), 필요한 전원, 감도(mV/Pa), 최대 음압(dB SPL) 항목을 봅니다. 연결할 오디오 인터페이스 쪽에서는 팬텀 파워 지원 여부와 프리앰프 게인 범위를 확인합니다.",
    example: "콘덴서 · 48V 필요 · 최대 SPL 130dB",
    related: [
      "polar-pattern",
      "phantom-power",
      "audio-interface",
      "transducer",
      "db-spl",
    ],
    sources: [hardwareSources.microphone],
  },
  {
    id: "polar-pattern",
    term: "지향성",
    aliases: ["지향 패턴", "polar pattern", "픽업 패턴"],
    category: "오디오 변환기와 공간",
    definition:
      "마이크가 방향에 따라 소리를 얼마나 받아들이는지를 나타내는 감도 분포입니다. 전방향은 모든 각도를 고르게 받고, 카디오이드는 뒤쪽 감도를 낮추며, 양지향은 앞뒤를 받고 측면을 억제합니다. 지향성은 주파수에 따라 달라져 저역으로 갈수록 대체로 넓어집니다.",
    whyItMatters:
      "카디오이드면 주변 소음이 차단된다고 기대하지만 억제되는 것은 특정 각도일 뿐이고 저역과 방 잔향은 상당량 들어옵니다. 또 지향성 마이크는 가까이 대면 저역이 부풀어 오르는 근접 효과가 있어 입과의 거리 변화가 음색까지 바꿉니다.",
    lookFor:
      "스펙표의 지향성 표기와 함께 극좌표 그래프에서 주파수별 곡선이 얼마나 벌어지는지 봅니다. 본체나 제어 프로그램 화면에 지향성 전환 스위치가 있으면 지금 어떤 패턴이 선택돼 있는지 확인합니다.",
    example: "카디오이드 · 극좌표 그래프 125Hz/1kHz/8kHz",
    related: [
      "microphone-type",
      "phantom-power",
      "audio-interface",
      "room-mode",
      "audio-frequency-response",
    ],
    sources: [hardwareSources.microphone],
  },
  {
    id: "phantom-power",
    term: "팬텀 파워",
    aliases: ["48V 팬텀", "phantom power", "P48"],
    category: "오디오 변환기와 공간",
    definition:
      "balanced 마이크 케이블의 신호선 두 가닥에 같은 크기의 직류 전압을 실어 콘덴서 마이크에 전원을 공급하는 방식입니다. 표준 전압은 48V이며, 두 선에 같은 전압이 걸리므로 차동으로 받는 입력 단계에서 직류분이 상쇄돼 오디오 신호와 공존합니다.",
    whyItMatters:
      "모든 마이크에 켜 두면 된다고 오해하기 쉽지만 리본 마이크나 일부 기기에서는 손상 위험이 있습니다. 또 3.5mm 단자의 플러그인 파워는 전압도 배선도 다른 별개 규격이라, 변환 젠더만 끼워서는 XLR 콘덴서 마이크가 동작하지 않습니다.",
    lookFor:
      "오디오 인터페이스나 믹서 전면의 48V 버튼과 표시등이 켜져 있는지 확인합니다. 마이크 스펙표에서는 필요한 전원 항목과 허용 전압 범위, 소비 전류(mA) 표기를 함께 봅니다.",
    example: "48V 팬텀 · XLR balanced · 소비 전류 3mA",
    related: [
      "microphone-type",
      "audio-interface",
      "polar-pattern",
      "gain-staging",
    ],
    sources: [hardwareSources.phantomPower, hardwareSources.microphone],
  },
  {
    id: "audio-interface",
    term: "오디오 인터페이스",
    aliases: ["오디오 I/O", "audio interface", "USB 오디오"],
    category: "오디오 변환기와 공간",
    definition:
      "마이크 프리앰프와 ADC, DAC, 헤드폰 출력, 컴퓨터 연결부를 한 상자에 모은 장치입니다. 아날로그 입력을 증폭해 디지털로 변환하고 재생 신호를 다시 아날로그로 되돌리며, 전용 드라이버로 버퍼 크기를 조절해 입력에서 모니터링까지의 지연을 관리합니다.",
    whyItMatters:
      "샘플레이트를 올리면 녹음 품질이 좋아진다고 기대하기 쉽지만, 결과를 좌우하는 것은 프리앰프의 잡음과 게인 여유, 마이크와 방입니다. 버퍼를 무작정 줄이면 지연은 짧아져도 소리가 끊기므로 녹음과 믹스 단계에 맞춰 값을 바꿔야 합니다.",
    lookFor:
      "스펙표의 입출력 개수, 마이크 프리 게인 범위(dB), 팬텀 파워 지원, 지원 샘플레이트와 비트 심도, 연결 규격을 확인합니다. 드라이버 제어판 화면에서는 현재 버퍼 크기(샘플)와 그에 따른 지연(ms) 표시를 봅니다.",
    example: "2in/2out · 48V · 24bit/192kHz · USB-C",
    related: [
      "dac",
      "audio-driver-api",
      "audio-latency",
      "gain-staging",
      "phantom-power",
    ],
    sources: [hardwareSources.soundCard, hardwareSources.dac],
  },
  {
    id: "mechanical-switch",
    term: "기계식 스위치",
    aliases: ["기계식 키 스위치", "mechanical switch", "MX 스위치"],
    category: "주변기기와 인터페이스",
    definition:
      "키 하나마다 독립된 물리 스위치를 두고, 스템이 눌리면 금속 접점이나 광·자기 센서가 도통을 알리는 입력 방식입니다. 러버돔이 고무 시트 하나로 모든 접점을 만드는 것과 달리 스프링 하중, 작동 지점, 촉감을 스위치 단위로 설계합니다. 리니어·택타일·클리키는 눌리는 순간의 촉감과 소리를 구분한 분류입니다.",
    whyItMatters:
      "스위치 종류는 반응 속도가 아니라 손끝 감각과 소음을 결정하는데, 클리키를 쓰면 입력이 빨라진다고 오해하기 쉽습니다. 실제 입력 지연은 디바운스 처리와 폴링 레이트에서 훨씬 크게 갈리므로, 스위치는 취향과 소음 환경을 기준으로 고르는 편이 맞습니다.",
    lookFor:
      "제품 스펙표의 스위치 형식, 작동 압력(gf), 작동 지점(mm), 총 이동 거리 항목을 봅니다. 핫스왑 지원 여부와 소켓 규격이 적혀 있으면 나중에 스위치만 갈아 끼울 수 있습니다.",
    example: "리니어 · 작동 45gf · 작동점 2.0mm · 총 4.0mm",
    related: [
      "switch-debounce",
      "key-rollover",
      "keyboard-layout",
      "polling-rate",
    ],
    sources: [hardwareSources.keyboardTechnology],
  },
  {
    id: "key-rollover",
    term: "NKRO와 키 롤오버",
    aliases: ["N키 롤오버", "NKRO", "6KRO"],
    category: "주변기기와 인터페이스",
    definition:
      "동시에 눌린 키를 몇 개까지 각각 구분해 보고할 수 있는지를 나타내는 값입니다. NKRO는 눌린 키 개수에 제한을 두지 않는 구성이고, 6KRO는 표준 HID 키보드 리포트가 한 번에 담는 키 코드 칸이 여섯 개인 데서 나옵니다. 매트릭스 배선에 다이오드가 없으면 누르지 않은 키가 눌린 것처럼 보이는 고스팅이 생깁니다.",
    whyItMatters:
      "게임이나 단축키 조합에서 키가 씹히면 스위치 불량으로 의심하기 쉽지만, 대개는 롤오버 한계와 고스팅 문제입니다. 또한 NKRO 키보드도 BIOS 화면이나 일부 부팅 환경에서는 6KRO 호환 모드로 동작한다는 점을 알아 두어야 합니다.",
    lookFor:
      "스펙표의 NKRO, 6KRO, 안티고스팅 표기와 USB 연결 시 NKRO 지원 여부를 확인합니다. 제조사 소프트웨어의 리포트 모드 설정과 온라인 키 테스트 페이지에서 동시 입력을 눌러 확인할 수 있습니다.",
    example: "USB NKRO · BIOS 호환 모드에서는 6KRO",
    related: ["mechanical-switch", "hid", "switch-debounce", "keyboard-layout"],
    sources: [
      hardwareSources.keyRollover,
      hardwareSources.humanInterfaceDevice,
    ],
  },
  {
    id: "polling-rate",
    term: "폴링 레이트",
    aliases: ["폴링 주기", "polling rate", "리포트 레이트"],
    category: "주변기기와 인터페이스",
    definition:
      "호스트가 입력 장치에 상태를 물어보는 주기이며 Hz로 표기합니다. 1000Hz는 1ms마다 한 번 보고 기회가 있다는 뜻이고, USB에서는 장치가 요청한 인터벌을 호스트 컨트롤러가 스케줄링해 실제 주기를 정합니다. 이 주기가 입력이 전달되기까지의 대기 시간 상한을 결정합니다.",
    whyItMatters:
      "Hz를 올리면 곧바로 조준이 정확해진다고 보기 쉽지만, 실제로 줄어드는 것은 밀리초 단위의 보고 지연과 그 흔들림입니다. 높은 폴링은 CPU 인터럽트와 무선 배터리 소모를 늘리므로 센서 품질이나 프레임 타임이 더 큰 병목이면 이득이 작습니다.",
    lookFor:
      "스펙표의 폴링 레이트 또는 리포트 레이트 항목과 제조사 소프트웨어의 설정값을 봅니다. 온라인 리포트 레이트 측정 페이지나 리뷰의 클릭 지연 그래프에서 실제 보고 간격을 확인할 수 있습니다.",
    example: "1000Hz (1ms) · 최대 8000Hz 선택 가능",
    related: ["mouse-sensor", "hid", "input-lag", "wireless-24g-bt"],
    sources: [
      hardwareSources.computerMouse,
      hardwareSources.humanInterfaceDevice,
    ],
  },
  {
    id: "switch-debounce",
    term: "디바운스",
    aliases: ["채터링 방지", "debounce", "디바운싱"],
    category: "주변기기와 인터페이스",
    definition:
      "금속 접점이 붙거나 떨어지는 순간 수 밀리초 동안 신호가 여러 번 튀는 채터링을 걸러 한 번의 입력으로 확정하는 처리입니다. 펌웨어는 상태가 바뀐 뒤 정해진 시간 동안 값이 유지될 때만 입력으로 인정합니다. 이때 기다리는 시간이 그대로 입력 경로에 더해지는 지연이 됩니다.",
    whyItMatters:
      "같은 키가 두 번 입력되는 증상을 소프트웨어 탓으로 넘기기 쉽지만, 접점이 마모되어 채터링이 늘어난 신호인 경우가 많습니다. 반대로 디바운스 시간을 무작정 줄이면 지연은 조금 줄어도 중복 입력이 늘어나므로 안정성과 맞바꾸는 설정입니다.",
    lookFor:
      "제조사 소프트웨어의 디바운스 시간(ms) 설정이나 자기식 키보드의 래피드 트리거 항목을 봅니다. 리뷰의 클릭 지연 측정 그래프에서 디바운스 구간이 지연으로 잡히는 것을 확인할 수 있습니다.",
    example: "디바운스 5ms 기본 · 1ms까지 조절",
    related: ["mechanical-switch", "key-rollover", "polling-rate", "input-lag"],
    sources: [hardwareSources.keyboardTechnology],
  },
  {
    id: "keyboard-layout",
    term: "배열과 레이아웃",
    aliases: ["키 배열", "keyboard layout", "ANSI/ISO"],
    category: "주변기기와 인터페이스",
    definition:
      "물리 배열은 키의 개수와 크기, 위치를 정한 것이고 논리 배열은 각 키가 어떤 문자로 해석되는지를 정한 것입니다. 풀사이즈, 텐키리스, 75%, 60%는 물리 키 구성을 얼마나 줄였는지를 가리키고, ANSI와 ISO는 엔터와 왼쪽 시프트 모양이 다른 물리 규격입니다. QWERTY나 두벌식 같은 논리 배열은 OS 설정이 바꿉니다.",
    whyItMatters:
      "키캡을 새로 사면서 배열 호환을 확인하지 않아 시프트나 엔터 키가 맞지 않는 일이 흔합니다. 또한 키가 없는 60% 배열은 기능을 잃는 것이 아니라 레이어 조합으로 옮긴 것이므로, 숫자패드 사용 빈도와 마우스 공간을 기준으로 고르는 편이 맞습니다.",
    lookFor:
      "스펙표의 키 수, ANSI/ISO 표기, 배열 이름(TKL, 75%)과 키캡 프로파일 항목을 봅니다. OS의 키보드 입력 설정에서 논리 배열과 입력기를 확인하고 바꿀 수 있습니다.",
    example: "ANSI 87키 TKL · 체리 프로파일 키캡",
    related: ["mechanical-switch", "key-rollover", "switch-debounce", "hid"],
    sources: [hardwareSources.keyboardTechnology],
  },
  {
    id: "mouse-sensor",
    term: "마우스 센서와 DPI",
    aliases: ["광학 센서", "DPI", "CPI"],
    category: "주변기기와 인터페이스",
    definition:
      "광학 센서가 표면 이미지를 초당 수천 번 찍어 프레임 사이의 이동량을 계산하고 이를 카운트로 보고하는 장치입니다. DPI 또는 CPI는 1인치 이동당 보고되는 카운트 수여서 커서 이동 배율을 정할 뿐 정밀도 자체를 뜻하지 않습니다. 최대 추적 속도(IPS)와 최대 가속도는 빠른 움직임에서 추적이 끊기는 한계를 나타냅니다.",
    whyItMatters:
      "DPI 숫자가 클수록 좋은 센서라고 오해하기 쉽지만, 실제로 중요한 값은 추적 오차와 최대 추적 속도이며 낮은 DPI에서도 손실은 거의 없습니다. OS나 게임에서 감도를 다시 곱하면 보고 값이 보간되므로 DPI는 실사용 감도에 맞춰 정하는 편이 낫습니다.",
    lookFor:
      "스펙표의 센서 모델명, 최대 DPI, 최대 추적 속도(IPS), 최대 가속도(G) 항목을 봅니다. 리뷰 사이트의 센서 테스트 그래프에서 속도별 오차와 스무딩 구간을 확인할 수 있습니다.",
    example: "DPI 800 · 폴링 1000Hz · 최대 추적 속도 IPS 표기",
    related: ["polling-rate", "lift-off-distance", "hid", "wireless-24g-bt"],
    sources: [hardwareSources.computerMouse],
  },
  {
    id: "lift-off-distance",
    term: "리프트 오프 거리",
    aliases: ["LOD", "lift-off distance", "리프트오프"],
    category: "주변기기와 인터페이스",
    definition:
      "마우스를 패드에서 들어 올렸을 때 센서가 이동 보고를 멈추는 높이입니다. 센서는 표면 이미지의 선명도가 기준 아래로 떨어지면 추적을 중단하도록 설계되어 있고, 그 임계값을 펌웨어에서 조절합니다. 보통 밀리미터 단위로 표기하며 패드 재질과 색에 따라 실제 높이가 달라집니다.",
    whyItMatters:
      "낮은 감도로 마우스를 자주 들어 옮기는 사용자는 이 거리가 길면 들어 올리는 동안 커서가 밀려 조준이 어긋납니다. 반대로 최소로 낮추면 패드가 얇거나 표면이 어두울 때 추적이 끊기므로, 실제 쓰는 패드에서 표면 보정을 다시 하는 편이 안전합니다.",
    lookFor:
      "제조사 소프트웨어의 LOD 설정과 표면 보정(surface calibration) 메뉴를 봅니다. 리뷰 사이트의 LOD 측정 항목이 종이 몇 장 두께를 기준으로 실제 값을 보여 줍니다.",
    example: "LOD 1mm / 2mm 선택 · 표면 보정 지원",
    related: ["mouse-sensor", "polling-rate", "hid"],
    sources: [hardwareSources.computerMouse],
  },
  {
    id: "wireless-24g-bt",
    term: "2.4GHz 동글과 블루투스",
    aliases: ["무선 동글", "2.4GHz 무선", "Bluetooth 연결"],
    category: "주변기기와 인터페이스",
    definition:
      "전용 동글은 제조사가 정한 프로토콜로 마우스나 키보드와 직접 링크를 맺어 짧은 보고 주기를 유지합니다. 블루투스는 여러 기기와 호환되는 표준 프로토콜을 쓰는 대신 연결 인터벌과 절전 규칙이 규격에 묶여 있습니다. 둘 다 2.4GHz 대역을 쓰지만 링크를 스케줄링하는 방식이 다릅니다.",
    whyItMatters:
      "무선은 유선보다 느리다고 뭉뚱그리기 쉽지만, 전용 동글 방식은 보고 주기가 유선과 비슷한 수준까지 좁혀져 있고 체감 차이는 블루투스 쪽에서 큽니다. 대신 동글은 USB 포트를 계속 차지하고 잃어버리면 대체가 어렵다는 점을 함께 봐야 합니다.",
    lookFor:
      "스펙표의 연결 방식 항목에서 전용 2.4GHz 수신기, Bluetooth 버전, 유선 겸용 여부를 확인합니다. OS의 블루투스 설정과 장치 관리자에서 지금 어떤 방식으로 붙어 있는지 볼 수 있습니다.",
    example: "2.4GHz 동글 1000Hz · Bluetooth 겸용 · 유선 지원",
    related: [
      "polling-rate",
      "mouse-sensor",
      "hid",
      "usb-generation",
      "wifi-generation",
    ],
    sources: [hardwareSources.bluetooth],
  },
  {
    id: "hid",
    term: "HID",
    aliases: ["Human Interface Device", "휴먼 인터페이스 장치", "HID 클래스"],
    category: "주변기기와 인터페이스",
    definition:
      "USB와 블루투스가 공통으로 쓰는 입력 장치 클래스 규격으로, 장치가 자신의 보고 형식을 리포트 디스크립터로 알려 주면 OS가 표준 드라이버로 해석합니다. 덕분에 키보드나 마우스는 별도 드라이버 없이 연결하는 즉시 동작합니다. 매크로나 조명 같은 확장 기능은 보통 벤더 정의 리포트로 따로 주고받습니다.",
    whyItMatters:
      "제조사 소프트웨어를 지워도 기본 입력이 되는 이유와 BIOS 화면에서 일부 기능만 동작하는 이유가 모두 HID 표준 범위에서 갈립니다. 드라이버를 새로 깔면 지연이 줄어든다는 기대는 대개 근거가 없고, 실제 지연은 폴링과 디바운스가 좌우합니다.",
    lookFor:
      "Windows 장치 관리자의 휴먼 인터페이스 장치 목록이나 macOS 시스템 리포트의 USB 항목에서 장치 클래스를 확인합니다. 스펙표에는 드라이버 불필요 또는 plug and play 표기로 나타납니다.",
    example: "HID 준수 키보드 · 확장 기능은 벤더 정의 리포트",
    related: [
      "key-rollover",
      "polling-rate",
      "usb-generation",
      "wireless-24g-bt",
    ],
    sources: [hardwareSources.humanInterfaceDevice, hardwareSources.usb],
  },
  {
    id: "usb-generation",
    term: "USB 세대 이름",
    aliases: ["USB 3.2 Gen", "SuperSpeed USB", "USB 속도 등급"],
    category: "주변기기와 인터페이스",
    definition:
      "USB 규격은 신호 속도 등급과 마케팅 이름이 여러 번 바뀌어 같은 속도에 여러 이름이 붙어 있습니다. 5Gbps 등급은 USB 3.0에서 3.1 Gen 1, 다시 3.2 Gen 1으로 이름만 바뀌었고 그 뒤에 10Gbps와 20Gbps 등급이 추가되었습니다. 최신 표기 지침은 SuperSpeed 대신 USB 10Gbps처럼 속도를 직접 쓰도록 권합니다.",
    whyItMatters:
      "Gen 1과 Gen 2를 세대 순서로 오해해 3.2라는 숫자만 보고 20Gbps를 기대하기 쉽습니다. 또한 커넥터 모양과 속도 등급은 별개여서 USB-C 포트라고 고속을 보장하지 않으므로, 포트 옆 표기와 스펙표를 함께 읽어야 합니다.",
    lookFor:
      "메인보드나 노트북 스펙표의 포트 목록에서 Gbps 등급과 커넥터 형태를 따로 확인합니다. Windows 장치 관리자의 USB 컨트롤러 항목이나 macOS 시스템 리포트의 USB 트리에서 실제 링크 속도를 볼 수 있습니다.",
    example: "USB 10Gbps (USB 3.2 Gen 2) · Type-C",
    related: [
      "usb-pd",
      "usb4",
      "thunderbolt",
      "cable-rating",
      "dock-bandwidth",
    ],
    sources: [hardwareSources.usb, hardwareSources.usbHardware],
  },
  {
    id: "usb-pd",
    term: "USB Power Delivery",
    aliases: ["USB PD", "Power Delivery", "PD 충전"],
    category: "주변기기와 인터페이스",
    definition:
      "USB-C 케이블의 CC 라인으로 공급 측과 수요 측이 전압과 전류 조합을 협상해 전력을 주고받는 규격입니다. 기본 5V 외에 9V, 15V, 20V 같은 고정 프로파일과 전압을 잘게 조절하는 PPS 모드를 제공합니다. 확장 규격은 28V 이상 구간을 더해 최대 240W까지 다룹니다.",
    whyItMatters:
      "충전기의 W 숫자만 보고 고르면 기기가 요구하는 전압 프로파일이 없어 저속 충전에 머무는 일이 생깁니다. 또한 W는 순간 전력이고 배터리 용량은 Wh라는 다른 단위이므로, 충전 속도는 지원 프로파일과 케이블 등급을 함께 확인해야 합니다.",
    lookFor:
      "충전기와 기기 스펙표의 지원 PD 프로파일 목록(전압/전류)과 PPS 지원 여부를 봅니다. USB-C 전력 측정기나 OS의 전원 정보 화면에서 실제 협상된 전압과 전류를 확인할 수 있습니다.",
    example: "PD · 5V/9V/15V/20V 3A · PPS 지원",
    related: [
      "usb-generation",
      "cable-rating",
      "thunderbolt",
      "usb4",
      "dock-bandwidth",
    ],
    sources: [hardwareSources.usb, hardwareSources.usbHardware],
  },
  {
    id: "thunderbolt",
    term: "썬더볼트",
    aliases: ["Thunderbolt", "TB4", "썬더볼트 포트"],
    category: "주변기기와 인터페이스",
    definition:
      "PCIe와 DisplayPort 신호를 하나의 링크에 실어 나르는 고속 인터페이스로, 최근 세대는 USB-C 커넥터를 쓰고 USB 규격도 함께 지원합니다. 3세대와 4세대는 40Gbps 등급을 공유하지만 4는 최소 요구 사항을 높여 PCIe 대역폭과 다중 디스플레이 지원을 보장합니다. 데이지 체인으로 여러 장치를 한 포트에 이어 붙일 수 있습니다.",
    whyItMatters:
      "USB-C는 포트 모양이 같아 썬더볼트인지 구분하지 못한 채 도크나 외장 GPU를 샀다가 동작하지 않는 일이 흔합니다. 또한 40Gbps는 PCIe 터널과 디스플레이가 나눠 쓰는 총량이라, 고해상도 모니터를 물리면 저장장치에 남는 대역폭이 줄어듭니다.",
    lookFor:
      "포트 옆 번개 표시와 스펙표의 Thunderbolt 세대 표기를 확인합니다. Windows의 Thunderbolt 제어 센터나 macOS 시스템 리포트의 Thunderbolt/USB4 항목에서 연결 속도와 장치 체인을 볼 수 있습니다.",
    example: "Thunderbolt 4 · 40Gbps · 데이지 체인 지원",
    related: [
      "usb4",
      "usb-generation",
      "dock-bandwidth",
      "pcie-lane",
      "displayport-version",
    ],
    sources: [hardwareSources.thunderbolt],
  },
  {
    id: "usb4",
    term: "USB4",
    aliases: ["USB4 40Gbps", "USB4 v2", "USB4 터널링"],
    category: "주변기기와 인터페이스",
    definition:
      "썬더볼트 3 규격을 바탕으로 표준화된 USB 세대로, USB-C 커넥터 하나에서 데이터와 DisplayPort, PCIe 신호를 터널링해 전송합니다. 기본 등급은 20Gbps와 40Gbps이고 버전 2.0에서 80Gbps 등급이 추가되었습니다. 호스트는 필요에 따라 총 대역폭을 각 터널에 나눠 배정합니다.",
    whyItMatters:
      "USB4 표기만 보고 40Gbps와 PCIe 터널을 당연히 기대하기 쉽지만, 20Gbps만 지원하거나 PCIe 터널이 선택 사항인 구현이 있습니다. 썬더볼트 인증과 USB4 표기는 보장 범위가 다르므로 도크나 외장 SSD를 살 때는 두 표기를 모두 확인해야 합니다.",
    lookFor:
      "스펙표의 USB4 등급(Gbps)과 PCIe 터널, DisplayPort Alt Mode 지원 여부를 각각 확인합니다. macOS 시스템 리포트의 Thunderbolt/USB4 항목과 Windows 장치 관리자에서 실제 링크 상태를 볼 수 있습니다.",
    example: "USB4 40Gbps · PCIe 터널 지원 · DP Alt Mode",
    related: [
      "thunderbolt",
      "usb-generation",
      "usb-pd",
      "dock-bandwidth",
      "usb-c-dp-alt",
    ],
    sources: [hardwareSources.usb4, hardwareSources.usb],
  },
  {
    id: "dock-bandwidth",
    term: "도크 대역폭 공유",
    aliases: ["도크 대역폭", "대역폭 공유", "dock bandwidth"],
    category: "주변기기와 인터페이스",
    definition:
      "도크는 호스트와 이어진 링크 하나를 여러 장치가 나눠 쓰는 구조라서 모니터, 저장장치, 이더넷이 같은 총 대역폭을 놓고 경쟁합니다. 디스플레이 신호가 필요한 만큼 먼저 확보되고 남은 몫을 데이터 터널이 쓰는 방식이 일반적입니다. 그래서 연결 조합이 바뀌면 각 장치의 실효 속도도 달라집니다.",
    whyItMatters:
      "도크에 물린 외장 SSD 속도가 안 나오면 SSD를 의심하기 쉽지만, 고해상도 모니터가 대역폭을 먼저 가져간 결과인 경우가 많습니다. 또한 도크의 포트 개수는 동시 최대 성능을 보장하지 않으므로 실제로 함께 쓸 조합을 기준으로 골라야 합니다.",
    lookFor:
      "도크 스펙표의 업스트림 규격(Thunderbolt, USB4, USB 10Gbps)과 동시 사용 시 제한을 적은 각주를 봅니다. 모니터를 뺀 상태와 연결한 상태에서 저장장치 속도를 비교하면 공유량을 확인할 수 있습니다.",
    example: "업스트림 40Gbps · 디스플레이 우선 배정 후 데이터 공유",
    related: ["thunderbolt", "usb4", "usb-generation", "link-bandwidth", "dsc"],
    sources: [hardwareSources.thunderbolt, hardwareSources.usb4],
  },
  {
    id: "cable-rating",
    term: "케이블 등급",
    aliases: ["eMarker", "USB-C 케이블 등급", "케이블 인증"],
    category: "주변기기와 인터페이스",
    definition:
      "USB-C 케이블은 겉모양이 같아도 지원하는 신호 속도와 전류 한도가 다르며, 전자 마킹 칩이 자신의 능력을 호스트에 알려 줍니다. 충전 전용 케이블에는 고속 신호선이 아예 없고, 5A 전류를 쓰려면 전자 마킹이 필수입니다. 길이가 길어지면 고속 등급을 유지하기 위해 능동 회로가 들어갑니다.",
    whyItMatters:
      "케이블은 다 같다고 보고 아무 선이나 쓰다가 모니터가 낮은 해상도로 잡히거나 충전 속도가 떨어지는 일이 흔합니다. 속도 등급과 전력 등급은 서로 다른 항목이어서 240W를 지원하는 케이블이라도 데이터는 480Mbps만 되는 제품이 있습니다.",
    lookFor:
      "케이블 몸체나 커넥터의 인증 로고와 포장의 Gbps, W 표기를 함께 봅니다. USB-C 전력 측정기나 OS의 디스플레이 연결 정보에서 실제 협상된 속도와 전력을 확인할 수 있습니다.",
    example: "USB4 40Gbps · 240W · eMarker 내장 · 0.8m",
    related: [
      "usb-pd",
      "usb-generation",
      "usb4",
      "thunderbolt",
      "usb-c-dp-alt",
    ],
    sources: [hardwareSources.usbHardware, hardwareSources.usb],
  },
  {
    id: "capture-card",
    term: "캡처 카드",
    aliases: ["캡처 보드", "capture card", "비디오 캡처"],
    category: "주변기기와 인터페이스",
    definition:
      "HDMI 같은 영상 입력을 받아 컴퓨터가 다룰 수 있는 프레임으로 변환하는 장치입니다. 내부형은 PCIe 슬롯에, 외장형은 USB로 연결하며 그 연결 대역폭이 지원 해상도와 주사율의 상한을 정합니다. 패스스루 출력은 입력 신호를 모니터로 그대로 흘려보내 조작 화면의 지연을 피하게 해 줍니다.",
    whyItMatters:
      "스펙표의 해상도 표기는 패스스루 사양과 실제 녹화 사양이 다른 경우가 많아 4K 패스스루가 4K 녹화를 뜻하지 않습니다. 또 HDCP가 걸린 소스는 규격상 캡처되지 않으므로 검은 화면이 나오는 것을 기기 고장으로 오해하기 쉽습니다.",
    lookFor:
      "스펙표에서 입력, 패스스루, 녹화 사양을 각각 나눠 읽고 연결 방식(PCIe 레인 수, USB 등급)을 확인합니다. 캡처 소프트웨어의 장치 속성에서 실제로 들어오는 해상도, 주사율, 색 형식을 볼 수 있습니다.",
    example: "패스스루 4K60 · 녹화 1440p60 · USB 10Gbps",
    related: [
      "hdmi-version",
      "usb-generation",
      "pcie-lane",
      "hardware-encoder",
      "chroma-subsampling",
    ],
    sources: [hardwareSources.videoCapture, hardwareSources.hdmi],
  },
  {
    id: "ethernet-speed",
    term: "이더넷 속도",
    aliases: ["유선 랜 속도", "Gigabit Ethernet", "링크 속도"],
    category: "주변기기와 인터페이스",
    definition:
      "이더넷 링크 속도는 양쪽 장치가 자동 협상으로 정하며 1000BASE-T, 2.5GBASE-T, 10GBASE-T처럼 규격 이름 안에 속도가 들어 있습니다. 표기는 Gbps 단위의 비트 속도여서 1Gbps 링크의 이론상 최대 전송량은 약 125MB/s입니다. 실제 속도는 랜카드, 케이블, 상대 장치 가운데 가장 낮은 조건에 맞춰집니다.",
    whyItMatters:
      "공유기를 2.5G로 바꿔도 랜카드나 케이블 한쪽이 1G면 링크 전체가 1G로 내려간다는 점을 놓치기 쉽습니다. 또한 인터넷 요금제 속도와 내부 랜 속도는 별개이고 Gbps와 MB/s는 8배 차이 나는 단위이므로 섞어 읽으면 안 됩니다.",
    lookFor:
      "메인보드나 공유기 스펙표의 LAN 컨트롤러와 지원 속도, 케이블의 Cat 등급 표기를 확인합니다. Windows 어댑터 상태 창이나 macOS 시스템 리포트의 네트워크 항목에서 협상된 링크 속도를 볼 수 있습니다.",
    example: "2.5GBASE-T · Cat 5e 이상 · 협상 링크 2.5Gbps",
    related: ["wifi-generation", "cable-rating", "dock-bandwidth", "chipset"],
    sources: [hardwareSources.ethernet],
  },
  {
    id: "wifi-generation",
    term: "Wi-Fi 세대",
    aliases: ["Wi-Fi 6", "802.11 표준", "무선랜 세대"],
    category: "주변기기와 인터페이스",
    definition:
      "Wi-Fi 세대는 IEEE 802.11 표준 개정을 숫자로 부르는 이름이며 Wi-Fi 5는 802.11ac, 6은 ax, 7은 be에 해당합니다. 세대가 오르면 채널 폭 확대, 변조 밀도 증가, 다중 사용자 처리 개선으로 총 처리량이 올라갑니다. Wi-Fi 6E와 7은 6GHz 대역을 추가로 쓸 수 있습니다.",
    whyItMatters:
      "스펙표의 최대 속도는 모든 스트림과 최대 채널 폭을 가정한 물리 계층 값이라 실제 전송량과 크게 다릅니다. 또한 무선은 공유기와 단말 중 낮은 쪽의 세대와 스트림 수에 맞춰지므로 공유기만 바꿔서는 기대만큼 오르지 않습니다.",
    lookFor:
      "스펙표의 지원 표준(802.11be 등), 사용 대역(2.4/5/6GHz), 스트림 수(2x2) 항목을 봅니다. OS의 Wi-Fi 상태 화면에서 지금 접속한 대역과 채널 폭, 협상 속도를 확인할 수 있습니다.",
    example: "802.11be (Wi-Fi 7) · 2x2 · 6GHz 160MHz",
    related: ["ethernet-speed", "wireless-24g-bt", "dock-bandwidth", "chipset"],
    sources: [hardwareSources.wifi],
  },
  {
    id: "esd",
    term: "정전기 방전(ESD)",
    aliases: ["ESD", "정전기 방전", "electrostatic discharge"],
    category: "진단과 운영",
    definition:
      "서로 다른 물체가 마찰이나 접촉으로 전하 불균형을 이루었다가 순간적으로 방전되며 수백에서 수천 볼트의 전위차가 아주 짧은 시간에 흐르는 현상입니다. 반도체의 얇은 게이트 산화막은 이 전압을 견디지 못해 즉시 뚫리거나, 손상이 누적되어 나중에 간헐적 오류로 나타납니다.",
    whyItMatters:
      "사람이 따끔함을 느끼지 못하는 수준의 전위차로도 칩은 손상되므로, 아무 느낌이 없었으니 괜찮다는 판단은 틀립니다. 조립 직후의 원인 불명 부팅 실패나 몇 주 뒤의 간헐적 오류가 여기서 시작되며, 이런 손상은 외관으로 확인되지 않습니다.",
    lookFor:
      "부품 포장의 은색 정전기 차폐 봉투와 ESD 경고 마크, 손목 스트랩과 접지 매트에 표기된 접지 저항 값을 확인합니다. 메인보드 매뉴얼 앞쪽의 취급 주의 항목에도 접지 절차가 적혀 있습니다.",
    example: "ESD 차폐백 포장 · 손목 스트랩 1MΩ 접지",
    related: [
      "minimum-boot",
      "post",
      "rma-warranty",
      "binary-search-diagnosis",
    ],
    sources: [hardwareSources.electrostaticDischarge],
  },
  {
    id: "minimum-boot",
    term: "최소 구성 부팅",
    aliases: ["최소 구성 테스트", "최소 부팅", "minimum boot"],
    category: "진단과 운영",
    definition:
      "부팅에 반드시 필요한 부품만 남기고 나머지를 전부 분리한 상태에서 전원을 넣어 보는 절차입니다. 보통 CPU와 메모리 한 개, 메인보드, 전원 공급 장치, 영상 출력만 남기고 확장 카드와 여분의 저장장치, 주변기기를 제거해 변수를 줄입니다.",
    whyItMatters:
      "부팅이 안 될 때 부품을 하나씩 새로 사서 바꿔 보는 방식은 비용만 늘리고 원인을 좁히지 못합니다. 최소 구성에서 POST가 통과되면 원인은 제거한 쪽에 있고, 그래도 안 되면 남긴 몇 가지 안에 있다는 사실이 확정되므로 탐색 범위가 크게 줄어듭니다.",
    lookFor:
      "메인보드 매뉴얼의 최소 구성 안내와 메모리 한 개일 때 꽂아야 할 슬롯 표기를 먼저 확인합니다. 전원을 넣은 뒤에는 보드의 POST 코드 표시창이나 진단 LED가 어느 단계에서 멈추는지 봅니다.",
    example: "CPU + 메모리 1개(권장 슬롯) + 보드 + PSU",
    related: [
      "post",
      "post-code",
      "cmos-battery",
      "binary-search-diagnosis",
      "esd",
    ],
    sources: [hardwareSources.powerOnSelfTest],
  },
  {
    id: "post-code",
    term: "POST 코드와 비프",
    aliases: ["POST 코드", "디버그 LED", "비프음 코드"],
    category: "진단과 운영",
    definition:
      "전원을 넣은 뒤 펌웨어가 CPU, 메모리, 그래픽, 저장장치 순으로 초기화를 진행하면서 각 단계의 진행 상태를 두 자리 16진수 코드나 정해진 길이의 경고음, 단계별 LED로 알리는 방식입니다. 진행이 멈춘 지점의 표시가 실패한 단계를 가리킵니다.",
    whyItMatters:
      "화면이 나오지 않으면 그래픽카드부터 의심하기 쉽지만, 표시가 메모리 단계에서 멈춰 있다면 원인은 메모리 초기화입니다. 코드를 읽지 않으면 멀쩡한 부품을 교체하며 시간을 쓰게 되고, 같은 증상에도 원인이 여러 가지라는 점을 놓칩니다.",
    lookFor:
      "메인보드의 두 자리 세그먼트 표시창이나 CPU·DRAM·VGA·BOOT 네 개 진단 LED를 봅니다. 코드의 의미는 매뉴얼 뒤쪽 POST 코드 표에 정리되어 있고, 표시창이 없는 보드는 스피커 헤더에 부저를 연결해 비프 패턴을 듣습니다.",
    example: "DRAM LED 점등 유지 · 코드 진행 멈춤",
    related: [
      "post",
      "minimum-boot",
      "uefi-bios",
      "memtest",
      "binary-search-diagnosis",
    ],
    sources: [hardwareSources.powerOnSelfTest, hardwareSources.uefi],
  },
  {
    id: "memtest",
    term: "메모리 테스트",
    aliases: ["MemTest86", "메모리 검증", "memtest"],
    category: "진단과 운영",
    definition:
      "메모리 전 영역에 정해진 패턴을 쓰고 다시 읽어 비교하면서 비트가 뒤집히는 주소를 찾아내는 검사입니다. 운영체제 밖에서 부팅해 실행하는 방식이 표준인데, OS가 이미 점유한 영역까지 포함해 물리 주소 전체를 덮어써야 하기 때문입니다.",
    whyItMatters:
      "무작위 블루스크린이나 압축 해제 오류를 소프트웨어 문제로 오해하기 쉽지만, 상당수는 XMP나 EXPO 프로파일이 그 조합에서 불안정해 생깁니다. 한 바퀴 통과했으니 안전하다는 판단도 틀리며, 온도가 오른 뒤 여러 패스에서 나타나는 오류가 흔합니다.",
    lookFor:
      "부팅 USB로 메모리 테스트를 실행하고 화면의 오류 개수, 완료한 패스 수, 오류가 난 주소를 봅니다. 오류가 나오면 UEFI에서 XMP와 EXPO를 끄고 정격 속도로 다시 시험해 프로파일 문제인지 모듈 불량인지 나눕니다.",
    example: "4 pass 완료 · Errors 0 · EXPO 적용 상태",
    related: [
      "xmp-expo",
      "memory-timing",
      "ecc-memory",
      "stress-test",
      "post-code",
    ],
    sources: [hardwareSources.memtest],
  },
  {
    id: "stress-test",
    term: "스트레스 테스트",
    aliases: ["부하 테스트", "안정성 테스트", "stress test"],
    category: "진단과 운영",
    definition:
      "CPU와 GPU, 메모리, 전원부에 지속적인 고부하를 걸어 두고 온도와 클럭, 전력, 오류 발생을 관찰하는 검사입니다. 짧은 순간에는 드러나지 않는 발열 포화와 전원부 한계, 미세한 오버클럭 불안정이 수십 분 단위의 부하에서 비로소 나타납니다.",
    whyItMatters:
      "통과 여부만 보고 안정적이라고 판정하면 클럭이 내려간 채 통과한 상태를 놓칩니다. 또 AVX 같은 극단적 부하의 온도를 실사용 온도로 오해해 냉각을 과하게 사는 경우도 많으므로, 어떤 종류의 부하로 몇 분을 돌렸는지를 함께 봐야 합니다.",
    lookFor:
      "모니터링 도구에서 코어 클럭과 패키지 전력, 온도, 스로틀 표시를 같은 시간 축에 놓고 봅니다. 부하 시작 후 십여 분 사이에 클럭이 계단식으로 내려가는지, 전력이 설정된 한계값에 붙어 있는지가 판단 지점입니다.",
    example: "10분 후 온도 포화 · 클럭 하락 · 전력 한계 도달",
    related: [
      "thermal-throttling",
      "tdp",
      "boost-clock",
      "monitoring-tool",
      "memtest",
    ],
    sources: [
      hardwareSources.thermalDesignPower,
      hardwareSources.dynamicFrequencyScaling,
    ],
  },
  {
    id: "benchmark-synthetic-real",
    term: "합성 벤치마크와 실사용",
    aliases: ["합성 벤치", "synthetic benchmark", "실사용 측정"],
    category: "진단과 운영",
    definition:
      "합성 벤치마크는 특정 연산을 반복해 하나의 점수로 환산하는 표준화된 부하이고, 실사용 측정은 실제 게임과 빌드, 인코딩 작업의 소요 시간이나 프레임을 직접 재는 방식입니다. 앞쪽은 비교 재현성이, 뒤쪽은 내 작업에 대한 대표성이 강점입니다.",
    whyItMatters:
      "점수가 20퍼센트 높다고 내 작업이 20퍼센트 빨라지지는 않습니다. 합성 부하는 데이터가 캐시에 다 들어가거나 한 종류 명령만 쓰는 경우가 많아 병목 구조가 실제와 다르기 때문입니다. 구매 판단은 자기 워크로드를 닮은 측정치에 무게를 둬야 합니다.",
    lookFor:
      "리뷰에서 점수 막대만 보지 말고 테스트 설정과 데이터셋 크기, 반복 횟수 표기를 확인합니다. 자기 작업이라면 작업 전후 시간을 직접 재고, 같은 조건에서 최소 세 번 반복해 편차가 얼마나 되는지 봅니다.",
    example: "1080p 최고 옵션 · 3회 평균 · 동일 드라이버",
    related: [
      "one-percent-low",
      "workload-profile",
      "bottleneck",
      "stress-test",
      "monitoring-tool",
    ],
    sources: [hardwareSources.benchmark],
  },
  {
    id: "one-percent-low",
    term: "1% low",
    aliases: ["1% 로우", "하위 1퍼센트 프레임"],
    category: "진단과 운영",
    definition:
      "측정 구간에서 기록한 프레임 타임을 모아 느린 쪽 1퍼센트에 해당하는 값을 프레임률로 환산한 지표입니다. 평균 프레임률이 가려 버리는 순간적인 지연을 드러내며, 평균이 같아도 이 값이 낮으면 실제로는 끊김으로 체감됩니다. 하위 1퍼센타일 프레임 타임을 기준으로 계산합니다.",
    whyItMatters:
      "평균 프레임률만 보고 부품을 고르면 평균은 높은데 자주 끊기는 조합을 사게 됩니다. 이 값이 낮아지는 원인은 GPU 연산 성능보다 VRAM 부족과 메모리 지연, 저장장치 로딩, 백그라운드 작업인 경우가 많아 해결책도 완전히 달라집니다.",
    lookFor:
      "리뷰 그래프에서 평균 막대 옆에 함께 놓인 1% low 막대나 프레임 타임 선 그래프의 솟구치는 지점을 봅니다. 직접 잴 때는 측정 도구로 프레임 타임 로그를 남기고 평균과의 격차를 확인합니다.",
    example: "평균 144fps · 1% low 62fps",
    related: [
      "frame-time",
      "stutter-judder",
      "vram",
      "benchmark-synthetic-real",
      "monitoring-tool",
    ],
    sources: [hardwareSources.benchmark],
  },
  {
    id: "monitoring-tool",
    term: "모니터링 도구",
    aliases: ["하드웨어 모니터", "센서 로깅", "hardware monitor"],
    category: "진단과 운영",
    definition:
      "메인보드와 부품의 센서 값을 읽어 온도와 클럭, 전압, 전력, 팬 회전수, 사용률을 실시간으로 보여 주고 로그로 남기는 프로그램입니다. 값 자체는 부품 안의 온도 감지 회로와 전류 측정 회로에서 나오며, 도구는 그것을 해석해 표시할 뿐입니다.",
    whyItMatters:
      "같은 항목이라도 도구마다 이름과 측정 지점이 달라, CPU 온도 하나만 해도 코어 최대치와 패키지 평균이 서로 다른 값을 냅니다. 순간 값 하나로 판단하면 짧은 스파이크를 상시 문제로 오해하므로, 시간에 따른 로그와 평균을 함께 봐야 합니다.",
    lookFor:
      "Windows 작업 관리자의 성능 탭과 리소스 모니터, macOS의 활동 상태 보기와 시스템 리포트가 기본 확인 지점입니다. 더 자세한 값은 센서 도구의 로깅 기능으로 파일을 남겨 부하 구간과 겹쳐 봅니다.",
    example: "CPU 패키지 온도 · 코어 최대 온도 별도 표기",
    related: [
      "stress-test",
      "thermal-throttling",
      "fan-curve",
      "one-percent-low",
      "binary-search-diagnosis",
    ],
    sources: [
      hardwareSources.thermalDesignPower,
      hardwareSources.dynamicFrequencyScaling,
    ],
  },
  {
    id: "driver-firmware-update",
    term: "드라이버와 펌웨어 갱신",
    aliases: ["드라이버 업데이트", "BIOS 업데이트", "firmware update"],
    category: "진단과 운영",
    definition:
      "드라이버는 운영체제가 장치를 다루기 위해 올리는 소프트웨어 계층이고, 펌웨어는 장치 안의 비휘발성 메모리에 저장되어 장치 스스로를 동작시키는 코드입니다. 드라이버는 재설치로 되돌릴 수 있지만 펌웨어 갱신은 장치 내부를 다시 쓰므로 중간에 끊기면 복구가 어렵습니다.",
    whyItMatters:
      "최신 버전이 항상 낫다는 가정은 틀립니다. 메인보드 UEFI 갱신은 새 CPU 지원이나 메모리 호환처럼 목적이 있을 때 하는 것이고, 저장장치 펌웨어는 특정 결함을 고친다는 공지가 있을 때 의미가 큽니다. 목적 없는 갱신은 되돌릴 수 없는 위험만 더합니다.",
    lookFor:
      "제조사 지원 페이지의 릴리스 노트에서 수정 항목과 지원 CPU 목록, 하위 버전으로 되돌릴 수 있는지를 확인합니다. 보드는 UEFI 안의 갱신 유틸리티에 현재 버전이, 저장장치는 제조사 관리 도구에 펌웨어 버전이 표시됩니다.",
    example: "현재 BIOS 버전 확인 후 릴리스 노트 대조",
    related: [
      "firmware",
      "uefi-bios",
      "smart-attribute",
      "trim",
      "rma-warranty",
    ],
    sources: [hardwareSources.firmware, hardwareSources.uefi],
  },
  {
    id: "failure-bathtub",
    term: "고장 패턴",
    aliases: ["욕조 곡선", "초기 불량", "bathtub curve"],
    category: "진단과 운영",
    definition:
      "부품의 시간당 고장률이 초기에는 제조 결함 때문에 높다가 안정 구간에서 낮게 유지되고, 수명 후반에 마모로 다시 오르는 형태를 말합니다. 곡선의 앞부분을 초기 고장, 가운데를 우발 고장, 뒷부분을 마모 고장이라고 부릅니다.",
    whyItMatters:
      "새 부품이 가장 안전하다는 생각은 초기 고장 구간을 무시한 판단입니다. 조립 직후 몇 주가 오히려 고장 확률이 높은 시기이므로 이때 검증과 백업을 해 두어야 합니다. 반대로 오래 잘 쓴 저장장치는 마모 구간에 들어섰다고 전제하고 다루는 편이 안전합니다.",
    lookFor:
      "저장장치는 S.M.A.R.T.의 전원 인가 시간과 총 기록량, 재할당 섹터 수를 봐서 자신이 곡선의 어디쯤인지 가늠합니다. 제품 스펙표의 보증 기간과 TBW 표기도 제조사가 상정한 수명 구간을 알려 줍니다.",
    example: "Power-On Hours 누적 · 재할당 섹터 0 유지",
    related: [
      "smart-attribute",
      "endurance-tbw",
      "backup-321",
      "rma-warranty",
      "binary-search-diagnosis",
    ],
    sources: [hardwareSources.bathtubCurve, hardwareSources.smart],
  },
  {
    id: "rma-warranty",
    term: "보증과 RMA",
    aliases: ["RMA", "무상 보증", "반품 승인"],
    category: "진단과 운영",
    definition:
      "보증은 제조사가 정한 기간과 조건 안에서 결함 제품을 수리하거나 교체하기로 한 약속이고, RMA는 그 절차를 밟기 위해 제조사로부터 반품 승인 번호를 받아 물건을 보내는 과정입니다. 승인 번호 없이 보낸 물건은 접수되지 않는 경우가 많습니다.",
    whyItMatters:
      "보증 기간이 구매일이 아니라 제품 시리얼의 제조 시점 기준으로 계산되는 경우가 있어, 구매 증빙을 버리면 기간이 줄어듭니다. 또 저장장치 보증은 기간과 총 기록량 중 먼저 도달하는 쪽에서 끝나므로 연수만 보고 안심하면 안 됩니다.",
    lookFor:
      "제품 스펙표의 보증 기간 항목과 저장장치의 총 기록량 병기 조건, 제조사 지원 페이지의 시리얼 조회로 남은 기간을 확인합니다. 증상 재현 기록과 최소 구성 부팅 결과를 정리해 두면 접수와 판정이 빨라집니다.",
    example: "보증: 기간과 총 기록량 중 선도래 시점까지",
    related: [
      "endurance-tbw",
      "failure-bathtub",
      "smart-attribute",
      "minimum-boot",
      "driver-firmware-update",
    ],
    sources: [hardwareSources.bathtubCurve, hardwareSources.solidStateDrive],
  },
  {
    id: "upgrade-priority",
    term: "업그레이드 우선순위",
    aliases: ["업그레이드 순서", "교체 우선순위", "upgrade priority"],
    category: "진단과 운영",
    definition:
      "한정된 예산에서 어느 부품을 먼저 바꿀지 정하는 판단으로, 지금 워크로드에서 실제로 한계에 닿아 있는 자원을 먼저 교체하는 것이 기준입니다. 병목이 아닌 부품을 올리면 나머지가 그대로여서 체감 변화가 거의 생기지 않습니다.",
    whyItMatters:
      "가장 비싼 부품이나 가장 오래된 부품을 먼저 바꾸는 습관은 예산을 낭비합니다. 게임에서 GPU 사용률이 한계에 붙어 있지 않다면 CPU나 메모리 쪽이 먼저이고, 작업 도중 메모리가 모자라 디스크로 밀려나고 있다면 용량 증설이 상위 등급 CPU보다 효과가 큽니다.",
    lookFor:
      "부하 중에 작업 관리자와 센서 로그에서 GPU 사용률, 코어별 점유율, 메모리 사용량, 디스크 활성 시간을 함께 봅니다. 한계치에 오래 머무는 자원이 지금의 병목이며 그것이 우선 교체 대상입니다.",
    example: "GPU 사용률 상시 최대 · CPU 여유 → GPU 우선",
    related: [
      "bottleneck",
      "workload-profile",
      "amdahl-law",
      "one-percent-low",
      "monitoring-tool",
    ],
    sources: [hardwareSources.amdahlLaw, hardwareSources.benchmark],
  },
  {
    id: "workload-profile",
    term: "워크로드 프로파일",
    aliases: ["작업 특성", "사용 프로파일", "workload profile"],
    category: "진단과 운영",
    definition:
      "자신의 실제 작업이 어떤 자원을 어떤 방식으로 쓰는지 정리한 그림입니다. 단일 스레드 위주인지 다중 스레드인지, 데이터가 캐시에 들어가는 크기인지, 순차 대용량 입출력인지 임의 소량 입출력인지, 짧은 폭발인지 지속 부하인지로 나눕니다.",
    whyItMatters:
      "같은 부품이 프로파일에 따라 정반대 평가를 받습니다. 코어가 많은 CPU는 렌더링에 유리하지만 단일 스레드 위주 작업에서는 클럭이 높은 쪽이 낫고, 큐 깊이가 얕은 일상 작업에서는 최대 IOPS가 높은 SSD의 이점이 거의 나타나지 않습니다.",
    lookFor:
      "실제 작업을 돌리면서 코어별 점유율 분포와 메모리 사용량, 디스크 큐 깊이, 읽기와 쓰기 비율, 지속 시간을 기록합니다. 리뷰를 볼 때는 이 프로파일과 가장 닮은 테스트 항목만 골라 비교합니다.",
    example: "단일 스레드 위주 · 얕은 큐 깊이 임의 읽기 중심",
    related: [
      "upgrade-priority",
      "benchmark-synthetic-real",
      "iops-queue-depth",
      "bottleneck",
      "memory-locality",
    ],
    sources: [hardwareSources.benchmark, hardwareSources.localityOfReference],
  },
  {
    id: "binary-search-diagnosis",
    term: "이분 탐색 진단",
    aliases: ["이분 탐색", "절반 나누기 진단", "binary search"],
    category: "진단과 운영",
    definition:
      "원인 후보 집합을 절반으로 나누어 한쪽을 배제하는 시험을 반복하며 범위를 좁히는 진단 방법입니다. 시험 한 번마다 후보가 절반으로 줄기 때문에 후보가 열여섯이면 네 번, 서른둘이면 다섯 번 안에 하나로 좁혀집니다. 부품 교체뿐 아니라 설정과 드라이버, 케이블에도 같은 방식을 적용합니다.",
    whyItMatters:
      "부품을 순서대로 하나씩 교체하는 방식은 후보 수에 비례해 시간이 늘어납니다. 또 한 번에 여러 변수를 바꾸면 무엇이 문제를 고쳤는지 알 수 없으므로, 한 번에 하나만 바꾸고 결과를 기록하는 규칙을 지켜야 이 방법이 성립합니다.",
    lookFor:
      "최소 구성 부팅으로 후보를 절반으로 자르고, 메모리는 슬롯과 모듈을 반씩 나누어 시험합니다. 각 단계에서 POST 코드와 진단 LED, 이벤트 로그의 변화를 기록해 어느 절반이 증상을 재현하는지 남깁니다.",
    example: "모듈 4개 → 2개 → 1개, 세 번에 특정",
    related: ["minimum-boot", "post-code", "memtest", "monitoring-tool", "esd"],
    sources: [hardwareSources.powerOnSelfTest],
  },
];

export const hardwareGlossaryById = new Map<string, HardwareGlossaryEntry>(
  hardwareGlossaryEntries.map((entry) => [entry.id, entry]),
);

export function getHardwareGlossaryEntry(id: string) {
  return hardwareGlossaryById.get(id);
}
