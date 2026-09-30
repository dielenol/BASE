type Candidate = { name: string; score: number; age: number };
export function rankCandidates(items: Candidate[]) {
  return [...items]
    .sort((a, b) => b.score - a.score || a.age - b.age)
    .map(({ name }) => name);
}
export function minimumCapacity(jobs: number[], servers: number) {
  let left = 0,
    right = 0;
  for (const job of jobs) {
    left = Math.max(left, job);
    right += job;
  }
  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);
    let used = 1,
      sum = 0;
    for (const job of jobs) {
      if (sum + job > mid) {
        used += 1;
        sum = 0;
      }
      sum += job;
    }
    if (used <= servers) right = mid;
    else left = mid + 1;
  }
  return left;
}
