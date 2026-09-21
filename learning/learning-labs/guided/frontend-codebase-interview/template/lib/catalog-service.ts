import type { CatalogItem } from "./catalog-types";

export function createCatalogService() {
  let failNext = false;
  return {
    failNextRequest() {
      failNext = true;
    },
    async search(query: string): Promise<CatalogItem[]> {
      const params = new URLSearchParams({ q: query });
      if (failNext) params.set("fail", "1");
      failNext = false;
      const response = await fetch(`/api/catalog?${params}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`조회 실패 (HTTP ${response.status})`);
      const body: { items: CatalogItem[] } = await response.json();
      return body.items;
    },
  };
}
