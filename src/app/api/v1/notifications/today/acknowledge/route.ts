import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  acknowledgeTodayDigest,
  clearTodayDigestAcknowledgement,
} from "@/modules/notifications/repository";
import { todayDigestAcknowledgementInputSchema } from "@/modules/notifications/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const rawBody = await request.text();
    const input = todayDigestAcknowledgementInputSchema.parse(
      rawBody ? JSON.parse(rawBody) : {},
    );
    const acknowledgement = await acknowledgeTodayDigest(user.id, input);
    after(scheduleWorkerWake);
    return Response.json({ acknowledgement });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { localDate } = await clearTodayDigestAcknowledgement(user.id);
    after(scheduleWorkerWake);
    return Response.json({ acknowledgement: null, localDate });
  } catch (error) {
    return jsonError(error);
  }
}
