import type {
  PracticeLanguage,
  PracticeRunResult,
} from "@learning/lib/coding-tests/practice-runner";

export const MAX_PRACTICE_CODE_LENGTH = 30_000;
const MAX_STORAGE_LENGTH = 1_500_000;
export type PracticeSnapshot = {
  id: string;
  code: string;
  language: PracticeLanguage;
  date: string;
  result: PracticeRunResult;
};
type StorageAccess = Pick<Storage, "getItem" | "setItem">;
function key(userId: string, problemId: string, suffix: string) {
  return `life-os:coding-practice:v1:${encodeURIComponent(userId)}:${encodeURIComponent(problemId)}:${suffix}`;
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function short(value: unknown, max = 60_000): value is string {
  return typeof value === "string" && value.length <= max;
}
function language(value: unknown): value is PracticeLanguage {
  return value === "javascript" || value === "typescript";
}
function validResult(value: unknown): value is PracticeRunResult {
  return (
    object(value) &&
    ["completed", "timeout", "error", "cancelled"].includes(
      String(value.status),
    ) &&
    typeof value.durationMs === "number" &&
    Number.isFinite(value.durationMs) &&
    value.durationMs >= 0 &&
    (value.error === undefined || short(value.error)) &&
    Array.isArray(value.logs) &&
    value.logs.length <= 100 &&
    value.logs.every((line) => short(line)) &&
    Array.isArray(value.cases) &&
    value.cases.length <= 100 &&
    value.cases.every(
      (entry) =>
        object(entry) &&
        short(entry.id, 200) &&
        short(entry.label, 500) &&
        ["passed", "failed", "error", "output"].includes(
          String(entry.status),
        ) &&
        short(entry.input) &&
        short(entry.actual) &&
        (entry.expected === undefined || short(entry.expected)) &&
        (entry.error === undefined || short(entry.error)) &&
        typeof entry.durationMs === "number" &&
        Number.isFinite(entry.durationMs) &&
        entry.durationMs >= 0,
    )
  );
}
function read(storage: StorageAccess, storageKey: string): unknown {
  const raw = storage.getItem(storageKey);
  if (raw === null) return undefined;
  if (raw.length > MAX_STORAGE_LENGTH)
    throw new Error(
      "브라우저 저장 데이터가 너무 큽니다. 기존 데이터는 보존했습니다.",
    );
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(
      "브라우저 저장 데이터를 읽을 수 없습니다. 기존 데이터는 보존했습니다.",
    );
  }
}
function write(storage: StorageAccess, storageKey: string, data: unknown) {
  const raw = JSON.stringify(data);
  if (raw.length > MAX_STORAGE_LENGTH)
    throw new Error(
      "저장 용량을 초과했습니다. 코드를 파일로 내려받아 보관하세요.",
    );
  storage.setItem(storageKey, raw);
}
export function readPracticeDraft(
  storage: StorageAccess,
  userId: string,
  problemId: string,
  lang: PracticeLanguage,
): string | null {
  const data = read(storage, key(userId, problemId, `draft:${lang}`));
  if (data === undefined) return null;
  if (
    !object(data) ||
    data.version !== 1 ||
    !short(data.code, MAX_PRACTICE_CODE_LENGTH)
  )
    throw new Error(
      "저장된 코드 형식이 올바르지 않습니다. 기존 데이터는 보존했습니다.",
    );
  return data.code;
}
export function savePracticeDraft(
  storage: StorageAccess,
  userId: string,
  problemId: string,
  lang: PracticeLanguage,
  code: string,
) {
  if (code.length > MAX_PRACTICE_CODE_LENGTH)
    throw new Error("코드는 30,000자까지 저장할 수 있습니다.");
  write(storage, key(userId, problemId, `draft:${lang}`), { version: 1, code });
}
export function readPracticeHistory(
  storage: StorageAccess,
  userId: string,
  problemId: string,
): PracticeSnapshot[] {
  const data = read(storage, key(userId, problemId, "history"));
  if (data === undefined) return [];
  if (
    !object(data) ||
    data.version !== 1 ||
    !Array.isArray(data.snapshots) ||
    data.snapshots.length > 10 ||
    !data.snapshots.every(
      (entry) =>
        object(entry) &&
        short(entry.id, 200) &&
        short(entry.code, MAX_PRACTICE_CODE_LENGTH) &&
        language(entry.language) &&
        short(entry.date, 100) &&
        Number.isFinite(Date.parse(entry.date)) &&
        validResult(entry.result),
    )
  ) {
    throw new Error(
      "저장된 제출 기록 형식이 올바르지 않습니다. 기존 데이터는 보존했습니다.",
    );
  }
  return data.snapshots as PracticeSnapshot[];
}
export function savePracticeSnapshot(
  storage: StorageAccess,
  userId: string,
  problemId: string,
  snapshot: PracticeSnapshot,
): PracticeSnapshot[] {
  const snapshots = [
    snapshot,
    ...readPracticeHistory(storage, userId, problemId),
  ].slice(0, 10);
  // Validate outgoing data using the same reader before touching the existing record.
  const data = { version: 1, snapshots };
  readPracticeHistory(
    { getItem: () => JSON.stringify(data), setItem: () => undefined },
    userId,
    problemId,
  );
  write(storage, key(userId, problemId, "history"), data);
  return snapshots;
}
