import { randomUUID } from "node:crypto";

export function createSecurityBoundary(origin = "http://127.0.0.1:3312") {
  const sessions = new Map();
  const rows = new Map([["task-1", { owner: "alice", value: "draft" }]]);
  const audit = [];
  return {
    rows,
    audit,
    // Test fixture factory, NOT a public login endpoint. Production uses a
    // verified Life OS Auth.js/Google session.
    sessionFor(user) {
      const id = randomUUID();
      const csrf = randomUUID();
      sessions.set(id, { user, csrf });
      return { id, csrf };
    },
    handle(request) {
      const requestId = randomUUID();
      const cookie = request.headers.get("cookie") ?? "";
      const sid = cookie
        .split(";")
        .map((v) => v.trim())
        .find((v) => v.startsWith("sid="))
        ?.slice(4);
      const session = sessions.get(sid);
      let status = 200;
      if (!session) status = 401;
      else if (request.method !== "POST") status = 405;
      else if (
        request.headers.get("origin") !== origin ||
        request.headers.get("x-csrf-token") !== session.csrf
      )
        status = 403;
      else {
        const row = rows.get(new URL(request.url).searchParams.get("id"));
        if (!row || row.owner !== session.user) status = 404;
        else row.value = "review";
      }
      audit.push({ requestId, status, action: "request_review" });
      return new Response(JSON.stringify({ status, requestId }), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    },
  };
}
// Never fetch a user-supplied URL merely because its text contains an approved domain.
export function allowedSource(raw) {
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "developer.mozilla.org" ||
    url.port ||
    url.username ||
    url.password
  )
    throw new Error("SOURCE_NOT_ALLOWED");
  return url;
}
export async function fetchSource(raw, fetcher = fetch) {
  const response = await fetcher(allowedSource(raw), { redirect: "manual" });
  if (response.status >= 300 && response.status < 400)
    throw new Error("REDIRECT_NOT_ALLOWED");
  return response;
}
export function safeLog(input) {
  return { requestId: input.requestId, status: input.status, code: input.code };
}
