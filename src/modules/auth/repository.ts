import "server-only";

import { eq } from "drizzle-orm";

import { getDb, getPool } from "@/db/client";
import { googleConnections, type User } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getServerEnv, requireEnv } from "@/lib/env";
import {
  GoogleReauthorizationRequiredError,
  GoogleTokenRefreshError,
} from "@/modules/auth/errors";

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

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function ensureUser(profile: UserProfile) {
  const email = profile.email.trim().toLowerCase();
  const { rows: [user] } = await getPool().query<User>(
    `
      insert into users (
        email,
        display_name,
        avatar_url,
        time_zone,
        last_seen_at
      )
      values ($1, $2, $3, $4, now())
      on conflict (lower(email)) do update set
        display_name = coalesce(excluded.display_name, users.display_name),
        avatar_url = coalesce(excluded.avatar_url, users.avatar_url),
        last_seen_at = now(),
        updated_at = now()
      returning
        id,
        email,
        display_name as "displayName",
        avatar_url as "avatarUrl",
        time_zone as "timeZone",
        day_start_time as "dayStartTime",
        day_end_time as "dayEndTime",
        last_seen_at as "lastSeenAt",
        created_at as "createdAt",
        updated_at as "updatedAt"
    `,
    [
      email,
      profile.displayName ?? null,
      profile.avatarUrl ?? null,
      getServerEnv().APP_TIME_ZONE,
    ],
  );

  if (!user) {
    throw new Error("Unable to create or load the Life OS user.");
  }

  return user;
}

export async function getUserBySessionIdentity({
  id,
  email,
}: {
  id?: string | null;
  email: string;
}) {
  const userId = id && uuidPattern.test(id) ? id : null;
  const normalizedEmail = email.trim().toLowerCase();
  const { rows: [user] } = await getPool().query<User>(
    `
      select
        id,
        email,
        display_name as "displayName",
        avatar_url as "avatarUrl",
        time_zone as "timeZone",
        day_start_time as "dayStartTime",
        day_end_time as "dayEndTime",
        last_seen_at as "lastSeenAt",
        created_at as "createdAt",
        updated_at as "updatedAt"
      from users
      where id = $1::uuid or lower(email) = $2
      order by (id = $1::uuid) desc nulls last
      limit 1
    `,
    [userId, normalizedEmail],
  );

  return user ?? null;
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
    throw new GoogleReauthorizationRequiredError("connection_missing");
  }

  if (connection.expiresAt.getTime() > Date.now() + 5 * 60 * 1000) {
    return decryptSecret(connection.accessTokenEncrypted);
  }

  if (!connection.refreshTokenEncrypted) {
    throw new GoogleReauthorizationRequiredError("refresh_token_missing");
  }

  const tokenRequestBody = new URLSearchParams({
    client_id: requireEnv("AUTH_GOOGLE_ID"),
    client_secret: requireEnv("AUTH_GOOGLE_SECRET"),
    grant_type: "refresh_token",
    refresh_token: decryptSecret(connection.refreshTokenEncrypted),
  });
  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: tokenRequestBody,
      cache: "no-store",
    });
  } catch {
    throw new GoogleTokenRefreshError();
  }

  const payload = await response.json().catch(() => null) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    error?: string;
  } | null;

  if (payload?.error === "invalid_grant") {
    throw new GoogleReauthorizationRequiredError(payload.error);
  }

  if (!response.ok || !payload?.access_token) {
    throw new GoogleTokenRefreshError();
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
