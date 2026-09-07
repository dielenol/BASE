export class LatestSaveQueue<T> {
  private pending: T | undefined;
  private running = false;
  private pausedAfterError = false;
  private generation = 0;
  private idleResolvers: Array<() => void> = [];

  constructor(
    private readonly save: (value: T) => Promise<void>,
    private readonly onError?: (error: unknown) => void,
  ) {}

  enqueue(value: T) {
    this.pending = value;
    if (!this.pausedAfterError) void this.drain();
  }

  retry() {
    if (this.pending === undefined) return;
    this.pausedAfterError = false;
    void this.drain();
  }

  clear() {
    this.generation += 1;
    this.pending = undefined;
    this.pausedAfterError = false;
  }

  waitForIdle() {
    if (!this.running) return Promise.resolve();
    return new Promise<void>((resolve) => this.idleResolvers.push(resolve));
  }

  flush(value?: T) {
    if (value !== undefined) this.enqueue(value);
    return this.waitForIdle();
  }

  private async drain() {
    if (this.running || this.pausedAfterError || this.pending === undefined) return;
    this.running = true;
    try {
      while (this.pending !== undefined) {
        const value = this.pending;
        const generation = this.generation;
        this.pending = undefined;
        try {
          await this.save(value);
        } catch (error) {
          // A discarded in-flight save must not restore old data or pause newer work.
          if (generation !== this.generation) continue;
          // Preserve the failed snapshot unless a newer one arrived while it was saving.
          if (this.pending === undefined) this.pending = value;
          this.pausedAfterError = true;
          this.onError?.(error);
          break;
        }
      }
    } finally {
      this.running = false;
      const resolvers = this.idleResolvers.splice(0);
      for (const resolve of resolvers) resolve();
    }
  }
}
