import { requireBackgroundBudget } from "@/lib/background-budget";
import { after } from "next/server";

import { jsonError, PublicHttpError } from "@/lib/http";
import { findActiveChannel, syncCalendar } from "@/modules/calendar/sync";
import { verifyWebhookToken } from "@/modules/calendar/watch";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(request: Request) {
  try {
    const channelId = request.headers.get("x-goog-channel-id");
    const resourceId = request.headers.get("x-goog-resource-id");
    const token = request.headers.get("x-goog-channel-token");
    if (!channelId || !resourceId || !verifyWebhookToken(channelId, token)) {
      throw new PublicHttpError(401, "INVALID_WEBHOOK", "Invalid Google webhook signature.");
    }
    await requireBackgroundBudget();
    const channel = await findActiveChannel(channelId, resourceId);
    if (!channel) throw new PublicHttpError(404, "CHANNEL_NOT_FOUND", "Webhook channel not found.");

    after(async () => {
      try {
        const result = await syncCalendar(channel.userId, channel.externalCalendarId, false, { automatic: true });
        if ("mode" in result) await scheduleWorkerWake();
      } catch {
        // The calendar remains pending/failed and the reconciliation job will retry it.
      }
    });

    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error);
  }
}
