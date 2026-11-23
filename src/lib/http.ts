import { ZodError } from "zod";

import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError } from "@/modules/auth/session";

export { PublicHttpError } from "@/lib/errors";

export function jsonError(error: unknown) {
  if (error instanceof AuthenticationError) {
    return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  if (error instanceof ZodError) {
    return Response.json(
      { error: "INVALID_INPUT", issues: error.issues },
      { status: 400 },
    );
  }

  if (error instanceof PublicHttpError) {
    return Response.json(
      { error: error.code, message: error.message, details: error.details },
      { status: error.status, headers: error.retryAfterSeconds ? { "retry-after": String(error.retryAfterSeconds), "cache-control": "no-store" } : undefined },
    );
  }

  if (error instanceof SyntaxError) {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  console.error("Life OS request failed", {
    name: error instanceof Error ? error.constructor.name : "UnknownError",
    // Database messages contain SQL and bound values, including private originals.
    // Keep only the machine code; neither message/detail nor cause is log-safe.
    code: databaseErrorCode(error),
  });

  return Response.json({ error: "INTERNAL_ERROR" }, { status: 500 });
}

function databaseErrorCode(error: unknown): string | undefined {
  let cause = error;
  for (let depth = 0; depth < 5 && cause && typeof cause === "object"; depth++) {
    if ("code" in cause && typeof cause.code === "string" && /^[0-9A-Z]{5}$/.test(cause.code)) return cause.code;
    cause = "cause" in cause ? cause.cause : undefined;
  }
  return undefined;
}

export function assertCronAuthorization(request: Request) {
  const expected = process.env.CRON_SECRET;
  const actual = request.headers.get("authorization");

  if (!expected || actual !== `Bearer ${expected}`) {
    throw new AuthenticationError();
  }
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin) return;

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host");
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol || new URL(request.url).protocol.replace(":", "");
  const allowedOrigins = new Set<string>([new URL(request.url).origin]);
  if (host) allowedOrigins.add(`${protocol}://${host}`);

  const configuredUrl = process.env.APP_URL;
  if (configuredUrl) {
    try {
      allowedOrigins.add(new URL(configuredUrl).origin);
    } catch {
      // Environment validation reports malformed APP_URL separately.
    }
  }
  if (process.env.VERCEL_URL) allowedOrigins.add(`https://${process.env.VERCEL_URL}`);

  if (!allowedOrigins.has(origin)) {
    throw new AuthenticationError();
  }
}
