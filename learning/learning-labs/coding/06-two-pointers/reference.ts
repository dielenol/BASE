/** 서로 다른 값 쌍: (2,2)는 같은 값이므로 세지 않는다. */ export function countDistinctPairs(
  values: number[],
  target: number,
) {
  const sorted = [...values].sort((a, b) => a - b);
  let left = 0,
    right = sorted.length - 1,
    count = 0;
  while (left < right) {
    const sum = sorted[left]! + sorted[right]!;
    if (sum < target) left += 1;
    else if (sum > target) right -= 1;
    else {
      if (sorted[left] !== sorted[right]) count += 1;
      const a = sorted[left],
        b = sorted[right];
      while (left < right && sorted[left] === a) left += 1;
      while (left < right && sorted[right] === b) right -= 1;
    }
  }
  return count;
}
export function shortestStreak(minutes: number[], target: number) {
  let left = 0,
    sum = 0,
    best = Infinity;
  for (let right = 0; right < minutes.length; right += 1) {
    sum += minutes[right]!;
    while (sum >= target) {
      best = Math.min(best, right - left + 1);
      sum -= minutes[left++]!;
    }
  }
  return best === Infinity ? 0 : best;
}
