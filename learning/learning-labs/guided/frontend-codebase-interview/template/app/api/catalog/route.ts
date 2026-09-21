import { searchCatalog } from "../../../data/catalog";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? "";
  // Deliberate latency fixture: the older R request finishes after React.
  await new Promise((resolve) => setTimeout(resolve, query === "R" ? 650 : 60));
  if (query === "error" || url.searchParams.get("fail") === "1") {
    return Response.json({ message: "연습 조회 오류" }, { status: 503 });
  }
  return Response.json(
    {
      items: searchCatalog(query, {
        shortOnly: url.searchParams.get("short") === "1",
        titleOrder: url.searchParams.get("order") === "title",
      }),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
