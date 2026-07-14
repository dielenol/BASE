export class GoogleCalendarApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly reason: string,
  ) {
    super(`Google Calendar request failed (${status}): ${reason}`);
    this.name = "GoogleCalendarApiError";
  }
}
