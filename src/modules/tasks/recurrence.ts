import "server-only";

import { addDays, subMilliseconds } from "date-fns";
import { and, eq, lte } from "drizzle-orm";

import { getDb } from "@/db/client";
import { taskSeries, tasks } from "@/db/schema";
import { expandSeriesOccurrences, getDateKey } from "@/modules/tasks/domain";

export async function generateRecurringTasks(userId: string, now = new Date()) {
  const db = getDb();
  const activeSeries = await db
    .select()
    .from(taskSeries)
    .where(
      and(
        eq(taskSeries.userId, userId),
        eq(taskSeries.isActive, true),
        lte(taskSeries.nextOccurrenceAt, addDays(now, 45)),
      ),
    );

  let created = 0;

  for (const series of activeSeries) {
    const through = addDays(now, series.generationHorizonDays);
    const after = series.generatedThrough
      ? subMilliseconds(series.generatedThrough, 1)
      : subMilliseconds(series.startsAt, 1);
    const occurrences = expandSeriesOccurrences({
      rrule: series.rrule,
      startsAt: series.startsAt,
      after,
      through,
    });

    for (const occurrence of occurrences) {
      const template = series.taskTemplate as {
        notes?: string;
        status?: "inbox" | "active" | "waiting" | "someday";
        priority?: number;
        durationMinutes?: number;
        areaId?: string;
        projectId?: string;
        waitingFor?: string;
      };
      const result = await db
        .insert(tasks)
        .values({
          userId,
          seriesId: series.id,
          seriesOccurrenceAt: occurrence,
          title: series.title,
          notes: template.notes,
          status: template.status ?? "active",
          priority: template.priority ?? 0,
          durationMinutes: template.durationMinutes,
          areaId: template.areaId,
          projectId: template.projectId,
          waitingFor: template.waitingFor,
          plannedOn: getDateKey(occurrence, series.timeZone),
        })
        .onConflictDoNothing()
        .returning({ id: tasks.id });
      created += result.length;
    }

    const nextOccurrence = expandSeriesOccurrences({
      rrule: series.rrule,
      startsAt: series.startsAt,
      after: through,
      through: addDays(through, 366),
    })[0];

    await db
      .update(taskSeries)
      .set({
        generatedThrough: through,
        nextOccurrenceAt: nextOccurrence ?? null,
        updatedAt: new Date(),
      })
      .where(eq(taskSeries.id, series.id));
  }

  return { series: activeSeries.length, created };
}

export async function generateAllRecurringTasks(now = new Date()) {
  const owners = await getDb()
    .select({ userId: taskSeries.userId })
    .from(taskSeries)
    .where(eq(taskSeries.isActive, true))
    .groupBy(taskSeries.userId);
  const results = [];
  for (const owner of owners) {
    try {
      results.push({ userId: owner.userId, ...(await generateRecurringTasks(owner.userId, now)) });
    } catch {
      results.push({ userId: owner.userId, error: true });
    }
  }
  return results;
}
