import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoCalendar, parseFgoCalendarQuery } from "@/modules/fgo/calendar";

const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  try {
    await requireUser();
    const { region, month } = parseFgoCalendarQuery(new URL(request.url).searchParams);
    return Response.json(await getFgoCalendar(region, month), { headers });
  } catch (error) {
    const response = jsonError(error);
    response.headers.set("cache-control", headers["cache-control"]);
    return response;
  }
}
