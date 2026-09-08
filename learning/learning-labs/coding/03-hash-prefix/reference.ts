export function firstUniqueId(ids: string[]) {
  const count = new Map<string, number>();
  for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);
  return ids.find((id) => count.get(id) === 1) ?? null;
}
export function countTargetSubarrays(values: number[], target: number) {
  const count = new Map<number, number>([[0, 1]]);
  let sum = 0,
    result = 0;
  for (const value of values) {
    sum += value;
    result += count.get(sum - target) ?? 0;
    count.set(sum, (count.get(sum) ?? 0) + 1);
  }
  return result;
}
