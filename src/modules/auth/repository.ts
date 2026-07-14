import "server-only";

import { eq, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { googleConnections, users } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getServerEnv, requireEnv } from "@/lib/env";

type UserProfile = {
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
};

type GoogleTokenInput = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: Date;
  scope: string;
  tokenType?: string;
};

export async function ensureUser(profile: UserProfile) {
  const db = getDb();
  const email = profile.email.trim().toLowerCase();

  await db
    .insert(users)
    .values({
      email,
      displayName: profile.displayName ?? null,
      avatarUrl: profile.avatarUrl ?? null,
      timeZone: getServerEnv().APP_TIME_ZONE,
      lastSeenAt: new Date(),
    })
    .onConflictDoNothing();

  const [user] = await db.select().from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);

  if (!user) {
    throw new Error("Unable to create or load the Life OS user.");
  }

  await db
    .update(users)
    .set({
      displayName: profile.displayName ?? user.displayName,
      avatarUrl: profile.avatarUrl ?? user.avatarUrl,
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  return user;
}

export async function saveGoogleConnection(userId: string, input: GoogleTokenInput) {
  const db = getDb();
  const [existing] = await db
    .select({ refreshTokenEncrypted: googleConnections.refreshTokenEncrypted })
    .from(googleConnections)
    .where(eq(googleConnections.userId, userId))
    .limit(1);

  const values = {
    userId,
    accessTokenEncrypted: encryptSecret(input.accessToken),
    refreshTokenEncrypted: input.refreshToken
      ? encryptSecret(input.refreshToken)
      : (existing?.refreshTokenEncrypted ?? null),
    expiresAt: input.expiresAt,
    scope: input.scope,
    tokenType: input.tokenType ?? "Bearer",
    updatedAt: new Date(),
  };

  await db
    .insert(googleConnections)
    .values(values)
    .onConflictDoUpdate({
      target: googleConnections.userId,
      set: values,
    });
}

export async function getGoogleAccessToken(userId: string) {
  const db = getDb();
  const [connection] = await db
    .select()
    .from(googleConnections)
    .where(eq(googleConnections.userId, userId))
    .limit(1);

  if (!connection) {
    throw new Error("Google Calendar is not connected.");
  }

  if (connection.expiresAt.getTime() > Date.now() + 5 * 60 * 1000) {
    return decryptSecret(connection.accessTokenEncrypted);
  }

  if (!connection.refreshTokenEncrypted) {
    throw new Error("Google refresh token is missing. Sign in again with consent.");
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireEnv("AUTH_GOOGLE_ID"),
      client_secret: requireEnv("AUTH_GOOGLE_SECRET"),
      grant_type: "refresh_token",
      refresh_token: decryptSecret(connection.refreshTokenEncrypted),
    }),
    cache: "no-store",
  });

  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    error?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(`Google token refresh failed: ${payload.error ?? response.status}`);
  }

  const expiresAt = new Date(Date.now() + (payload.expires_in ?? 3600) * 1000);

  await db
    .update(googleConnections)
    .set({
      accessTokenEncrypted: encryptSecret(payload.access_token),
      expiresAt,
      scope: payload.scope ?? connection.scope,
      tokenType: payload.token_type ?? connection.tokenType,
      lastRefreshAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(googleConnections.userId, userId));

  return payload.access_token;
}

export async function disconnectGoogle(userId: string) {
  await getDb().delete(googleConnections).where(eq(googleConnections.userId, userId));
}
