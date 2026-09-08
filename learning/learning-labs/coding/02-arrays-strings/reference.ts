export function compressRuns(text: string) {
  if (!text) return "";
  let out = "",
    count = 1;
  for (let i = 1; i <= text.length; i += 1) {
    if (text[i] === text[i - 1]) count += 1;
    else {
      out += text[i - 1] + (count === 1 ? "" : count);
      count = 1;
    }
  }
  return out;
}
export function cleanCells(rows: number, cols: number, commands: string) {
  const steps = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
  ];
  let r = 0,
    c = 0,
    d = 1;
  const seen = new Set(["0,0"]);
  for (const command of commands) {
    if (command === "L") d = (d + 3) % 4;
    else if (command === "R") d = (d + 1) % 4;
    else {
      const [dr, dc] = steps[d]!;
      const nr = r + dr,
        nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        r = nr;
        c = nc;
        seen.add(`${r},${c}`);
      }
    }
  }
  return seen.size;
}
