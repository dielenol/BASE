import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import {
  defaultAssignment,
  generateAssignment,
  scriptedModel,
} from "./assignment.mjs";
const inputSchema = z.strictObject({
  recentMistakes: z.string().max(1200).default(""),
  mode: z.enum(["normal", "invalid", "no-key", "limit"]).default("normal"),
});
export async function startAssignmentServer(port = 0) {
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.url !== "/assignments" || req.method !== "POST") {
      res.statusCode = 404;
      return res.end("{}");
    }
    try {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 5000) {
          res.statusCode = 413;
          return res.end("{}");
        }
      }
      const input = inputSchema.parse(JSON.parse(raw));
      const model = scriptedModel(
        input.mode === "invalid"
          ? [{ title: 3 }, { title: 3 }]
          : [await defaultAssignment()],
      );
      const result = await generateAssignment({
        model,
        recentMistakes: input.recentMistakes,
        configured: input.mode !== "no-key",
        remaining: input.mode === "limit" ? 0 : 1,
      });
      res.end(JSON.stringify(result));
    } catch {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "INVALID_INPUT" }));
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const app = await startAssignmentServer(Number(process.env.LAB_PORT ?? 3313));
  console.log(`Week13 POST ${app.url}/assignments — local mock only`);
}
