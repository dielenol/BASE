import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Each server gets independent state; restart restores this fictional dataset.
export function createLabServer({
  pageSize = Number(process.env.LAB_PAGE_SIZE ?? 2),
} = {}) {
  if (![2, 3].includes(pageSize))
    throw new Error("LAB_PAGE_SIZE는 2 또는 3이어야 합니다.");
  let items = [
    { id: 1, title: "HTTP 요청", done: false, version: 1 },
    { id: 2, title: "HTML 구조", done: false, version: 1 },
    { id: 3, title: "CSS 배치", done: false, version: 1 },
    { id: 4, title: "JavaScript 상태", done: false, version: 1 },
  ];
  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    function json(status, body) {
      res.writeHead(status, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(body));
    }
    if (url.pathname === "/api/items" && req.method === "GET") {
      const q = url.searchParams.get("q") ?? "";
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
      // Fixed delays make the older H response finish after the newer HTML response.
      await new Promise((resolve) => setTimeout(resolve, q === "H" ? 350 : 40));
      if (res.destroyed) return;
      if (q === "error") return json(503, { code: "UNAVAILABLE" });
      const matches = items.filter((item) =>
        item.title.toLowerCase().includes(q.toLowerCase()),
      );
      return json(200, {
        items: matches.slice((page - 1) * pageSize, page * pageSize),
        pageSize,
        total: matches.length,
        page,
      });
    }
    if (url.pathname === "/api/items/1" && req.method === "PATCH") {
      if (req.headers.origin !== `http://${req.headers.host}`)
        return json(403, { code: "ORIGIN" });
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 1000) return json(413, { code: "TOO_LARGE" });
      }
      let input;
      try {
        input = JSON.parse(raw);
      } catch {
        return json(400, { code: "BAD_JSON" });
      }
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        typeof input.done !== "boolean" ||
        !Number.isInteger(input.version) ||
        Object.keys(input).some((key) => !["done", "version"].includes(key))
      )
        return json(400, { code: "INVALID_INPUT" });
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (url.searchParams.get("fail") === "1")
        return json(503, { code: "UNAVAILABLE" });
      const item = items[0];
      if (input.version !== item.version)
        return json(409, { code: "VERSION_CONFLICT" });
      items = [
        { ...item, done: input.done, version: item.version + 1 },
        ...items.slice(1),
      ];
      return json(200, items[0]);
    }
    if (url.pathname === "/" && req.method === "GET") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      });
      return res.end(await readFile(new URL("./ui.html", import.meta.url)));
    }
    json(404, { code: "NOT_FOUND" });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createLabServer();
  server.listen(3340, "127.0.0.1", () =>
    console.log("Frontend lab: http://127.0.0.1:3340 (Ctrl+C to stop)"),
  );
}
