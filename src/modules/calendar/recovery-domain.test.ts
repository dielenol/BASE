import { describe, expect, it } from "vitest";
import { calendarRecoveryDraft, calendarRecoveryPayload } from "@/modules/calendar/recovery-domain";
import { resolveCalendarIntentSchema, resolveCalendarOrphanSchema } from "@/modules/calendar/recovery-schemas";
const revision = { expectedUpdatedAt: "2026-10-13T00:00:00.000Z", remoteEtag: '"latest"' };
describe("calendar recovery edits", () => {
  it("round-trips timed events in the event timezone and preserves idempotency and task metadata", () => {
    const input = { summary: "일정", startsAt: "2026-10-13T00:15:00.000Z", endsAt: "2026-10-13T01:15:00.000Z", timeZone: "Asia/Seoul", googleEventId: "stable-id", extendedProperties: { private: { lifeOsTaskId: "11111111-1111-4111-8111-111111111111" } } };
    const draft = calendarRecoveryDraft(input, "America/Los_Angeles");
    expect(draft).toMatchObject({ startDate: "2026-10-13", startTime: "09:15", endTime: "10:15" });
    expect(calendarRecoveryPayload(input, { ...draft, summary: "변경" }, "America/Los_Angeles")).toMatchObject({ ...input, summary: "변경" });
  });
  it("uses inclusive all-day edit dates while keeping the exclusive end through timezone boundaries", () => {
    const input = { summary: "종일", allDay: true, startsAt: "2026-10-12T15:00:00.000Z", endsAt: "2026-10-14T15:00:00.000Z", timeZone: "Asia/Seoul" };
    const draft = calendarRecoveryDraft(input, "UTC");
    expect(draft).toMatchObject({ startDate: "2026-10-13", endDate: "2026-10-14" });
    expect(calendarRecoveryPayload(input, draft, "UTC")).toMatchObject({ startsAt: "2026-10-13", endsAt: "2026-10-15" });
  });
  it("requires both local and remote revisions and rejects forged or incomplete resolution input", () => {
    expect(resolveCalendarIntentSchema.parse({ action: "cancel", ...revision })).toEqual({ action: "cancel", ...revision });
    expect(resolveCalendarOrphanSchema.safeParse({ action: "recreate", ...revision }).success).toBe(true);
    for (const input of [{ action: "reapply", expectedUpdatedAt: revision.expectedUpdatedAt }, { action: "edit", ...revision }, { action: "cancel", ...revision, userId: "foreign" }]) expect(resolveCalendarIntentSchema.safeParse(input).success).toBe(false);
    expect(resolveCalendarOrphanSchema.safeParse({ action: "cancel", ...revision }).success).toBe(false);
  });
});
