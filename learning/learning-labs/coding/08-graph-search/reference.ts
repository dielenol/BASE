export function shortestRoute(grid: string[]) {
  let start: [number, number] | null = null;
  for (let r = 0; r < grid.length; r += 1) {
    const c = grid[r]!.indexOf("S");
    if (c >= 0) start = [r, c];
  }
  if (!start) return -1;
  const queue: [[number, number, number]] = [[start[0], start[1], 0]],
    visited = new Set([`${start[0]},${start[1]}`]);
  for (let head = 0; head < queue.length; head += 1) {
    const [r, c, d] = queue[head]!;
    if (grid[r]![c] === "E") return d;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = r + dr,
        nc = c + dc;
      if (
        nr < 0 ||
        nr >= grid.length ||
        nc < 0 ||
        nc >= grid[nr]!.length ||
        grid[nr]![nc] === "#"
      )
        continue;
      const key = `${nr},${nc}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push([nr, nc, d + 1]);
      }
    }
  }
  return -1;
}
export function countStudyGroups(
  memberCount: number,
  pairs: [number, number][],
) {
  const graph = Array.from({ length: memberCount }, () => [] as number[]);
  for (const [a, b] of pairs) {
    graph[a]!.push(b);
    graph[b]!.push(a);
  }
  const seen = new Set<number>();
  let groups = 0;
  for (let start = 0; start < memberCount; start += 1) {
    if (seen.has(start)) continue;
    groups += 1;
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      for (const next of graph[stack.pop()!]!) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
  }
  return groups;
}
