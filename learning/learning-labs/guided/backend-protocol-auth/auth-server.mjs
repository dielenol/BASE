import http from "node:http";
import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
import { pathToFileURL } from "node:url";
export function createServer({ now = () => Date.now(), ttlMs = 60_000 } = {}) {
  const users = new Map(
    ["alice", "bob"].map((name) => {
      const salt = randomBytes(16);
      return [
        name,
        {
          role: name === "alice" ? "admin" : "member",
          salt,
          password: scryptSync(name + "-lab-only", salt, 32),
        },
      ];
    }),
  );
  const unknownSalt = randomBytes(16);
  const sessions = new Map();
  const documents = new Map([
    ["doc-1", { owner: "alice", text: "owner-only evidence" }],
  ]);
  const server = http.createServer(async (req, res) => {
    const path = new URL(req.url, "http://local").pathname;
    function reply(status, body) {
      res
        .writeHead(status, { "content-type": "application/json" })
        .end(status === 204 ? "" : JSON.stringify(body));
    }
    if (req.method === "POST" && path === "/sessions") {
      const chunks = [];
      let bytes = 0;
      try {
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 1024) return reply(413, { error: "body_too_large" });
          chunks.push(chunk);
        }
      } catch {
        res.destroy();
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return reply(400, { error: "invalid_json" });
      }
      if (
        !body ||
        typeof body !== "object" ||
        typeof body.username !== "string" ||
        typeof body.password !== "string" ||
        body.password.length > 100 ||
        Object.keys(body).some((k) => !["username", "password"].includes(k))
      )
        return reply(422, { error: "invalid_input" });
      const user = users.get(body.username);
      const hash = await derive(body.password, user?.salt ?? unknownSalt, 32);
      if (!user || !timingSafeEqual(hash, user.password))
        return reply(401, { error: "invalid_credentials" });
      const id = randomBytes(32).toString("base64url"),
        csrf = randomBytes(24).toString("base64url");
      sessions.set(id, {
        subject: body.username,
        expires: now() + ttlMs,
        csrf,
      });
      res.setHeader(
        "set-cookie",
        `sid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.ceil(ttlMs / 1000)}`,
      );
      return reply(201, { csrf, expiresInMs: ttlMs });
    }
    const cookie = (req.headers.cookie ?? "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("sid="))
      ?.slice(4);
    const session = sessions.get(cookie);
    if (!session || now() >= session.expires) {
      if (cookie) sessions.delete(cookie);
      return reply(401, { error: "invalid_or_expired_session" });
    }
    const actor = {
      subject: session.subject,
      role: users.get(session.subject)?.role,
    };
    if (req.method === "POST" && path === "/logout") {
      if (req.headers["x-csrf-token"] !== session.csrf)
        return reply(403, { error: "csrf_failed" });
      sessions.delete(cookie);
      res.setHeader(
        "set-cookie",
        "sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
      );
      return reply(204, {});
    }
    if (req.method === "GET" && path === "/admin/reports") {
      if (actor.role !== "admin")
        return reply(403, { error: "insufficient_role" });
      return reply(200, { data: ["aggregate only"] });
    }
    const match = path.match(/^\/documents\/([^/]+)$/);
    if (req.method === "GET" && match) {
      const doc = documents.get(match[1]);
      if (!doc) return reply(404, { error: "not_found" });
      if (doc.owner !== actor.subject)
        return reply(403, { error: "owner_required" });
      return reply(200, { data: doc.text });
    }
    return reply(404, { error: "not_found" });
  });
  server.requestTimeout = 5000;
  server.lab = { sessions, users };
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  createServer().listen(4041, "127.0.0.1", () =>
    console.log("Local opaque-session lab on 4041; fixture accounts only"),
  );
