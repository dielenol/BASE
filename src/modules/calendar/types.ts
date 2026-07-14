export type GoogleCalendarListEntry = {
  id: string;
  summary: string;
  description?: string;
  accessRole: "freeBusyReader" | "reader" | "writer" | "owner";
  backgroundColor?: string;
  primary?: boolean;
  selected?: boolean;
  timeZone?: string;
  deleted?: boolean;
};

export type GoogleEventDateTime = {
  date?: string;
  dateTime?: string;
  timeZone?: string;
};

export type GoogleCalendarEvent = {
  id: string;
  etag?: string;
  iCalUID?: string;
  status?: "confirmed" | "tentative" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
  recurringEventId?: string;
  originalStartTime?: GoogleEventDateTime;
  htmlLink?: string;
  extendedProperties?: {
    private?: Record<string, string>;
    shared?: Record<string, string>;
  };
  updated?: string;
};

export type GoogleCalendarListResponse = {
  items?: GoogleCalendarListEntry[];
  nextPageToken?: string;
};

export type GoogleEventsResponse = {
  items?: GoogleCalendarEvent[];
  nextPageToken?: string;
  nextSyncToken?: string;
};

export type GoogleChannelResponse = {
  id: string;
  resourceId: string;
  expiration: string;
};

export type CalendarEventInput = {
  /** Stable, client-generated Google event ID used to make queued inserts idempotent. */
  googleEventId?: string;
  summary: string;
  description?: string | null;
  location?: string | null;
  startsAt: string;
  endsAt: string;
  allDay?: boolean;
  timeZone?: string;
  extendedProperties?: {
    private?: Record<string, string>;
  };
};

export type CalendarDisplayEvent = {
  id: string;
  googleEventId: string;
  etag: string | null;
  title: string;
  description: string | null;
  location: string | null;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  timeZone: string;
  syncState: string;
  htmlLink: string | null;
  calendarId: string;
  calendarName: string;
  calendarKind: "family" | "life_os" | "visible";
  calendarColor: string;
  calendarAccessRole: string;
  editable: boolean;
  timeBlockId: string | null;
  taskId: string | null;
  timeBlockSyncState: string | null;
  timeBlockSyncError: string | null;
};
