export function generatePins(digits: number[], length: number) {
  if (length > digits.length) return [];
  const sorted = [...digits].sort((a, b) => a - b);
  const used = Array(sorted.length).fill(false),
    path: number[] = [],
    result: string[] = [];
  function search() {
    if (path.length === length) {
      result.push(path.join(""));
      return;
    }
    for (let i = 0; i < sorted.length; i += 1) {
      if (used[i]) continue;
      used[i] = true;
      path.push(sorted[i]!);
      search();
      path.pop();
      used[i] = false;
    }
  }
  search();
  return result;
}
type Item = { start: number; end: number; score: number };
export function maxStudyScore(items: Item[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start);
  let best = 0;
  function search(index: number, lastEnd: number, score: number) {
    if (index === sorted.length) {
      best = Math.max(best, score);
      return;
    }
    search(index + 1, lastEnd, score);
    const item = sorted[index]!;
    if (item.start >= lastEnd) search(index + 1, item.end, score + item.score);
  }
  search(0, 0, 0);
  return best;
}
