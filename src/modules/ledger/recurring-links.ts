import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { ledgerEntries } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getLedgerReconciliation, getRawOccurrenceByIdentity, getRawOccurrences, getRecurringOccurrenceDate } from "@/modules/ledger/domain";
import { canLinkRecurringOccurrence } from "@/modules/ledger/recurring-reconciliation";
import { readLedgerState } from "@/modules/ledger/repository";

export async function saveRecurringLink(userId: string, input: {
  actualEntryId: string;
  recurringEntryId: string;
  occurrenceDate: string;
  decision: "matched" | "separate" | "clear";
}) {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`ledger-recurring:${userId}`}, 0))`);
    const rows = await tx.select().from(ledgerEntries)
      .where(and(eq(ledgerEntries.userId, userId), inArray(ledgerEntries.id, [input.actualEntryId, input.recurringEntryId])))
      .orderBy(asc(ledgerEntries.id)).for("update");
    if (rows.length !== 2) throw new PublicHttpError(404, "ENTRY_NOT_FOUND", "연결할 원장 항목을 찾을 수 없습니다.");
    const state = await readLedgerState(userId, { includeClassificationSuggestions: false }, tx, true);
    const actualEntry = state.entries.find((entry) => entry.id === input.actualEntryId)!;
    const recurringEntry = state.entries.find((entry) => entry.id === input.recurringEntryId)!;
    if (input.decision === "clear") {
      if (actualEntry.recurringEntryId !== input.recurringEntryId || actualEntry.recurringOccurrenceDate !== input.occurrenceDate) {
        throw new PublicHttpError(409, "RECURRING_LINK_CHANGED", "연결이 변경되었습니다. 새로고침 후 다시 확인해주세요.");
      }
    } else {
      const scheduled = getRawOccurrenceByIdentity(recurringEntry, input.occurrenceDate, state.creditCards);
      const [actual] = getRawOccurrences([actualEntry], actualEntry.date, actualEntry.date, state.creditCards);
      const canLink = scheduled && actual && canLinkRecurringOccurrence(scheduled, actual);
      // Long closures can put a legacy exact automatic match outside seven days.
      // Only the server-confirmed current pair may use this exception to separate.
      const canSeparateAutomatic = !canLink && scheduled && actual && input.decision === "separate" &&
        getLedgerReconciliation(state.entries, scheduled.occurrenceDate, scheduled.occurrenceDate, state.creditCards)
          .matches.some((match) => match.automatic && match.scheduled.sourceId === scheduled.sourceId &&
            getRecurringOccurrenceDate(match.scheduled) === input.occurrenceDate && match.actual.sourceId === actual.sourceId);
      if (!canLink && !canSeparateAutomatic) {
        throw new PublicHttpError(400, "INVALID_RECURRING_LINK", "같은 구분·결제수단의 확정 거래를 발생일 전후 7일 안에서 연결해주세요.");
      }
      if (actualEntry.recurringDecision === "matched" &&
        (actualEntry.recurringEntryId !== input.recurringEntryId || actualEntry.recurringOccurrenceDate !== input.occurrenceDate)) {
        throw new PublicHttpError(409, "RECURRING_LINK_EXISTS", "이미 다른 반복 항목에 연결된 거래입니다.");
      }
      if (input.decision === "matched" && state.entries.some((entry) => entry.id !== input.actualEntryId &&
        entry.recurringDecision === "matched" && entry.recurringEntryId === input.recurringEntryId &&
        entry.recurringOccurrenceDate === input.occurrenceDate)) {
        throw new PublicHttpError(409, "RECURRING_LINK_EXISTS", "해당 발생일에는 이미 연결된 거래가 있습니다.");
      }
    }
    const [saved] = await tx.update(ledgerEntries).set({
      recurringEntryId: input.decision === "clear" ? null : input.recurringEntryId,
      recurringOccurrenceDate: input.decision === "clear" ? null : input.occurrenceDate,
      recurringDecision: input.decision === "clear" ? null : input.decision,
      updatedAt: new Date(),
    }).where(and(eq(ledgerEntries.userId, userId), eq(ledgerEntries.id, input.actualEntryId)))
      .returning({ id: ledgerEntries.id });
    return saved;
  });
}
