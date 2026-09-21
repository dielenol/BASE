import type { SearchService, SearchState } from "./catalog-types";

// Candidate starting point. Diagnose the reported bug before changing code.
export class SearchController {
  private state: SearchState = { query: "", status: "idle", items: [], error: null };
  private listeners = new Set<() => void>();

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
    this.publish({ query, status: "loading", items: [], error: null });
    try {
      const items = await this.service(query);
      this.publish({ query, status: "ready", items, error: null });
    } catch (error) {
      this.publish({ query, status: "error", items: [], error: error instanceof Error ? error.message : "조회 실패" });
    }
  }

  retry() {
    return this.search(this.state.query);
  }

  cancel() {
    this.publish({ ...this.state, status: "idle", items: [], error: null });
  }
}
