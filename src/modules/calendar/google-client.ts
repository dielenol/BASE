import "server-only";

import {
  GoogleReauthorizationRequiredError,
  isGoogleReauthorizationRequiredError,
} from "@/modules/auth/errors";
import { getGoogleAccessToken } from "@/modules/auth/repository";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { markGoogleCalendarAuthorizationLost } from "@/modules/calendar/repository";

const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export async function googleCalendarRequest<T>(
  userId: string,
  path: string,
  init: RequestInit = {},
) {
  let accessToken: string;
  try {
    accessToken = await getGoogleAccessToken(userId);
  } catch (error) {
    if (isGoogleReauthorizationRequiredError(error)) {
      await markGoogleCalendarAuthorizationLost(userId);
    }
    throw error;
  }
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

    if (
      response.status === 401
      || reason === "authError"
      || reason === "insufficientPermissions"
    ) {
      await markGoogleCalendarAuthorizationLost(userId);
      throw new GoogleReauthorizationRequiredError(reason || `http_${response.status}`);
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
