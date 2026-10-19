/** Browser-safe practice inputs and TODO starters. Reference solutions stay in the labs. */
export type JSONValue =
  | null
  | boolean
  | number
  | string
  | JSONValue[]
  | { [key: string]: JSONValue };

export type PracticeCase = {
  id: string;
  label: string;
  args: JSONValue[];
  expected: JSONValue;
  example?: boolean;
  unchangedArgs?: boolean;
};

export type PracticeProblem = {
  id: string;
  functionName: string;
  starterCode: { javascript: string; typescript: string };
  cases: PracticeCase[];
};

function starter(
  functionName: string,
  jsParameters: string,
  tsParameters: string,
  returnType: string,
  types = "",
): PracticeProblem["starterCode"] {
  const body = '\n  // TODO: 아래에 풀이를 작성하세요.\n  throw new Error("풀이를 작성해 주세요.");\n}';
  return {
    javascript: `function ${functionName}(${jsParameters}) {${body}`,
    typescript: `${types ? `${types}\n\n` : ""}function ${functionName}(${tsParameters}): ${returnType} {${body}`,
  };
}

function problem(
  slug: string,
  functionName: string,
  code: PracticeProblem["starterCode"],
  cases: PracticeCase[],
): PracticeProblem {
  return { id: `coding-problem-${slug}`, functionName, starterCode: code, cases };
}

function example(args: JSONValue[], expected: JSONValue): PracticeCase {
  return { id: "example", label: "문제의 입출력 예제", args, expected, example: true };
}

function check(id: string, label: string, args: JSONValue[], expected: JSONValue): PracticeCase {
  return { id, label, args, expected };
}

/** Only contracts that explicitly prohibit changing inputs opt in to mutation checks. */
function preserve(cases: PracticeCase[]): PracticeCase[] {
  return cases.map((item) => ({ ...item, unchangedArgs: true }));
}

export const practiceProblems: PracticeProblem[] = [
  problem("closest-temperature", "closestTemperature", starter("closestTemperature", "values", "values: number[]", "number | null"), [
    example([[-8, 4, 2, -2]], 2),
    check("empty", "빈 온도 목록", [[]], null),
    check("zero", "0이 포함된 목록", [[5, 0, -1]], 0),
    check("negative", "음수만 있는 목록", [[-9, -3, -7]], -3),
    check("tie", "양수가 먼저 나오는 동률", [[2, -2]], 2),
    check("single", "원소 하나", [[-1_000_000]], -1_000_000),
  ]),
  problem("bounded-pair-count", "countPairsAtMost", starter("countPairsAtMost", "values, limit", "values: number[], limit: number", "number"), preserve([
    example([[1, 2, 3, 4], 5], 4),
    check("empty", "빈 배열", [[], 0], 0),
    check("single", "원소 하나로 쌍을 만들 수 없음", [[1], 2], 0),
    check("negative", "음수와 경계 합", [[-2, 0, 2], 0], 2),
    check("duplicates", "값이 같아도 인덱스가 다른 쌍", [[2, 2, 2, 2], 4], 6),
    check("unsorted", "정렬되지 않은 입력 보존", [[4, 1, 3, 2], 4], 2),
    check("none", "조건에 맞는 쌍 없음", [[9, 7, 8], 10], 0),
  ])),
  problem("run-length-encoding", "compressRuns", starter("compressRuns", "text", "text: string", "string"), [
    example(["aaabbccccd"], "a3b2c4d"),
    check("empty", "빈 문자열", [""], ""),
    check("distinct", "서로 다른 문자", ["abc"], "abc"),
    check("single", "문자 하나", ["z"], "z"),
    check("same", "같은 문자만 존재", ["aaaa"], "a4"),
    check("separate", "같은 문자가 떨어진 구간", ["aabbaa"], "a2b2a2"),
    check("two-digits", "두 자리 반복 횟수", ["aaaaaaaaaaaa"], "a12"),
  ]),
  problem("robot-cleaner", "cleanCells", starter("cleanCells", "rows, cols, commands", "rows: number, cols: number, commands: string", "number"), [
    example([2, 3, "FFRFF"], 4),
    check("one-cell", "한 칸에서 경계 이동 무시", [1, 1, "FFFF"], 1),
    check("rotation", "회전만 하면 시작 칸 하나", [3, 3, "LRRRLL"], 1),
    check("revisit", "네 방향 회전과 시작 칸 재방문", [2, 2, "FRFRFRF"], 4),
    check("north-boundary", "북쪽 경계를 넘지 않음", [2, 2, "LFFRFF"], 2),
    check("south", "남쪽으로 연속 이동", [3, 1, "RFFFF"], 3),
  ]),
  problem("first-unique-id", "firstUniqueId", starter("firstUniqueId", "ids", "ids: string[]", "string | null"), [
    example([["a", "b", "a", "c", "b"]], "c"),
    check("empty", "빈 목록", [[]], null),
    check("duplicates", "모든 ID 중복", [["a", "a", "b", "b"]], null),
    check("first", "첫 ID가 고유", [["z", "a", "a", "b"]], "z"),
    check("last", "마지막 ID만 고유", [["b", "b", "a"]], "a"),
    check("object-keys", "객체 속성 이름도 정상 ID", [["__proto__", "constructor", "__proto__"]], "constructor"),
  ]),
  problem("target-subarray-count", "countTargetSubarrays", starter("countTargetSubarrays", "values, target", "values: number[], target: number", "number"), [
    example([[1, -1, 1], 1], 3),
    check("empty", "빈 구간을 세지 않음", [[], 0], 0),
    check("zeros", "연속 0의 모든 구간", [[0, 0, 0], 0], 6),
    check("negative", "음수 목표 합", [[-1, -1, 1], -1], 3),
    check("prefix", "배열 처음에서 시작하는 구간", [[2, 3], 5], 1),
    check("none", "목표 합 없음", [[1, 2, 3], 9], 0),
    check("overlap", "겹치는 연속 구간", [[1, 1, 1], 2], 2),
  ]),
  problem("valid-brackets", "isValidBrackets", starter("isValidBrackets", "text", "text: string", "boolean"), [
    example(["([{}])"], true),
    check("empty", "빈 문자열", [""], true),
    check("crossed", "개수는 맞지만 순서가 틀림", ["([)]"], false),
    check("closing", "닫는 괄호로 시작", [")("], false),
    check("remaining", "열린 괄호가 남음", ["(()"], false),
    check("adjacent", "나란한 여러 괄호", ["(){}[]"], true),
    check("mismatch", "다른 종류로 닫음", ["{]"], false),
  ]),
  problem("printer-queue", "printOrder", starter("printOrder", "priorities, targetIndex", "priorities: number[], targetIndex: number", "number"), [
    example([[2, 1, 3, 2], 1], 4),
    check("single", "문서 하나", [[1], 0], 1),
    check("same", "동률이면 대기열 순서 유지", [[3, 3, 3], 1], 2),
    check("highest", "최대 우선순위 문서", [[1, 9, 2], 1], 1),
    check("rotation", "첫 문서를 뒤로 보낸 뒤 동률 처리", [[1, 1, 9, 1, 1, 1], 0], 5),
    check("descending", "이미 우선순위 내림차순", [[9, 8, 1], 2], 3),
  ]),
  problem("stable-ranking", "rankCandidates", starter("rankCandidates", "items", "items: Applicant[]", "string[]", "type Applicant = { name: string; score: number; age: number };"), preserve([
    example([[{ name: "A", score: 90, age: 30 }, { name: "B", score: 90, age: 25 }]], ["B", "A"]),
    check("empty", "지원자 없음", [[]], []),
    check("single", "지원자 한 명", [[{ name: "A", score: 0, age: 25 }]], ["A"]),
    check("stable", "모든 기준이 같으면 입력 순서 유지", [[{ name: "Z", score: 10, age: 20 }, { name: "A", score: 10, age: 20 }]], ["Z", "A"]),
    check("score-first", "나이보다 점수가 우선", [[{ name: "A", score: 80, age: 20 }, { name: "B", score: 90, age: 40 }]], ["B", "A"]),
    check("negative", "음수 점수와 원본 순서 보존", [[{ name: "A", score: -10, age: 20 }, { name: "B", score: -1, age: 30 }, { name: "C", score: -1, age: 20 }]], ["C", "B", "A"]),
  ])),
  problem("minimum-server-capacity", "minimumCapacity", starter("minimumCapacity", "jobs, servers", "jobs: number[], servers: number", "number"), [
    example([[7, 2, 5, 10, 8], 2], 18),
    check("single", "작업과 서버가 하나", [[5], 1], 5),
    check("one-server", "서버 하나는 전체 합", [[3, 1, 4], 1], 8),
    check("one-each", "각 작업에 서버 하나", [[5, 2, 7], 3], 7),
    check("order", "작업 순서를 바꿀 수 없음", [[1, 9, 1, 9], 2], 10),
    check("uneven", "균등 분할이 불가능한 경계", [[2, 2, 2], 2], 4),
    check("large-values", "큰 작업량의 합", [[1_000_000, 1_000_000, 1_000_000], 1], 3_000_000),
  ]),
  problem("distinct-pair-sum", "countDistinctPairs", starter("countDistinctPairs", "values, target", "values: number[], target: number", "number"), [
    example([[1, 1, 2, 3, 3, 4], 5], 2),
    check("empty", "빈 배열", [[], 0], 0),
    check("equal", "같은 값끼리의 쌍 제외", [[2, 2], 4], 0),
    check("negative", "음수와 0 목표", [[-3, -1, 0, 1, 3], 0], 2),
    check("duplicates", "여러 인덱스로 만든 쌍은 한 번만", [[4, 1, 4, 1], 5], 1),
    check("none", "목표 합 없음", [[1, 2, 3], 10], 0),
    check("single", "원소 하나는 쌍이 아님", [[5], 10], 0),
  ]),
  problem("shortest-study-streak", "shortestStreak", starter("shortestStreak", "minutes, target", "minutes: number[], target: number", "number"), [
    example([[20, 10, 30, 40], 60], 2),
    check("empty", "학습 기록 없음", [[], 1], 0),
    check("single-day", "하루만으로 목표 달성", [[1, 80, 2], 60], 1),
    check("unreachable", "전체 합도 부족", [[10, 20], 40], 0),
    check("whole", "전체 구간이 필요", [[10, 20, 30], 60], 3),
    check("shrink", "왼쪽을 여러 번 줄여야 함", [[2, 3, 1, 2, 4, 3], 7], 2),
  ]),
  problem("pin-combinations", "generatePins", starter("generatePins", "digits, length", "digits: number[], length: number", "string[]"), [
    example([[2, 1, 3], 2], ["12", "13", "21", "23", "31", "32"]),
    check("zero-length", "길이 0인 PIN 하나", [[1], 0], [""]),
    check("empty-zero", "빈 숫자 목록의 빈 PIN", [[], 0], [""]),
    check("too-long", "숫자 개수보다 긴 PIN", [[1], 2], []),
    check("leading-zero", "앞자리 0을 문자열로 보존", [[2, 0], 2], ["02", "20"]),
    check("length-one", "한 자리 PIN 오름차순", [[9, 1, 5], 1], ["1", "5", "9"]),
    check("no-digits", "사용할 숫자가 없음", [[], 1], []),
  ]),
  problem("max-non-overlap-plan", "maxStudyScore", starter("maxStudyScore", "items", "items: StudyItem[]", "number", "type StudyItem = { start: number; end: number; score: number };"), [
    example([[{ start: 0, end: 2, score: 4 }, { start: 1, end: 3, score: 7 }, { start: 3, end: 4, score: 3 }]], 10),
    check("empty", "일정 없음", [[]], 0),
    check("single", "일정 하나", [[{ start: 0, end: 1, score: 5 }]], 5),
    check("overlap", "모두 겹치면 가장 높은 점수", [[{ start: 0, end: 4, score: 3 }, { start: 1, end: 3, score: 9 }]], 9),
    check("touching", "맞닿는 경계와 정렬되지 않은 입력", [[{ start: 2, end: 3, score: 4 }, { start: 0, end: 2, score: 5 }]], 9),
    check("score-not-count", "일정 수보다 점수 합을 최대화", [[{ start: 0, end: 4, score: 20 }, { start: 0, end: 2, score: 5 }, { start: 2, end: 4, score: 5 }]], 20),
  ]),
  problem("shortest-campus-route", "shortestRoute", starter("shortestRoute", "grid", "grid: string[]", "number"), [
    example([["S..", ".#.", "..E"]], 4),
    check("adjacent", "시작과 도착이 인접", [["SE"]], 1),
    check("unreachable", "벽으로 도착 불가", [["S#E"]], -1),
    check("column", "한 열의 격자", [["S", ".", ".", "E"]], 3),
    check("reverse", "시작이 오른쪽 아래에 있음", [["E..", ".#.", "..S"]], 4),
    check("detour", "가까워 보여도 벽을 우회", [["S#E", ".#.", "..."]], 6),
    check("no-diagonal", "대각선 이동 불가", [["S#", "#E"]], -1),
  ]),
  problem("study-groups", "countStudyGroups", starter("countStudyGroups", "memberCount, pairs", "memberCount: number, pairs: [number, number][]", "number"), [
    example([5, [[0, 1], [1, 2], [3, 4]]], 2),
    check("empty", "학습자 없음", [0, []], 0),
    check("isolated", "모든 학습자가 고립", [4, []], 4),
    check("connected", "간접 연결도 같은 그룹", [4, [[0, 1], [1, 2], [2, 3]]], 1),
    check("duplicate", "중복 간선과 역방향 간선", [3, [[0, 1], [0, 1], [1, 0]]], 2),
    check("cycle", "순환과 고립된 학습자", [4, [[0, 1], [1, 2], [2, 0]]], 2),
    check("single", "학습자 한 명", [1, []], 1),
  ]),
  problem("max-sessions", "maxSessions", starter("maxSessions", "items", "items: Session[]", "number", "type Session = { start: number; end: number };"), [
    example([[{ start: 0, end: 4 }, { start: 1, end: 2 }, { start: 2, end: 3 }]], 2),
    check("empty", "세션 없음", [[]], 0),
    check("single", "세션 하나", [[{ start: 4, end: 5 }]], 1),
    check("overlap", "모두 겹치는 세션", [[{ start: 0, end: 5 }, { start: 1, end: 4 }, { start: 2, end: 3 }]], 1),
    check("touching", "맞닿는 경계와 입력 순서", [[{ start: 2, end: 3 }, { start: 0, end: 1 }, { start: 1, end: 2 }]], 3),
    check("same-end", "같은 종료 시각", [[{ start: 0, end: 2 }, { start: 1, end: 2 }, { start: 2, end: 4 }]], 2),
  ]),
  problem("merge-study-notes", "minimumMergeCost", starter("minimumMergeCost", "sizes", "sizes: number[]", "number"), [
    example([[10, 20, 40]], 100),
    check("empty", "묶음 없음", [[]], 0),
    check("single", "묶음 하나는 병합 불필요", [[99]], 0),
    check("two", "묶음 두 개", [[3, 7]], 10),
    check("equal", "같은 크기 여러 묶음", [[5, 5, 5, 5]], 40),
    check("reinsert", "합친 묶음을 다시 후보에 포함", [[8, 1, 2, 3]], 23),
    check("large", "큰 크기의 병합", [[1_000_000, 1_000_000, 1_000_000]], 5_000_000),
  ]),
  problem("study-stairs", "countStudyWays", starter("countStudyWays", "steps", "steps: number", "number"), [
    example([4], 5),
    check("zero", "0칸에 도착하는 방법 하나", [0], 1),
    check("one", "한 칸", [1], 1),
    check("two", "두 칸", [2], 2),
    check("three", "세 칸", [3], 3),
    check("ten", "반복 계산이 필요한 열 칸", [10], 89),
    check("maximum", "허용된 최대 계단 수", [70], 308_061_521_170_129),
  ]),
  problem("minimum-coins", "minimumCoins", starter("minimumCoins", "coins, target", "coins: number[], target: number", "number"), [
    example([[1, 3, 4], 6], 2),
    check("zero", "목표가 0이면 코인 불필요", [[], 0], 0),
    check("empty", "코인 없이 양수 목표", [[], 3], -1),
    check("unreachable", "만들 수 없는 목표", [[2], 3], -1),
    check("too-large", "목표보다 큰 코인", [[9, 7], 5], -1),
    check("duplicate", "중복 코인과 반복 사용", [[2, 2, 3], 7], 3),
    check("unsorted", "정렬되지 않은 코인", [[5, 1, 2], 11], 3),
  ]),
];

export function getPracticeProblem(id: string): PracticeProblem | undefined {
  return practiceProblems.find((item) => item.id === id);
}
