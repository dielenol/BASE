export type CatalogItem = {
  id: string;
  title: string;
  minutes: number;
};

export type SearchService = (query: string) => Promise<CatalogItem[]>;

export type SearchState = {
  query: string;
  status: "idle" | "loading" | "ready" | "error";
  items: CatalogItem[];
  error: string | null;
};
