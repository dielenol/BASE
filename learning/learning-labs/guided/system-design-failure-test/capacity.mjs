// Assumptions, not measurements: requests/day / seconds/day; peak multiplier; bytes * copies.
export function capacity({
  users = 10_000,
  requestsPerUser = 20,
  peakFactor = 10,
  newRowsPerDay = 100_000,
  bytesPerRow = 1024,
  retentionDays = 30,
  copies = 3,
} = {}) {
  const values = [
    users,
    requestsPerUser,
    peakFactor,
    newRowsPerDay,
    bytesPerRow,
    retentionDays,
    copies,
  ];
  if (values.some((n) => !Number.isFinite(n) || n <= 0))
    throw new Error("가정은 양의 유한한 수여야 합니다.");
  const averageQps = (users * requestsPerUser) / 86400;
  return {
    averageQps,
    peakQps: averageQps * peakFactor,
    storageGiB:
      (newRowsPerDay * bytesPerRow * retentionDays * copies) / 1024 ** 3,
    assumptions: {
      users,
      requestsPerUser,
      peakFactor,
      newRowsPerDay,
      bytesPerRow,
      retentionDays,
      copies,
    },
  };
}
if (process.argv[1]?.endsWith("/capacity.mjs"))
  console.log(JSON.stringify(capacity(), null, 2));
