import type { SearchService, SearchState } from "./catalog-types";

export class SearchController {
  private state: SearchState = { query: "", status: "idle", items: [], error: null };
  private listeners = new Set<() => void>();
  private generation = 0;

  constructor(private readonly service: SearchService) {}

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(state: SearchState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  async search(query: string) {
    const generation = ++this.generation;
    this.publish({ query, status: "loading", items: [], error: null });
    try {
      const items = await this.service(query);
      if (generation !== this.generation) return;
      this.publish({ query, status: "ready", items, error: null });
    } catch (error) {
      if (generation !== this.generation) return;
      this.publish({ query, status: "error", items: [], error: error instanceof Error ? error.message : "조회 실패" });
    }
  }

  retry() {
    return this.search(this.state.query);
  }

  cancel() {
    this.generation += 1;
    this.publish({ ...this.state, status: "idle", items: [], error: null });
  }
}
