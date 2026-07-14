import "server-only";

import { randomUUID } from "node:crypto";

import { addDays } from "date-fns";
import { and, eq, gt, isNull, lt } from "drizzle-orm";

import { getDb } from "@/db/client";
import { calendarSyncChannels } from "@/db/schema";
import { createWebhookToken, safeEqual } from "@/lib/crypto";
import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/http";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { getOwnedCalendar } from "@/modules/calendar/repository";
import type { GoogleChannelResponse } from "@/modules/calendar/types";

export async function registerCalendarWatch(userId: string, calendarId: string) {
  const calendar = await getOwnedCalendar(userId, calendarId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  const [current] = await getDb()
    .select()
    .from(calendarSyncChannels)
    .where(
      and(
        eq(calendarSyncChannels.userId, userId),
        eq(calendarSyncChannels.externalCalendarId, calendar.id),
        isNull(calendarSyncChannels.stoppedAt),
        gt(calendarSyncChannels.expiresAt, addDays(new Date(), 1)),
      ),
    )
    .limit(1);
  if (current) return current;

  const appUrl = new URL(getServerEnv().APP_URL);
  if (appUrl.protocol !== "https:") {
    throw new PublicHttpError(
      409,
      "HTTPS_REQUIRED",
      "Google webhook은 공개 HTTPS 배포 주소에서만 등록할 수 있습니다.",
    );
  }

  const channelId = randomUUID();
  const requestedExpiration = addDays(new Date(), 6);
  const remote = await googleCalendarRequest<GoogleChannelResponse>(
    userId,
    calendarPath(calendar.googleCalendarId, "/events/watch"),
    {
      method: "POST",
      body: JSON.stringify({
        id: channelId,
        type: "web_hook",
        address: new URL("/api/v1/calendar/webhook", appUrl).toString(),
        token: createWebhookToken(channelId),
        expiration: requestedExpiration.getTime().toString(),
      }),
    },
  );

  const expiresAt = new Date(Number(remote.expiration));
  const [channel] = await getDb()
    .insert(calendarSyncChannels)
    .values({
      userId,
      externalCalendarId: calendar.id,
      channelId: remote.id,
      resourceId: remote.resourceId,
      expiresAt,
    })
    .returning();
  return channel;
}

export function verifyWebhookToken(channelId: string, receivedToken: string | null) {
  return Boolean(receivedToken && safeEqual(createWebhookToken(channelId), receivedToken));
}

export async function renewExpiringWatches() {
  const deadline = addDays(new Date(), 1);
  const channels = await getDb()
    .select({
      id: calendarSyncChannels.id,
      userId: calendarSyncChannels.userId,
      externalCalendarId: calendarSyncChannels.externalCalendarId,
    })
    .from(calendarSyncChannels)
    .where(
      and(
        isNull(calendarSyncChannels.stoppedAt),
        lt(calendarSyncChannels.expiresAt, deadline),
      ),
    );

  const renewed = [];
  for (const channel of channels) {
    try {
      const next = await registerCalendarWatch(channel.userId, channel.externalCalendarId);
      await getDb()
        .update(calendarSyncChannels)
        .set({ stoppedAt: new Date(), updatedAt: new Date() })
        .where(eq(calendarSyncChannels.id, channel.id));
      renewed.push(next.id);
    } catch {
      // Reconciliation still covers missed notifications; retry on the next cron run.
    }
  }
  return renewed;
}
