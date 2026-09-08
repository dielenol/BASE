export function closestTemperature(values: number[]) {
  let best: number | null = null;
  for (const value of values)
    if (
      best === null ||
      Math.abs(value) < Math.abs(best) ||
      (Math.abs(value) === Math.abs(best) && value > best)
    )
      best = value;
  return best;
}
/** 정렬 뒤 양끝 범위를 줄인다. Unit 6에서 같은 원리를 다시 배운다. */
export function countPairsAtMost(values: number[], limit: number) {
  const sorted = [...values].sort((a, b) => a - b);
  let left = 0,
    right = sorted.length - 1,
    count = 0;
  while (left < right) {
    if (sorted[left]! + sorted[right]! <= limit) {
      count += right - left;
      left += 1;
    } else right -= 1;
  }
  return count;
}
