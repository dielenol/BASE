export function countStudyWays(steps: number) {
  let prev2 = 1,
    prev1 = 1;
  for (let i = 2; i <= steps; i += 1) {
    const next = prev2 + prev1;
    prev2 = prev1;
    prev1 = next;
  }
  return steps === 0 ? 1 : prev1;
}
export function minimumCoins(coins: number[], target: number) {
  const dp = Array(target + 1).fill(Infinity);
  dp[0] = 0;
  for (let amount = 1; amount <= target; amount += 1)
    for (const coin of coins)
      if (coin <= amount)
        dp[amount] = Math.min(dp[amount], dp[amount - coin]! + 1);
  return dp[target] === Infinity ? -1 : dp[target]!;
}
