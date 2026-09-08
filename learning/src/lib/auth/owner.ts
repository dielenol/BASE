import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { isDevelopmentBypassEnabled } from "@/lib/env";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

import { ensureUser } from "@learning/lib/db/queries";

export type OwnerAccessCode = "AUTH_REQUIRED" | "OWNER_ONLY" | "AUTH_NOT_CONFIGURED";

export class OwnerAccessError extends Error {
  constructor(public readonly code: OwnerAccessCode) {
    super(code);
    this.name = "OwnerAccessError";
  }
}

/** The learning module follows the Life OS development-auth policy. */
export const isLocalAuthBypassEnabled = isDevelopmentBypassEnabled;

async function resolveOwnerId() {
  try {
    return (await requireUser()).id;
  } catch (error) {
    if (error instanceof AuthenticationError) throw new OwnerAccessError("AUTH_REQUIRED");
    throw error;
  }
}

export async function requireOwnerResource() {
  const userId = await resolveOwnerId();
  await ensureUser(userId);
  return userId;
}

// React cache is scoped to the current server render, never shared across requests.
export const requireOwnerPageUser = cache(async () => {
  try {
    const userId = await resolveOwnerId();
    return await ensureUser(userId);
  } catch (error) {
    if (error instanceof OwnerAccessError) {
      if (error.code === "OWNER_ONLY") redirect("/unauthorized");
      if (error.code === "AUTH_NOT_CONFIGURED") {
        redirect("/sign-in?configuration=missing" as Route);
      }
      redirect("/sign-in" as Route);
    }
    throw error;
  }
});

export async function requireOwnerPage() {
  return (await requireOwnerPageUser()).id;
}

export function ownerErrorResponse(error: unknown) {
  if (!(error instanceof OwnerAccessError)) return null;

  const status = error.code === "AUTH_REQUIRED" ? 401 : error.code === "OWNER_ONLY" ? 403 : 503;

  return Response.json(
    {
      error:
        error.code === "AUTH_NOT_CONFIGURED"
          ? "인증 환경이 설정되지 않았습니다."
          : "소유자 권한이 필요합니다.",
    },
    { status },
  );
}
