// Both paths perform exactly these integer operations and return the same uint32 checksum.
export function calculate(iterations = 60_000_000) {
  let checksum = 0;
  for (let i = 0; i < iterations; i++)
    checksum = (Math.imul(checksum, 31) + i) >>> 0;
  return checksum;
}
