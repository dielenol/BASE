import { describe, expect, it } from "vitest";
import {
  readPracticeDraft,
  savePracticeDraft,
  readPracticeHistory,
  savePracticeSnapshot,
  type PracticeSnapshot,
} from "@learning/lib/coding-tests/practice-storage";
function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}
function snapshot(id: string): PracticeSnapshot {
  return {
    id,
    code: "return 1",
    language: "typescript",
    date: "2026-10-19T00:00:00.000Z",
    result: { status: "completed", durationMs: 2, logs: [], cases: [] },
  };
}
describe("practice storage", () => {
  it("separates accounts, problems, languages and missing versus deliberately empty drafts", () => {
    const storage = memory();
    savePracticeDraft(storage, "a:b", "p", "typescript", "");
    savePracticeDraft(storage, "a", "b:p", "javascript", "other");
    expect(readPracticeDraft(storage, "a:b", "p", "typescript")).toBe("");
    expect(readPracticeDraft(storage, "a:b", "p", "javascript")).toBeNull();
    expect(readPracticeDraft(storage, "a", "p", "typescript")).toBeNull();
    expect(readPracticeDraft(storage, "a", "b:p", "javascript")).toBe("other");
  });
  it("retains the newest ten complete submissions and isolates their owner", () => {
    const storage = memory();
    for (let i = 0; i < 12; i++)
      savePracticeSnapshot(storage, "a", "p", snapshot(String(i)));
    expect(
      readPracticeHistory(storage, "a", "p").map((entry) => entry.id),
    ).toEqual(["11", "10", "9", "8", "7", "6", "5", "4", "3", "2"]);
    expect(readPracticeHistory(storage, "b", "p")).toEqual([]);
  });
  it("round-trips valid runner output at its 30,000-character boundary", () => {
    const storage = memory();
    const entry = snapshot("long-output");
    entry.result.cases = [
      {
        id: "case",
        label: "긴 출력",
        status: "failed",
        input: "[]",
        expected: "0",
        actual: "x".repeat(30_000),
        durationMs: 1,
      },
    ];
    savePracticeSnapshot(storage, "a", "p", entry);
    expect(
      readPracticeHistory(storage, "a", "p")[0].result.cases[0].actual,
    ).toHaveLength(30_000);
  });

  it("rejects malformed, oversized and invalid-shape values without erasing them", () => {
    for (const raw of [
      "{",
      "null",
      JSON.stringify({ version: 1, code: "x".repeat(30_001) }),
      "x".repeat(1_500_001),
    ]) {
      const storage = memory();
      savePracticeDraft(storage, "a", "p", "typescript", "safe");
      const key = [...storage.values.keys()][0];
      storage.values.set(key, raw);
      expect(() =>
        readPracticeDraft(storage, "a", "p", "typescript"),
      ).toThrow();
      expect(storage.values.get(key)).toBe(raw);
    }
    const storage = memory();
    savePracticeSnapshot(storage, "a", "p", snapshot("safe"));
    const key = [...storage.values.keys()][0];
    const invalid = JSON.stringify({
      version: 1,
      snapshots: [{ ...snapshot("bad"), result: { logs: ["unsafe"] } }],
    });
    storage.values.set(key, invalid);
    expect(() =>
      savePracticeSnapshot(storage, "a", "p", snapshot("new")),
    ).toThrow();
    expect(storage.values.get(key)).toBe(invalid);
  });
  it("surfaces quota and access failures and does not truncate a source", () => {
    const storage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      },
    };
    expect(() =>
      savePracticeDraft(storage, "a", "p", "javascript", "my draft"),
    ).toThrow("Quota exceeded");
    expect(() =>
      savePracticeDraft(memory(), "a", "p", "javascript", "x".repeat(30_001)),
    ).toThrow("30,000");
    expect(() =>
      readPracticeDraft(
        {
          ...storage,
          getItem: () => {
            throw new Error("denied");
          },
        },
        "a",
        "p",
        "javascript",
      ),
    ).toThrow("denied");
  });
});
