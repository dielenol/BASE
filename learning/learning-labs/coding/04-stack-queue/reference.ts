export function isValidBrackets(text: string) {
  const open = new Set(["(", "{", "["]);
  const match = new Map([
    [")", "("],
    ["}", "{"],
    ["]", "["],
  ]);
  const stack: string[] = [];
  for (const char of text) {
    if (open.has(char)) stack.push(char);
    else if (stack.pop() !== match.get(char)) return false;
  }
  return stack.length === 0;
}
export function printOrder(priorities: number[], targetIndex: number) {
  const queue = priorities.map((priority, index) => ({ priority, index }));
  const counts = Array(10).fill(0);
  for (const priority of priorities) counts[priority] += 1;
  let max = 9,
    head = 0,
    printed = 0;
  while (head < queue.length) {
    while (max > 0 && counts[max] === 0) max -= 1;
    const current = queue[head++]!;
    if (current.priority === max) {
      counts[max] -= 1;
      printed += 1;
      if (current.index === targetIndex) return printed;
    } else queue.push(current);
  }
  return -1;
}
