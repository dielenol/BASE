export class LatestSaveQueue<T> {
  private pending: T | undefined;
  private running = false;
  private idleResolvers: Array<() => void> = [];

  constructor(
    private readonly save: (value: T) => Promise<void>,
    private readonly onError?: (error: unknown) => void,
  ) {}

  enqueue(value: T) {
    this.pending = value;
    void this.drain();
  }

  waitForIdle() {
    if (!this.running && this.pending === undefined) return Promise.resolve();
    return new Promise<void>((resolve) => this.idleResolvers.push(resolve));
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.pending !== undefined) {
        const value = this.pending;
        this.pending = undefined;
        try {
          await this.save(value);
        } catch (error) {
          this.onError?.(error);
          this.pending = undefined;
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
