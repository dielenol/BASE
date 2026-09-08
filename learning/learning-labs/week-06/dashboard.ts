export type StudyRecord = {
  id: string;
  title: string;
  minutes: number;
  done: boolean;
};

export const startingRecords: StudyRecord[] = [
  { id: "http", title: "HTTP 요청", minutes: 25, done: true },
  { id: "html", title: "의미 있는 HTML", minutes: 10, done: false },
];

export function parseMinutes(value: string) {
  if (!/^\d+$/.test(value.trim()))
    throw new Error("학습 시간은 정수로 입력하세요.");
  const minutes = Number(value);
  if (minutes < 1 || minutes > 600)
    throw new Error("학습 시간은 1~600분입니다.");
  return minutes;
}

export function summarize(records: readonly StudyRecord[]) {
  return {
    completed: records.filter((record) => record.done).length,
    totalMinutes: records.reduce((sum, record) => sum + record.minutes, 0),
    nextTitle:
      records.find((record) => !record.done)?.title ?? "모든 학습 완료",
  };
}
