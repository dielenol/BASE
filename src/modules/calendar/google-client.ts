import "server-only";

import { getGoogleAccessToken } from "@/modules/auth/repository";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";

const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export async function googleCalendarRequest<T>(
  userId: string,
  path: string,
  init: RequestInit = {},
) {
  const accessToken = await getGoogleAccessToken(userId);
  const response = await fetch(`${GOOGLE_CALENDAR_API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    let reason = response.statusText;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      reason = payload.error?.errors?.[0]?.reason ?? payload.error?.message ?? reason;
    } catch {
      // Google occasionally returns an empty body. The status is still actionable.
    }

    throw new GoogleCalendarApiError(response.status, reason);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function calendarPath(calendarId: string, suffix = "") {
  return `/calendars/${encodeURIComponent(calendarId)}${suffix}`;
}
