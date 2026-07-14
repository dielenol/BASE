import "server-only";

import { auth } from "@/auth";
import { getServerEnv, isDevelopmentBypassEnabled } from "@/lib/env";
import { ensureUser } from "@/modules/auth/repository";

export class AuthenticationError extends Error {
  constructor() {
    super("Authentication required.");
    this.name = "AuthenticationError";
  }
}

export async function requireUser() {
  if (isDevelopmentBypassEnabled()) {
    return ensureUser({
      email: getServerEnv().AUTH_DEV_EMAIL,
      displayName: "Life OS Owner",
    });
  }

  const session = await auth();

  if (!session?.user?.email) {
    throw new AuthenticationError();
  }

  return ensureUser({
    email: session.user.email,
    displayName: session.user.name,
    avatarUrl: session.user.image,
  });
}
