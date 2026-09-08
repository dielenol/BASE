export class RetryableError extends Error {}
export type Task<T> = () => Promise<T>;
export type Sleep = (milliseconds: number) => Promise<void>;

export async function runWithRetry<T>(
  task: Task<T>,
  {
    attempts,
    sleep,
    delayMs = 100,
  }: { attempts: number; sleep: Sleep; delayMs?: number },
): Promise<T> {
  if (!Number.isInteger(attempts) || attempts < 1)
    throw new RangeError("attempts는 1 이상의 정수입니다.");
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (!(error instanceof RetryableError) || attempt === attempts)
        throw error;
      await sleep(delayMs);
    }
  }
  throw lastError;
}
