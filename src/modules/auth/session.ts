import "server-only";

import { cache } from "react";

import { auth } from "@/auth";
import { getServerEnv, isDevelopmentBypassEnabled } from "@/lib/env";
import { measureServerOperation } from "@/lib/server-performance";
import { ensureUser, getUserBySessionIdentity } from "@/modules/auth/repository";

export class AuthenticationError extends Error {
  constructor() {
    super("Authentication required.");
    this.name = "AuthenticationError";
  }
}

export const requireUser = cache(async () => {
  if (isDevelopmentBypassEnabled()) {
    const email = getServerEnv().AUTH_DEV_EMAIL;
    const existingUser = await measureServerOperation("auth.user_lookup", () =>
      getUserBySessionIdentity({ email }),
    );

    return existingUser ?? ensureUser({
      email,
      displayName: "Life OS Owner",
    });
  }

  const session = await measureServerOperation("auth.session", () => auth());

  if (!session?.user?.email) {
    throw new AuthenticationError();
  }

  const email = session.user.email;
  const user = await measureServerOperation("auth.user_lookup", () => getUserBySessionIdentity({
    id: session.user.id,
    email,
  }));

  if (!user) {
    throw new AuthenticationError();
  }

  return user;
});
