export class MinHeap {
  private values: number[] = [];
  get size() {
    return this.values.length;
  }
  push(value: number) {
    this.values.push(value);
    for (let i = this.values.length - 1; i > 0;) {
      const p = Math.floor((i - 1) / 2);
      if (this.values[p]! <= this.values[i]!) break;
      [this.values[p], this.values[i]] = [this.values[i]!, this.values[p]!];
      i = p;
    }
  }
  pop() {
    if (!this.values.length) return undefined;
    const min = this.values[0]!,
      last = this.values.pop()!;
    if (this.values.length) {
      this.values[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1,
          r = l + 1;
        let smallest = i;
        if (l < this.values.length && this.values[l]! < this.values[smallest]!)
          smallest = l;
        if (r < this.values.length && this.values[r]! < this.values[smallest]!)
          smallest = r;
        if (smallest === i) break;
        [this.values[i], this.values[smallest]] = [
          this.values[smallest]!,
          this.values[i]!,
        ];
        i = smallest;
      }
    }
    return min;
  }
}
export function maxSessions(items: { start: number; end: number }[]) {
  let lastEnd = -Infinity,
    count = 0;
  for (const item of [...items].sort((a, b) => a.end - b.end)) {
    if (item.start >= lastEnd) {
      count += 1;
      lastEnd = item.end;
    }
  }
  return count;
}
export function minimumMergeCost(sizes: number[]) {
  const heap = new MinHeap();
  sizes.forEach((size) => heap.push(size));
  let cost = 0;
  while (heap.size > 1) {
    const merged = heap.pop()! + heap.pop()!;
    cost += merged;
    heap.push(merged);
  }
  return cost;
}
