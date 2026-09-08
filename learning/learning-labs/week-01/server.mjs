import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};
export function createServer() {
  return http.createServer(async (req, res) => {
    const name = req.url === "/" ? "landing-audit.html" : req.url?.slice(1);
    if (!name || name.includes("..")) return res.writeHead(404).end();
    try {
      const file = await readFile(path.join(import.meta.dirname, name));
      res
        .writeHead(200, {
          "content-type":
            types[path.extname(name)] ?? "application/octet-stream",
        })
        .end(file);
    } catch {
      res.writeHead(404).end();
    }
  });
}
if (process.argv[1] === new URL(import.meta.url).pathname)
  createServer().listen(4051, () => console.log("http://127.0.0.1:4051"));
