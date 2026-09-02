import "server-only";

import { randomUUID } from "node:crypto";

import { addDays } from "date-fns";
import { and, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { calendarSyncChannels, externalCalendars } from "@/db/schema";
import { createWebhookToken, safeEqual } from "@/lib/crypto";
import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { getOwnedCalendar } from "@/modules/calendar/repository";
import type { GoogleChannelResponse } from "@/modules/calendar/types";

const GOOGLE_CALENDAR_WATCH_TTL_SECONDS = 7 * 24 * 60 * 60;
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

  const remoteRegistration: { current: GoogleChannelResponse | null } = { current: null };
  let registration;
  try {
    registration = await getDb().transaction(async (tx) => {
      const lock = await tx.execute(sql<{ acquired: boolean }>`
        select pg_try_advisory_xact_lock(
          hashtextextended(${calendarWatchLockKey(calendar.id)}, 0)
        ) as acquired
      `);
      if (!lock.rows[0]?.acquired) return { acquired: false as const };

      const [lockedCalendar] = await tx
        .select()
        .from(externalCalendars)
        .where(and(
          eq(externalCalendars.id, calendar.id),
          eq(externalCalendars.userId, userId),
        ))
        .limit(1);
      if (!lockedCalendar) {
        throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
      }
      if (!lockedCalendar.isSelected) {
        throw new PublicHttpError(
          409,
          "CALENDAR_NOT_SELECTED",
          "표시하지 않는 캘린더에는 변경 알림을 등록하지 않습니다.",
        );
      }

      const activeChannels = await tx
        .select()
        .from(calendarSyncChannels)
        .where(
          and(
            eq(calendarSyncChannels.userId, userId),
            eq(calendarSyncChannels.externalCalendarId, lockedCalendar.id),
            isNull(calendarSyncChannels.stoppedAt),
          ),
        );
      const healthyChannel = activeChannels.find(
        (channel) => channel.expiresAt > calendarWatchRenewalDeadline(),
      );
      if (healthyChannel) {
        return {
          acquired: true as const,
          channel: healthyChannel,
          createdRemote: null,
          deselected: false,
          superseded: [],
        };
      }

      const channelId = randomUUID();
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
            params: { ttl: String(GOOGLE_CALENDAR_WATCH_TTL_SECONDS) },
          }),
        },
      );
      remoteRegistration.current = remote;

      const [channel] = await tx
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

      const [latestCalendar] = await tx
        .select({ isSelected: externalCalendars.isSelected })
        .from(externalCalendars)
        .where(and(
          eq(externalCalendars.id, lockedCalendar.id),
          eq(externalCalendars.userId, userId),
        ))
        .limit(1);
      const deselected = !latestCalendar?.isSelected;
      if (deselected) {
        await tx
          .update(calendarSyncChannels)
          .set({ stoppedAt: new Date(), updatedAt: new Date() })
          .where(eq(calendarSyncChannels.id, channel.id));
      }

      return {
        acquired: true as const,
        channel,
        createdRemote: remote,
        deselected,
        superseded: activeChannels,
      };
    });
  } catch (error) {
    if (remoteRegistration.current) {
      await stopRemoteCalendarChannels(userId, [{
        channelId: remoteRegistration.current.id,
        resourceId: remoteRegistration.current.resourceId,
      }]);
    }
    throw error;
  }

  if (!registration.acquired) {
    const activeChannel = await findCalendarWatchAfter(userId, calendar.id, new Date());
    if (activeChannel) return activeChannel;
    throw new PublicHttpError(
      409,
      "CALENDAR_OPERATION_BUSY",
      "캘린더 작업이 진행 중입니다. 잠시 후 다시 시도해주세요.",
    );
  }

  if (registration.deselected) {
    await stopRemoteCalendarChannels(userId, [
      ...registration.superseded,
      ...(registration.createdRemote ? [{
        channelId: registration.createdRemote.id,
        resourceId: registration.createdRemote.resourceId,
      }] : []),
    ]);
    throw new PublicHttpError(
      409,
      "CALENDAR_NOT_SELECTED",
      "표시하지 않는 캘린더에는 변경 알림을 등록하지 않습니다.",
    );
  }

  await stopRemoteCalendarChannels(userId, registration.superseded);
  return registration.channel;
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
  const channels = await db.transaction(async (tx) => {
    await tx.execute(sql`
      select pg_advisory_xact_lock(
        hashtextextended(${calendarWatchLockKey(calendarId)}, 0)
      )
    `);
    const [calendar] = await tx
      .select({ isSelected: externalCalendars.isSelected })
      .from(externalCalendars)
      .where(and(
        eq(externalCalendars.id, calendarId),
        eq(externalCalendars.userId, userId),
      ))
      .limit(1);
    if (!calendar || calendar.isSelected) return [];

    const activeChannels = await tx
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
    if (activeChannels.length === 0) return activeChannels;

    await tx
      .update(calendarSyncChannels)
      .set({ stoppedAt: new Date(), updatedAt: new Date() })
      .where(inArray(
        calendarSyncChannels.id,
        activeChannels.map((channel) => channel.id),
      ));
    return activeChannels;
  });
  if (channels.length === 0) return [];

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

function calendarWatchLockKey(calendarId: string) {
  return `calendar-watch:${calendarId}`;
}
