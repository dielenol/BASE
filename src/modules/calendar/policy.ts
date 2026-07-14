import { GoogleCalendarApiError } from "@/modules/calendar/errors";

export function buildEventsListQuery(input: {
  syncToken?: string;
  pageToken?: string;
}) {
  const query = new URLSearchParams({
    maxResults: "2500",
    showDeleted: "true",
    singleEvents: "true",
  });
  if (input.syncToken) query.set("syncToken", input.syncToken);
  if (input.pageToken) query.set("pageToken", input.pageToken);
  return query;
}

export function shouldResetExpiredSyncToken(error: unknown) {
  return error instanceof GoogleCalendarApiError && error.status === 410;
}

export function isEtagConflict(error: unknown) {
  return error instanceof GoogleCalendarApiError && error.status === 412;
}

export function isRetryableCalendarError(error: unknown) {
  return (
    error instanceof TypeError ||
    (error instanceof GoogleCalendarApiError &&
      (error.status === 408 || error.status === 429 || error.status >= 500))
  );
}
