import "server-only";

import { randomUUID } from "node:crypto";

import { addDays } from "date-fns";
import { and, eq, gt, inArray, isNull, lt } from "drizzle-orm";

import { getDb } from "@/db/client";
import { calendarSyncChannels, externalCalendars } from "@/db/schema";
import { createWebhookToken, safeEqual } from "@/lib/crypto";
import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { withCalendarOperationLease } from "@/modules/calendar/operation-lease";
import { getOwnedCalendar } from "@/modules/calendar/repository";
import type { GoogleChannelResponse } from "@/modules/calendar/types";

const GOOGLE_CALENDAR_WATCH_TTL_DAYS = 7;
const GOOGLE_CALENDAR_WATCH_RENEWAL_LEAD_DAYS = 2;

export async function registerCalendarWatch(userId: string, calendarId: string) {
  const calendar = await getOwnedCalendar(userId, calendarId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  if (!calendar.isSelected) {
    throw new PublicHttpError(
      409,
      "CALENDAR_NOT_SELECTED",
      "표시하지 않는 캘린더에는 변경 알림을 등록하지 않습니다.",
    );
  }
  const current = await findCalendarWatchAfter(
    userId,
    calendar.id,
    calendarWatchRenewalDeadline(),
  );
  if (current) return current;

  const appUrl = new URL(getServerEnv().APP_URL);
  if (appUrl.protocol !== "https:") {
    throw new PublicHttpError(
      409,
      "HTTPS_REQUIRED",
      "Google webhook은 공개 HTTPS 배포 주소에서만 등록할 수 있습니다.",
    );
  }

  const lease = await withCalendarOperationLease(calendar, async (lockedCalendar) => {
    if (!lockedCalendar.isSelected) {
      throw new PublicHttpError(
        409,
        "CALENDAR_NOT_SELECTED",
        "표시하지 않는 캘린더에는 변경 알림을 등록하지 않습니다.",
      );
    }

    const activeChannels = await getActiveCalendarWatches(userId, lockedCalendar.id);
    const healthyChannel = activeChannels.find(
      (channel) => channel.expiresAt > calendarWatchRenewalDeadline(),
    );
    if (healthyChannel) return { channel: healthyChannel, superseded: [] };

    const channelId = randomUUID();
    const requestedExpiration = calendarWatchExpiration();
    const remote = await googleCalendarRequest<GoogleChannelResponse>(
      userId,
      calendarPath(lockedCalendar.googleCalendarId, "/events/watch"),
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

    try {
      const channel = await getDb().transaction(async (tx) => {
        const [inserted] = await tx
          .insert(calendarSyncChannels)
          .values({
            userId,
            externalCalendarId: lockedCalendar.id,
            channelId: remote.id,
            resourceId: remote.resourceId,
            expiresAt: new Date(Number(remote.expiration)),
          })
          .returning();
        if (activeChannels.length > 0) {
          await tx
            .update(calendarSyncChannels)
            .set({ stoppedAt: new Date(), updatedAt: new Date() })
            .where(inArray(
              calendarSyncChannels.id,
              activeChannels.map((activeChannel) => activeChannel.id),
            ));
        }
        return inserted;
      });
      return { channel, superseded: activeChannels };
    } catch (error) {
      await stopRemoteCalendarChannels(userId, [{
        channelId: remote.id,
        resourceId: remote.resourceId,
      }]);
      throw error;
    }
  });

  if (!lease.acquired) {
    const activeChannel = await findCalendarWatchAfter(userId, calendar.id, new Date());
    if (activeChannel) return activeChannel;
    throw new PublicHttpError(
      409,
      "CALENDAR_OPERATION_BUSY",
      "캘린더 작업이 진행 중입니다. 잠시 후 다시 시도해주세요.",
    );
  }

  await stopRemoteCalendarChannels(userId, lease.value.superseded);
  return lease.value.channel;
}

export function verifyWebhookToken(channelId: string, receivedToken: string | null) {
  return Boolean(receivedToken && safeEqual(createWebhookToken(channelId), receivedToken));
}

export async function renewExpiringWatches(userId?: string) {
  const deadline = calendarWatchRenewalDeadline();
  const channels = await getDb()
    .select({
      userId: calendarSyncChannels.userId,
      externalCalendarId: calendarSyncChannels.externalCalendarId,
    })
    .from(calendarSyncChannels)
    .where(
      and(
        userId ? eq(calendarSyncChannels.userId, userId) : undefined,
        isNull(calendarSyncChannels.stoppedAt),
        lt(calendarSyncChannels.expiresAt, deadline),
      ),
    )
    .groupBy(calendarSyncChannels.userId, calendarSyncChannels.externalCalendarId);

  const renewed = [];
  for (const channel of channels) {
    try {
      const next = await registerCalendarWatch(channel.userId, channel.externalCalendarId);
      renewed.push(next.id);
    } catch {
      // Reconciliation still covers missed notifications; retry on the next cron run.
    }
  }
  return renewed;
}

export function calendarWatchExpiration(now = new Date()) {
  return addDays(now, GOOGLE_CALENDAR_WATCH_TTL_DAYS);
}

export function calendarWatchRenewalDeadline(now = new Date()) {
  return addDays(now, GOOGLE_CALENDAR_WATCH_RENEWAL_LEAD_DAYS);
}

export async function ensureSelectedCalendarWatches(userId?: string) {
  const calendars = await getDb()
    .select({
      id: externalCalendars.id,
      userId: externalCalendars.userId,
    })
    .from(externalCalendars)
    .where(
      and(
        userId ? eq(externalCalendars.userId, userId) : undefined,
        eq(externalCalendars.isSelected, true),
      ),
    );

  const results: Array<{
    calendarId: string;
    status: "active" | "unavailable";
    error?: string;
  }> = [];
  for (const calendar of calendars) {
    try {
      await registerCalendarWatch(calendar.userId, calendar.id);
      results.push({ calendarId: calendar.id, status: "active" });
    } catch (error) {
      results.push({
        calendarId: calendar.id,
        status: "unavailable",
        error: error instanceof PublicHttpError ? error.code : "WATCH_REGISTRATION_FAILED",
      });
    }
  }
  return results;
}

export async function reconcileCalendarWatches(userId?: string) {
  const renewed = await renewExpiringWatches(userId);
  const ensured = await ensureSelectedCalendarWatches(userId);
  return { renewed, ensured };
}

export async function stopCalendarWatches(userId: string, calendarId: string) {
  const db = getDb();
  const calendar = await getOwnedCalendar(userId, calendarId);
  if (!calendar || calendar.isSelected) return [];
  const channels = await db
    .select({
      id: calendarSyncChannels.id,
      channelId: calendarSyncChannels.channelId,
      resourceId: calendarSyncChannels.resourceId,
    })
    .from(calendarSyncChannels)
    .where(
      and(
        eq(calendarSyncChannels.userId, userId),
        eq(calendarSyncChannels.externalCalendarId, calendarId),
        isNull(calendarSyncChannels.stoppedAt),
      ),
    );
  if (channels.length === 0) return [];

  await db
    .update(calendarSyncChannels)
    .set({ stoppedAt: new Date(), updatedAt: new Date() })
    .where(inArray(calendarSyncChannels.id, channels.map((channel) => channel.id)));

  await stopRemoteCalendarChannels(userId, channels);
  const latestCalendar = await getOwnedCalendar(userId, calendarId);
  if (latestCalendar?.isSelected) {
    try {
      await registerCalendarWatch(userId, calendarId);
    } catch {
      // The next automatic reconciliation retries registration.
    }
  }
  return channels.map((channel) => channel.id);
}

async function getActiveCalendarWatches(userId: string, calendarId: string) {
  return getDb()
    .select()
    .from(calendarSyncChannels)
    .where(
      and(
        eq(calendarSyncChannels.userId, userId),
        eq(calendarSyncChannels.externalCalendarId, calendarId),
        isNull(calendarSyncChannels.stoppedAt),
      ),
    );
}

async function findCalendarWatchAfter(userId: string, calendarId: string, deadline: Date) {
  const [channel] = await getDb()
    .select()
    .from(calendarSyncChannels)
    .where(
      and(
        eq(calendarSyncChannels.userId, userId),
        eq(calendarSyncChannels.externalCalendarId, calendarId),
        isNull(calendarSyncChannels.stoppedAt),
        gt(calendarSyncChannels.expiresAt, deadline),
      ),
    )
    .limit(1);
  return channel;
}

async function stopRemoteCalendarChannels(
  userId: string,
  channels: Array<{ channelId: string; resourceId: string }>,
) {
  await Promise.allSettled(
    channels.map((channel) =>
      googleCalendarRequest<void>(userId, "/channels/stop", {
        method: "POST",
        body: JSON.stringify({
          id: channel.channelId,
          resourceId: channel.resourceId,
        }),
      }),
    ),
  );
}
