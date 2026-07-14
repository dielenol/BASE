import { ZodError } from "zod";

import { AuthenticationError } from "@/modules/auth/session";

export class PublicHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "PublicHttpError";
  }
}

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
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return Response.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  console.error("Life OS request failed", {
    name: error instanceof Error ? error.name : "UnknownError",
    message: error instanceof Error ? error.message : "Unknown request failure",
  });

  return Response.json({ error: "INTERNAL_ERROR" }, { status: 500 });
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
