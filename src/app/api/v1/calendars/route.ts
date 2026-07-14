import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listCalendars } from "@/modules/calendar/repository";
import { discoverCalendars } from "@/modules/calendar/sync";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ calendars: await listCalendars(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    await discoverCalendars(user.id);
    return Response.json({ calendars: await listCalendars(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}
