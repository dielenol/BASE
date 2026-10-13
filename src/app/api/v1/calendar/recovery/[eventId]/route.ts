import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { inspectCalendarOrphan, processCalendarMutationQueue, resolveCalendarOrphan } from "@/modules/calendar/mutations";
import { resolveCalendarOrphanSchema } from "@/modules/calendar/recovery-schemas";
type Context = { params: Promise<{ eventId: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const user = await requireUser();
    const { eventId } = await context.params;
    return Response.json(await inspectCalendarOrphan(user.id, z.uuid().parse(eventId)), { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { eventId } = await context.params;
    const id = z.uuid().parse(eventId);
    const result = await resolveCalendarOrphan(user.id, id, resolveCalendarOrphanSchema.parse(await request.json()));
    if (result.queued) after(async () => { try { await processCalendarMutationQueue(1, user.id, result.queueId); } catch { /* Durable intent remains available for reconciliation. */ } });
    revalidatePath("/calendar"); revalidatePath("/settings/recovery");
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
