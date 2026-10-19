import "server-only";

import {
  addDays,
  differenceInCalendarDays,
  format,
  parseISO,
  subMilliseconds,
} from "date-fns";
import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  sql,
} from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  areas,
  projects,
  tags,
  taskSeries,
  taskTags,
  tasks,
  timeBlocks,
  type TaskSeriesTemplateNode,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { startOfZonedDay, zonedDateTimeToUtc } from "@/lib/time-zone";
import { deleteTimeBlock } from "@/modules/calendar/mutations";
import { withWorkReminderTransaction, type WorkReminderSync } from "@/modules/notifications/repository";
import {
  getDateKey,
} from "@/modules/tasks/domain";
import { getNextSeriesOccurrence } from "@/modules/tasks/recurrence-rule";
import {
  buildSeriesRrule,
  endsOnFromRrule,
  frequencyFromRrule,
  intervalFromRrule,
  weekdaysFromRrule,
} from "@/modules/tasks/recurrence-schedule";
import type {
  CreateTaskSeriesInput,
  UpdateTaskSeriesInput,
} from "@/modules/tasks/schemas";

export { buildSeriesRrule, endsOnFromRrule, frequencyFromRrule };

type SeriesRow = typeof taskSeries.$inferSelect;
type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];

const openStatuses = ["inbox", "active", "waiting", "someday"] as const;
const closedStatuses: Array<
  "done" | "canceled" | "skipped"
> = ["done", "canceled", "skipped"];

export async function createRecurringSeries(
  userId: string,
  input: CreateTaskSeriesInput,
  fallbackTimeZone: string,
) {
  const timeZone = input.timeZone ?? fallbackTimeZone;
  const startsAt = resolveSeriesStartsAt({
    frequency: input.frequency,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    timeZone,
    weekdays: input.weekdays ?? [],
  });
  const rrule = buildSeriesRrule(
    input.frequency,
    input.endsOn,
    timeZone,
    input.interval ?? 1,
    input.weekdays ?? [],
  );
  const firstOccurrenceAt = getNextSeriesOccurrence({
    rrule,
    startsAt,
    after: subMilliseconds(startsAt, 1),
  });
  if (!firstOccurrenceAt) {
    throw new PublicHttpError(
      400,
      "NO_SERIES_OCCURRENCE_IN_RANGE",
      "선택한 기간 안에 반복 회차가 없습니다. 시작일·종료일·요일을 확인해주세요.",
    );
  }
  const firstOccurrenceOn = getDateKey(firstOccurrenceAt, timeZone);
  const source = await buildTemplateFromTask(
    userId,
    input.sourceTaskId,
    input.startsOn,
  );

  if (source.root.parentTaskId) {
    throw new PublicHttpError(
      400,
      "RECURRING_ROOT_REQUIRED",
      "반복은 최상위 작업에서 설정해주세요.",
    );
  }
  if (source.root.seriesId) {
    throw new PublicHttpError(
      409,
      "TASK_ALREADY_RECURRING",
      "이미 반복 시리즈에 연결된 작업입니다.",
    );
  }
  if (!openStatuses.includes(source.root.status as (typeof openStatuses)[number])) {
    throw new PublicHttpError(
      409,
      "OPEN_TASK_REQUIRED",
      "완료·취소된 작업은 진행 상태로 되돌린 뒤 반복을 설정해주세요.",
    );
  }

  const nextOccurrenceAt = getNextSeriesOccurrence({
    rrule,
    startsAt,
    after: firstOccurrenceAt,
  });

  const series = await withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const [created] = await tx
      .insert(taskSeries)
      .values({
        userId,
        title: source.template.title,
        rrule,
        timeZone,
        startsAt,
        nextOccurrenceAt,
        generatedThrough: null,
        taskTemplate: source.template,
        isActive: true,
      })
      .returning();

    const [attached] = await tx
      .update(tasks)
      .set({
        seriesId: created.id,
        seriesOccurrenceAt: firstOccurrenceAt,
        plannedOn: firstOccurrenceOn,
        dueOn: dateFromOffset(firstOccurrenceOn, source.template.dueOffsetDays),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tasks.id, input.sourceTaskId),
          eq(tasks.userId, userId),
          isNull(tasks.seriesId),
          isNull(tasks.parentTaskId),
          isNull(tasks.deletedAt),
        ),
      )
      .returning({ id: tasks.id });

    if (!attached) {
      throw new PublicHttpError(
        409,
        "TASK_ALREADY_RECURRING",
        "다른 요청에서 먼저 반복 설정을 적용했습니다.",
      );
    }

    const descendantIds = source.taskIds.filter((id) => id !== input.sourceTaskId);
    if (descendantIds.length > 0) {
      await tx
        .update(tasks)
        .set({
          seriesId: created.id,
          seriesOccurrenceAt: firstOccurrenceAt,
          updatedAt: new Date(),
        })
        .where(and(eq(tasks.userId, userId), inArray(tasks.id, descendantIds)));
    }

    if (source.template.dueOffsetDays !== null) await syncWorkReminders("task_due", [attached.id]);
    return created;
  });

  return {
    series,
    generation: {
      series: 1,
      created: 0,
      skipped: 0,
      deleted: 0,
      detached: 0,
    },
  };
}

export async function updateRecurringSeries(
  userId: string,
  seriesId: string,
  input: UpdateTaskSeriesInput,
  now = new Date(),
) {
  const existing = await getOwnedSeries(userId, seriesId);
  const finalTimeZone = input.timeZone ?? existing.timeZone;
  const existingFrequency = frequencyFromRrule(existing.rrule);
  const existingInterval = intervalFromRrule(existing.rrule);
  const existingWeekdays = weekdaysFromRrule(existing.rrule);
  const existingStartsOn = getDateKey(existing.startsAt, existing.timeZone);
  const existingEndsOn = endsOnFromRrule(existing.rrule, existing.timeZone);
  const finalFrequency = input.frequency ?? existingFrequency;
  const finalInterval = input.interval ?? existingInterval;
  const finalStartsOn = input.startsOn ?? existingStartsOn;
  const finalEndsOn = Object.hasOwn(input, "endsOn")
    ? input.endsOn ?? null
    : existingEndsOn;
  const finalWeekdays = finalFrequency === "weekly"
    ? input.weekdays ?? (existingFrequency === "weekly" ? existingWeekdays : [])
    : [];

  if (finalFrequency !== "weekly" && (input.weekdays?.length ?? 0) > 0) {
    throw new PublicHttpError(
      400,
      "WEEKDAYS_REQUIRE_WEEKLY_FREQUENCY",
      "요일 선택은 주간 반복에서만 사용할 수 있습니다.",
    );
  }

  if (finalEndsOn && finalEndsOn < finalStartsOn) {
    throw new PublicHttpError(
      400,
      "INVALID_SERIES_RANGE",
      "종료일은 시작일보다 빠를 수 없습니다.",
    );
  }

  const scheduleChanged = Boolean(
    input.frequency !== undefined ||
      input.interval !== undefined ||
      input.weekdays !== undefined ||
      input.startsOn !== undefined ||
      Object.hasOwn(input, "endsOn") ||
      input.timeZone !== undefined,
  );
  const startsAt = scheduleChanged
    ? resolveSeriesStartsAt({
        frequency: finalFrequency,
        startsOn: finalStartsOn,
        endsOn: finalEndsOn,
        timeZone: finalTimeZone,
        weekdays: finalWeekdays,
      })
    : existing.startsAt;
  const rrule = scheduleChanged
    ? buildSeriesRrule(
        finalFrequency,
        finalEndsOn,
        finalTimeZone,
        finalInterval,
        finalWeekdays,
      )
    : existing.rrule;
  const refreshed = input.refreshTemplateFromTaskId
    ? await buildTemplateFromTask(
        userId,
        input.refreshTemplateFromTaskId,
        getDateKey(existing.startsAt, existing.timeZone),
      )
    : null;

  if (
    refreshed &&
    (refreshed.root.parentTaskId ||
      refreshed.root.seriesId !== seriesId ||
      refreshed.root.seriesOccurrenceAt === null)
  ) {
    throw new PublicHttpError(
      400,
      "INVALID_SERIES_TEMPLATE_SOURCE",
      "현재 반복 회차의 최상위 작업에서만 향후 반복 템플릿을 갱신할 수 있습니다.",
    );
  }

  await getDb().transaction(async (tx) => {
    await lockSeries(tx, seriesId);
    const [locked] = await tx
      .select()
      .from(taskSeries)
      .where(and(eq(taskSeries.id, seriesId), eq(taskSeries.userId, userId)))
      .limit(1);
    if (!locked) throw seriesNotFound();

    if (scheduleChanged) {
      const today = getDateKey(now, finalTimeZone);
      const roots = await listOpenSeriesRoots(tx, userId, seriesId);
      for (const root of roots) {
        if (!root.seriesOccurrenceAt) continue;
        const occurrenceDate =
          root.plannedOn ??
          getDateKey(root.seriesOccurrenceAt, existing.timeZone);
        if (occurrenceDate <= today) continue;
        if (await occurrenceHasTimeBlock(tx, userId, seriesId, root.seriesOccurrenceAt)) {
          await detachOccurrence(tx, userId, seriesId, root.seriesOccurrenceAt);
        } else {
          await tx.delete(tasks).where(eq(tasks.id, root.id));
        }
      }

      if (input.timeZone && input.timeZone !== existing.timeZone) {
        const remainingRoots = await listOpenSeriesRoots(
          tx,
          userId,
          seriesId,
        );
        for (const root of remainingRoots) {
          if (!root.seriesOccurrenceAt) continue;
          const occurrenceDate =
            root.plannedOn ??
            getDateKey(root.seriesOccurrenceAt, existing.timeZone);
          await tx
            .update(tasks)
            .set({
              seriesOccurrenceAt: zonedDateTimeToUtc(
                occurrenceDate,
                "09:00:00",
                finalTimeZone,
              ),
              updatedAt: now,
            })
            .where(
              and(
                eq(tasks.userId, userId),
                eq(tasks.seriesId, seriesId),
                eq(tasks.seriesOccurrenceAt, root.seriesOccurrenceAt),
              ),
            );
        }
      }
    }

    const [remainingRoot] = await listOpenSeriesRoots(tx, userId, seriesId);
    const active = input.isActive ?? locked.isActive;
    const nextOccurrenceAt = !active
      ? null
      : remainingRoot?.seriesOccurrenceAt
        ? getNextOccurrenceAfterOpenRoot(
            { rrule, startsAt, timeZone: finalTimeZone },
            remainingRoot,
          )
        : getNextSeriesOccurrence({
            rrule,
            startsAt,
            after: subMilliseconds(startsAt, 1),
          });

    await tx
      .update(taskSeries)
      .set({
        rrule,
        startsAt,
        timeZone: finalTimeZone,
        nextOccurrenceAt,
        generatedThrough: null,
        ...(refreshed
          ? {
              title: refreshed.template.title,
              taskTemplate: refreshed.template,
            }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: now,
      })
      .where(and(eq(taskSeries.id, seriesId), eq(taskSeries.userId, userId)));
  });

  const generation = await rolloverRecurringTasks(userId, now, seriesId);

  return {
    series: await getOwnedSeries(userId, seriesId),
    generation,
  };
}

export async function deactivateRecurringSeries(
  userId: string,
  seriesId: string,
) {
  return updateRecurringSeries(userId, seriesId, { isActive: false });
}

export async function stopRecurringSeriesInTransaction(
  tx: Transaction,
  userId: string,
  seriesIds: string[],
  now: Date,
) {
  const uniqueIds = [...new Set(seriesIds)].sort();
  if (uniqueIds.length === 0) return;
  // Share rollover's locks, in a stable order, so it cannot generate a new
  // occurrence between stopping the series and trashing its current root.
  for (const seriesId of uniqueIds) await lockSeries(tx, seriesId);
  await tx.update(taskSeries).set({
    isActive: false,
    nextOccurrenceAt: null,
    generatedThrough: null,
    updatedAt: now,
  }).where(and(eq(taskSeries.userId, userId), inArray(taskSeries.id, uniqueIds)));
}

export async function advanceRecurringSeries(
  userId: string,
  seriesId: string,
  completedOccurrenceAt: Date,
  now = new Date(),
) {
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    await lockSeries(tx, seriesId);
    const [series] = await tx
      .select()
      .from(taskSeries)
      .where(
        and(
          eq(taskSeries.id, seriesId),
          eq(taskSeries.userId, userId),
          eq(taskSeries.isActive, true),
        ),
      )
      .limit(1);
    if (!series) return { created: 0, nextOccurrenceAt: null };

    const openRoots = await listOpenSeriesRoots(tx, userId, seriesId);
    if (openRoots.length > 0) {
      return {
        created: 0,
        nextOccurrenceAt: openRoots[0].seriesOccurrenceAt
          ? getNextOccurrenceAfterOpenRoot(series, openRoots[0])
          : null,
      };
    }

    const today = getDateKey(now, series.timeZone);
    const todayStart = startOfZonedDay(today, series.timeZone);
    const after =
      completedOccurrenceAt >= todayStart
        ? completedOccurrenceAt
        : endOfZonedDay(today, series.timeZone);
    const occurrence = getNextSeriesOccurrence({
      rrule: series.rrule,
      startsAt: series.startsAt,
      after,
    });
    const created = occurrence
      ? await createOccurrence(tx, series, occurrence, syncWorkReminders, now)
      : null;
    const nextOccurrenceAt = occurrence
      ? getNextSeriesOccurrence({
          rrule: series.rrule,
          startsAt: series.startsAt,
          after: occurrence,
        })
      : null;

    await tx
      .update(taskSeries)
      .set({ nextOccurrenceAt, generatedThrough: null, updatedAt: now })
      .where(eq(taskSeries.id, seriesId));

    return { created: created ? 1 : 0, nextOccurrenceAt };
  });
}

export async function prepareRecurringOccurrenceReopen(
  tx: Transaction,
  userId: string,
  taskId: string,
  seriesId: string,
  occurrence: {
    plannedOn: string | null;
    seriesOccurrenceAt: Date;
  },
  syncWorkReminders: WorkReminderSync,
  now = new Date(),
) {
  await lockSeries(tx, seriesId);
  const [series] = await tx
    .select()
    .from(taskSeries)
    .where(
      and(
        eq(taskSeries.id, seriesId),
        eq(taskSeries.userId, userId),
      ),
    )
    .limit(1);
  if (!series) throw seriesNotFound();

  const openRoots = await listOpenSeriesRoots(tx, userId, seriesId);
  const today = getDateKey(now, series.timeZone);
  const removedDueTaskIds: string[] = [];
  for (const root of openRoots) {
    if (root.id === taskId || !root.seriesOccurrenceAt) continue;
    const plannedOn =
      root.plannedOn ??
      getDateKey(root.seriesOccurrenceAt, series.timeZone);
    if (
      plannedOn <= today ||
      await occurrenceHasTimeBlock(
        tx,
        userId,
        seriesId,
        root.seriesOccurrenceAt,
      )
    ) {
      await detachOccurrence(
        tx,
        userId,
        seriesId,
        root.seriesOccurrenceAt,
        now,
      );
    } else {
      const dueTasks = await tx.select({ id: tasks.id }).from(tasks).where(and(
        eq(tasks.userId, userId), eq(tasks.seriesId, seriesId),
        eq(tasks.seriesOccurrenceAt, root.seriesOccurrenceAt), isNotNull(tasks.dueOn),
      ));
      removedDueTaskIds.push(...dueTasks.map((task) => task.id));
      await tx
        .delete(tasks)
        .where(
          and(
            eq(tasks.id, root.id),
            eq(tasks.userId, userId),
            eq(tasks.seriesId, seriesId),
          ),
        );
    }
  }
  if (removedDueTaskIds.length > 0) await syncWorkReminders("task_due", removedDueTaskIds, now);

  const nextOccurrenceAt = series.isActive
    ? getNextOccurrenceAfterOpenRoot(series, occurrence)
    : null;
  await tx
    .update(taskSeries)
    .set({ nextOccurrenceAt, generatedThrough: null, updatedAt: now })
    .where(
      and(
        eq(taskSeries.id, seriesId),
        eq(taskSeries.userId, userId),
      ),
    );
}

export async function rolloverRecurringTasks(
  userId: string,
  now = new Date(),
  onlySeriesId?: string,
) {
  const conditions = [
    eq(taskSeries.userId, userId),
  ];
  if (onlySeriesId) conditions.push(eq(taskSeries.id, onlySeriesId));

  // Read schedule state and open roots in one snapshot. Historical tasks and
  // potentially large templates are only needed once a series needs repair.
  const rows = await getDb()
    .select({
      series: {
        id: taskSeries.id,
        rrule: taskSeries.rrule,
        startsAt: taskSeries.startsAt,
        timeZone: taskSeries.timeZone,
        isActive: taskSeries.isActive,
        nextOccurrenceAt: taskSeries.nextOccurrenceAt,
        generatedThrough: taskSeries.generatedThrough,
      },
      root: {
        id: tasks.id,
        plannedOn: tasks.plannedOn,
        seriesOccurrenceAt: tasks.seriesOccurrenceAt,
      },
    })
    .from(taskSeries)
    .leftJoin(tasks, and(
      eq(tasks.seriesId, taskSeries.id),
      eq(tasks.userId, userId),
      isNull(tasks.parentTaskId),
      isNull(tasks.deletedAt),
      notInArray(tasks.status, closedStatuses),
    ))
    .where(and(...conditions))
    .orderBy(asc(taskSeries.createdAt));
  const seriesById = new Map<string, {
    series: (typeof rows)[number]["series"];
    roots: Array<NonNullable<(typeof rows)[number]["root"]>>;
  }>();
  for (const { series, root } of rows) {
    let entry = seriesById.get(series.id);
    if (!entry) {
      entry = { series, roots: [] };
      seriesById.set(series.id, entry);
    }
    if (root) entry.roots.push(root);
  }

  const result = {
    series: seriesById.size,
    created: 0,
    skipped: 0,
    deleted: 0,
    detached: 0,
  };

  for (const { series: candidate, roots: candidateRoots } of seriesById.values()) {
    if (!seriesNeedsRollover(candidate, candidateRoots, now)) continue;

    const changes = await withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
      await lockSeries(tx, candidate.id);
      const [series] = await tx
        .select()
        .from(taskSeries)
        .where(
          and(
            eq(taskSeries.id, candidate.id),
            eq(taskSeries.userId, userId),
          ),
        )
        .limit(1);
      if (!series) {
        return { created: 0, skipped: 0, deleted: 0, detached: 0 };
      }

      const today = getDateKey(now, series.timeZone);
      let roots = await listOpenSeriesRoots(tx, userId, series.id);
      // Another request may have prepared this series while we waited for its
      // lock. All decisions that can mutate data use this fresh state.
      if (!seriesNeedsRollover(series, roots, now)) {
        return { created: 0, skipped: 0, deleted: 0, detached: 0 };
      }
      const pastOrToday = roots.filter(
        (root) =>
          root.seriesOccurrenceAt &&
          getDateKey(root.seriesOccurrenceAt, series.timeZone) <= today,
      );
      const keep = pastOrToday.at(-1) ?? roots[0];
      let skipped = 0;
      let deleted = 0;
      let detached = 0;

      for (const root of roots) {
        if (root.id === keep?.id || !root.seriesOccurrenceAt) continue;
        const occurrenceDate = getDateKey(
          root.seriesOccurrenceAt,
          series.timeZone,
        );
        if (occurrenceDate < today) {
          skipped += await skipOccurrence(
            tx,
            userId,
            series.id,
            root.seriesOccurrenceAt,
            now,
          );
        } else if (
          await occurrenceHasTimeBlock(
            tx,
            userId,
            series.id,
            root.seriesOccurrenceAt,
          )
        ) {
          await detachOccurrence(
            tx,
            userId,
            series.id,
            root.seriesOccurrenceAt,
          );
          detached += 1;
        } else {
          await tx.delete(tasks).where(eq(tasks.id, root.id));
          deleted += 1;
        }
      }

      roots = keep ? [keep] : [];
      if (!series.isActive) {
        await updateSeriesProgress(tx, series, null, now);
        return { created: 0, skipped, deleted, detached };
      }
      const keepOccurrenceOn = keep?.seriesOccurrenceAt
        ? getDateKey(keep.seriesOccurrenceAt, series.timeZone)
        : null;
      const carriedOver = Boolean(keepOccurrenceOn && keepOccurrenceOn < today);
      if (keep?.seriesOccurrenceAt && carriedOver && keep.plannedOn !== today) {
        await carryOccurrence(
          tx,
          userId,
          series.id,
          keep.seriesOccurrenceAt,
          today,
          now,
        );
      }

      if (roots[0]?.seriesOccurrenceAt) {
        const currentRoot = carriedOver
          ? { ...roots[0], plannedOn: today }
          : roots[0];
        const nextOccurrenceAt = getNextOccurrenceAfterOpenRoot(
          series,
          currentRoot,
        );
        await updateSeriesProgress(tx, series, nextOccurrenceAt, now);
        return { created: 0, skipped, deleted, detached };
      }

      const todayStart = startOfZonedDay(today, series.timeZone);
      let occurrence = getNextSeriesOccurrence({
        rrule: series.rrule,
        startsAt: series.startsAt,
        after: subMilliseconds(todayStart, 1),
      });
      let created = 0;

      for (let attempt = 0; occurrence && attempt < 16; attempt += 1) {
        const root = await createOccurrence(tx, series, occurrence, syncWorkReminders, now);
        if (root) {
          created = 1;
          break;
        }
        occurrence = getNextSeriesOccurrence({
          rrule: series.rrule,
          startsAt: series.startsAt,
          after: occurrence,
        });
      }

      const nextOccurrenceAt = occurrence
        ? getNextSeriesOccurrence({
            rrule: series.rrule,
            startsAt: series.startsAt,
            after: occurrence,
          })
        : null;
      await updateSeriesProgress(tx, series, nextOccurrenceAt, now);

      return { created, skipped, deleted, detached };
    });

    result.created += changes.created;
    result.skipped += changes.skipped;
    result.deleted += changes.deleted;
    result.detached += changes.detached;
  }

  return result;
}

function seriesNeedsRollover(
  series: Pick<SeriesRow,
    "rrule" | "startsAt" | "timeZone" | "isActive" | "nextOccurrenceAt" | "generatedThrough"
  >,
  roots: ReadonlyArray<{ plannedOn: string | null; seriesOccurrenceAt: Date | null }>,
  now: Date,
) {
  if (roots.length > 1) return true;
  if (!series.isActive) {
    return series.nextOccurrenceAt !== null || series.generatedThrough !== null;
  }

  const today = getDateKey(now, series.timeZone);
  const root = roots[0];
  if (!root?.seriesOccurrenceAt) {
    // A null next-occurrence pointer alone does not mean a series is finished:
    // manual deletion or older data may have left a live series without a root.
    return series.nextOccurrenceAt !== null || series.generatedThrough !== null ||
      getNextSeriesOccurrence({
        rrule: series.rrule,
        startsAt: series.startsAt,
        after: subMilliseconds(startOfZonedDay(today, series.timeZone), 1),
      }) !== null;
  }

  if (
    getDateKey(root.seriesOccurrenceAt, series.timeZone) < today &&
    root.plannedOn !== today
  ) return true;

  const nextOccurrenceAt = getNextOccurrenceAfterOpenRoot(series, root);
  return series.generatedThrough !== null ||
    series.nextOccurrenceAt?.getTime() !== nextOccurrenceAt?.getTime();
}

async function updateSeriesProgress(
  tx: Transaction,
  series: SeriesRow,
  nextOccurrenceAt: Date | null,
  now: Date,
) {
  if (
    series.generatedThrough === null &&
    series.nextOccurrenceAt?.getTime() === nextOccurrenceAt?.getTime()
  ) return;

  await tx
    .update(taskSeries)
    .set({ nextOccurrenceAt, generatedThrough: null, updatedAt: now })
    .where(eq(taskSeries.id, series.id));
}

export async function removeTodayRecurringCarryovers(
  userId: string,
  timeZone: string,
  now = new Date(),
) {
  const today = getDateKey(now, timeZone);
  const seriesRows = await getDb()
    .select({ id: taskSeries.id })
    .from(taskSeries)
    .where(eq(taskSeries.userId, userId))
    .orderBy(asc(taskSeries.createdAt));
  const result = {
    removedTaskIds: [] as string[],
    removedCount: 0,
    createdCount: 0,
  };

  for (const candidate of seriesRows) {
    const timeBlockIds = await listTodayCarryoverTimeBlockIds(
      userId,
      candidate.id,
      today,
      timeZone,
    );
    for (const timeBlockId of timeBlockIds) {
      await deleteTimeBlock(userId, timeBlockId);
    }

    const changes = await withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
      await lockSeries(tx, candidate.id);
      const [series] = await tx
        .select()
        .from(taskSeries)
        .where(
          and(
            eq(taskSeries.id, candidate.id),
            eq(taskSeries.userId, userId),
          ),
        )
        .limit(1);
      if (!series) return { removedTaskIds: [] as string[], created: 0 };

      const roots = await listOpenSeriesRoots(tx, userId, series.id);
      const carriedRoots = roots.filter((root) =>
        isTodayRecurringCarryover(root, today, timeZone),
      );
      if (carriedRoots.length === 0) {
        return { removedTaskIds: [] as string[], created: 0 };
      }

      for (const root of carriedRoots) {
        await skipOccurrence(
          tx,
          userId,
          series.id,
          root.seriesOccurrenceAt!,
          now,
        );
      }

      const remainingRoots = await listOpenSeriesRoots(tx, userId, series.id);
      let nextOccurrenceAt: Date | null = null;
      let created = 0;

      if (series.isActive && remainingRoots[0]?.seriesOccurrenceAt) {
        nextOccurrenceAt = getNextOccurrenceAfterOpenRoot(
          series,
          remainingRoots[0],
        );
      } else if (series.isActive) {
        const seriesToday = getDateKey(now, series.timeZone);
        let occurrence = getNextSeriesOccurrence({
          rrule: series.rrule,
          startsAt: series.startsAt,
          after: endOfZonedDay(seriesToday, series.timeZone),
        });
        let createdOccurrence: Date | null = null;

        while (occurrence) {
          const rootId = await createOccurrence(tx, series, occurrence, syncWorkReminders, now);
          if (rootId) {
            created = 1;
            createdOccurrence = occurrence;
            break;
          }
          occurrence = getNextSeriesOccurrence({
            rrule: series.rrule,
            startsAt: series.startsAt,
            after: occurrence,
          });
        }

        nextOccurrenceAt = createdOccurrence
          ? getNextSeriesOccurrence({
              rrule: series.rrule,
              startsAt: series.startsAt,
              after: createdOccurrence,
            })
          : null;

        if (!createdOccurrence) {
          const seriesTodayStart = startOfZonedDay(
            seriesToday,
            series.timeZone,
          );
          const currentOccurrence = getNextSeriesOccurrence({
            rrule: series.rrule,
            startsAt: series.startsAt,
            after: subMilliseconds(seriesTodayStart, 1),
          });
          if (
            currentOccurrence &&
            getDateKey(currentOccurrence, series.timeZone) === seriesToday
          ) {
            const rootId = await createOccurrence(
              tx,
              series,
              currentOccurrence,
              async () => undefined,
              now,
            );
            if (rootId) {
              await skipOccurrence(
                tx,
                userId,
                series.id,
                currentOccurrence,
                now,
              );
            }
          }
        }
      }

      await tx
        .update(taskSeries)
        .set({
          nextOccurrenceAt,
          generatedThrough: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(taskSeries.id, series.id),
            eq(taskSeries.userId, userId),
          ),
        );

      return {
        removedTaskIds: carriedRoots.map((root) => root.id),
        created,
      };
    });

    result.removedTaskIds.push(...changes.removedTaskIds);
    result.removedCount += changes.removedTaskIds.length;
    result.createdCount += changes.created;
  }

  return result;
}

async function listTodayCarryoverTimeBlockIds(
  userId: string,
  seriesId: string,
  today: string,
  timeZone: string,
) {
  const roots = await listOpenSeriesRoots(
    getDb() as Transaction,
    userId,
    seriesId,
  );
  const occurrences = roots
    .filter((root) => isTodayRecurringCarryover(root, today, timeZone))
    .map((root) => root.seriesOccurrenceAt)
    .filter((occurrence): occurrence is Date => occurrence !== null);
  if (occurrences.length === 0) return [];

  const rows = await getDb()
    .selectDistinct({ id: timeBlocks.id })
    .from(timeBlocks)
    .innerJoin(tasks, eq(timeBlocks.taskId, tasks.id))
    .where(
      and(
        eq(timeBlocks.userId, userId),
        eq(tasks.userId, userId),
        eq(tasks.seriesId, seriesId),
        inArray(tasks.seriesOccurrenceAt, occurrences),
      ),
    );
  return rows.map((row) => row.id);
}

function isTodayRecurringCarryover(
  root: Awaited<ReturnType<typeof listOpenSeriesRoots>>[number],
  today: string,
  timeZone: string,
) {
  return Boolean(
    root.status !== "inbox" &&
      root.plannedOn === today &&
      root.seriesOccurrenceAt &&
      getDateKey(root.seriesOccurrenceAt, timeZone) < today,
  );
}

export const generateRecurringTasks = rolloverRecurringTasks;

function getNextOccurrenceAfterOpenRoot(
  series: Pick<SeriesRow, "rrule" | "startsAt" | "timeZone">,
  root: { plannedOn: string | null; seriesOccurrenceAt: Date | null },
) {
  if (!root.seriesOccurrenceAt) return null;
  const occurrenceOn = getDateKey(root.seriesOccurrenceAt, series.timeZone);
  const after = root.plannedOn && root.plannedOn > occurrenceOn
    ? endOfZonedDay(root.plannedOn, series.timeZone)
    : root.seriesOccurrenceAt;
  return getNextSeriesOccurrence({
    rrule: series.rrule,
    startsAt: series.startsAt,
    after,
  });
}

function endOfZonedDay(dateKey: string, timeZone: string) {
  const nextDateKey = format(addDays(parseISO(dateKey), 1), "yyyy-MM-dd");
  return subMilliseconds(startOfZonedDay(nextDateKey, timeZone), 1);
}

function resolveSeriesStartsAt(input: {
  frequency: "daily" | "weekly" | "monthly";
  startsOn: string;
  endsOn: string | null | undefined;
  timeZone: string;
  weekdays: Parameters<typeof buildSeriesRrule>[4];
}) {
  const requestedStartsAt = zonedDateTimeToUtc(
    input.startsOn,
    "09:00:00",
    input.timeZone,
  );
  const firstOccurrenceRule = buildSeriesRrule(
    input.frequency,
    input.endsOn,
    input.timeZone,
    1,
    input.weekdays,
  );
  const startsAt = getNextSeriesOccurrence({
    rrule: firstOccurrenceRule,
    startsAt: requestedStartsAt,
    after: subMilliseconds(requestedStartsAt, 1),
  });
  if (!startsAt) {
    throw new PublicHttpError(
      400,
      "NO_SERIES_OCCURRENCE_IN_RANGE",
      "선택한 기간 안에 반복 회차가 없습니다. 시작일·종료일·요일을 확인해주세요.",
    );
  }
  return startsAt;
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
      results.push({
        userId: owner.userId,
        ...(await rolloverRecurringTasks(owner.userId, now)),
      });
    } catch {
      results.push({ userId: owner.userId, error: true });
    }
  }
  return results;
}

export async function cleanupRecurringTaskCopies(input: {
  apply: boolean;
  userId?: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const conditions = input.userId
    ? [eq(taskSeries.userId, input.userId)]
    : [];
  const seriesRows = await getDb()
    .select()
    .from(taskSeries)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(taskSeries.userId), asc(taskSeries.createdAt));
  const report = {
    mode: input.apply ? "apply" as const : "dry-run" as const,
    series: seriesRows.length,
    kept: 0,
    skipped: 0,
    deleted: 0,
    detached: 0,
    linkedSources: 0,
  };

  for (const series of seriesRows) {
    const roots = await getDb()
      .select({
        id: tasks.id,
        plannedOn: tasks.plannedOn,
        seriesOccurrenceAt: tasks.seriesOccurrenceAt,
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, series.userId),
          eq(tasks.seriesId, series.id),
          isNull(tasks.parentTaskId),
          isNull(tasks.deletedAt),
          notInArray(tasks.status, closedStatuses),
        ),
      )
      .orderBy(asc(tasks.seriesOccurrenceAt), asc(tasks.createdAt));
    if (roots.length === 0) continue;

    const today = getDateKey(now, series.timeZone);
    const pastOrToday = roots.filter(
      (root) =>
        root.seriesOccurrenceAt &&
        getDateKey(root.seriesOccurrenceAt, series.timeZone) <= today,
    );
    const keep = pastOrToday.at(-1) ?? roots[0];
    if (!keep.seriesOccurrenceAt) continue;
    const keepOccurrenceAt = keep.seriesOccurrenceAt;
    report.kept += 1;

    const keepHasTimeBlock = await occurrenceHasTimeBlock(
      getDb() as Transaction,
      series.userId,
      series.id,
      keepOccurrenceAt,
    );
    const sourceCandidates = keepHasTimeBlock
      ? []
      : await findExactUnlinkedSources(series, {
          ...keep,
          seriesOccurrenceAt: keepOccurrenceAt,
        });
    const source = sourceCandidates.length === 1 ? sourceCandidates[0] : null;
    if (source) report.linkedSources += 1;

    for (const root of roots) {
      if (root.id === keep.id || !root.seriesOccurrenceAt) continue;
      const occurrenceDate = getDateKey(
        root.seriesOccurrenceAt,
        series.timeZone,
      );
      if (occurrenceDate < today) {
        report.skipped += 1;
      } else if (
        await occurrenceHasTimeBlock(
          getDb() as Transaction,
          series.userId,
          series.id,
          root.seriesOccurrenceAt,
        )
      ) {
        report.detached += 1;
      } else {
        report.deleted += 1;
      }
    }

    if (!input.apply) continue;
    await getDb().transaction(async (tx) => {
      await lockSeries(tx, series.id);
      if (source) {
        await tx.delete(tasks).where(eq(tasks.id, keep.id));
        await tx
          .update(tasks)
          .set({
            seriesId: series.id,
            seriesOccurrenceAt: keepOccurrenceAt,
            updatedAt: now,
          })
          .where(
            and(
              eq(tasks.userId, series.userId),
              inArray(tasks.id, source.taskIds),
              isNull(tasks.seriesId),
            ),
          );
        await tx
          .update(tasks)
          .set({
            plannedOn: getDateKey(keepOccurrenceAt, series.timeZone),
            updatedAt: now,
          })
          .where(eq(tasks.id, source.root.id));
      }

      for (const root of roots) {
        if (root.id === keep.id || !root.seriesOccurrenceAt) continue;
        const occurrenceDate = getDateKey(
          root.seriesOccurrenceAt,
          series.timeZone,
        );
        if (occurrenceDate < today) {
          await skipOccurrence(
            tx,
            series.userId,
            series.id,
            root.seriesOccurrenceAt,
            now,
          );
        } else if (
          await occurrenceHasTimeBlock(
            tx,
            series.userId,
            series.id,
            root.seriesOccurrenceAt,
          )
        ) {
          await detachOccurrence(
            tx,
            series.userId,
            series.id,
            root.seriesOccurrenceAt,
          );
        } else {
          await tx.delete(tasks).where(eq(tasks.id, root.id));
        }
      }
    });
  }

  if (input.apply) {
    const owners = [...new Set(seriesRows.map((series) => series.userId))];
    for (const userId of owners) await rolloverRecurringTasks(userId, now);
  }
  return report;
}

async function getOwnedSeries(userId: string, seriesId: string) {
  const [series] = await getDb()
    .select()
    .from(taskSeries)
    .where(and(eq(taskSeries.id, seriesId), eq(taskSeries.userId, userId)))
    .limit(1);
  if (!series) throw seriesNotFound();
  return series;
}

async function buildTemplateFromTask(
  userId: string,
  rootTaskId: string,
  fallbackDateKey: string,
) {
  const rows = await getDb()
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
  const root = rows.find((task) => task.id === rootTaskId);
  if (!root) {
    throw new PublicHttpError(404, "TASK_NOT_FOUND", "작업을 찾을 수 없습니다.");
  }

  const children = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.parentTaskId) continue;
    children.set(row.parentTaskId, [
      ...(children.get(row.parentTaskId) ?? []),
      row,
    ]);
  }

  const taskIds: string[] = [];
  const collect = (task: typeof root) => {
    taskIds.push(task.id);
    for (const child of children.get(task.id) ?? []) collect(child);
  };
  collect(root);

  const tagRows =
    taskIds.length > 0
      ? await getDb()
          .select({ taskId: taskTags.taskId, tagId: taskTags.tagId })
          .from(taskTags)
          .where(inArray(taskTags.taskId, taskIds))
      : [];
  const tagIdsByTask = new Map<string, string[]>();
  for (const row of tagRows) {
    tagIdsByTask.set(row.taskId, [
      ...(tagIdsByTask.get(row.taskId) ?? []),
      row.tagId,
    ]);
  }

  const baseDateKey = root.plannedOn ?? fallbackDateKey;
  const toNode = (task: typeof root): TaskSeriesTemplateNode => {
    const status =
      task.status === "inbox" ||
      task.status === "active" ||
      task.status === "waiting" ||
      task.status === "someday"
        ? task.status
        : "active";
    return {
      title: task.title,
      notes: task.notes,
      status: status === "waiting" && !task.waitingFor?.trim() ? "active" : status,
      areaId: task.areaId,
      projectId: task.projectId,
      tagIds: [...(tagIdsByTask.get(task.id) ?? [])].sort(),
      priority: task.priority,
      durationMinutes: task.durationMinutes,
      waitingFor: task.waitingFor,
      dueOffsetDays: task.dueOn
        ? differenceInCalendarDays(parseISO(task.dueOn), parseISO(baseDateKey))
        : null,
      children: (children.get(task.id) ?? []).map(toNode),
    };
  };

  return { root, taskIds, template: toNode(root) };
}

function normalizeTemplate(series: SeriesRow): TaskSeriesTemplateNode {
  const value = series.taskTemplate as Record<string, unknown>;
  if (
    typeof value.title === "string" &&
    Array.isArray(value.children) &&
    Array.isArray(value.tagIds)
  ) {
    return value as TaskSeriesTemplateNode;
  }
  const rawStatus = value.status;
  const status =
    rawStatus === "inbox" ||
    rawStatus === "active" ||
    rawStatus === "waiting" ||
    rawStatus === "someday"
      ? rawStatus
      : "active";
  return {
    title: series.title,
    notes: typeof value.notes === "string" ? value.notes : null,
    status,
    areaId: typeof value.areaId === "string" ? value.areaId : null,
    projectId: typeof value.projectId === "string" ? value.projectId : null,
    tagIds: [],
    priority: typeof value.priority === "number" ? value.priority : 0,
    durationMinutes:
      typeof value.durationMinutes === "number"
        ? value.durationMinutes
        : null,
    waitingFor:
      typeof value.waitingFor === "string" ? value.waitingFor : null,
    dueOffsetDays: null,
    children: [],
  };
}

async function findExactUnlinkedSources(
  series: SeriesRow,
  keep: {
    id: string;
    plannedOn: string | null;
    seriesOccurrenceAt: Date;
  },
) {
  const occurrenceDate = getDateKey(keep.seriesOccurrenceAt, series.timeZone);
  const candidates = await getDb()
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, series.userId),
        eq(tasks.title, series.title),
        eq(tasks.plannedOn, keep.plannedOn ?? occurrenceDate),
        isNull(tasks.parentTaskId),
        isNull(tasks.seriesId),
        isNull(tasks.deletedAt),
        notInArray(tasks.status, closedStatuses),
      ),
    );
  const expected = canonicalTemplate(normalizeTemplate(series));
  const matches = [];
  for (const candidate of candidates) {
    const source = await buildTemplateFromTask(
      series.userId,
      candidate.id,
      occurrenceDate,
    );
    if (canonicalTemplate(source.template) === expected) matches.push(source);
  }
  return matches;
}

function canonicalTemplate(template: TaskSeriesTemplateNode): string {
  return JSON.stringify({
    ...template,
    tagIds: [...template.tagIds].sort(),
    children: template.children.map((child) =>
      JSON.parse(canonicalTemplate(child)) as TaskSeriesTemplateNode,
    ),
  });
}

async function createOccurrence(
  tx: Transaction,
  series: SeriesRow,
  occurrence: Date,
  syncWorkReminders: WorkReminderSync,
  now: Date,
) {
  const template = await sanitizeTemplateReferences(
    tx,
    series.userId,
    normalizeTemplate(series),
  );
  const plannedOn = getDateKey(occurrence, series.timeZone);
  const dueTaskIds: string[] = [];

  const insertNode = async (
    node: TaskSeriesTemplateNode,
    parentTaskId: string | null,
    position: number,
  ): Promise<string | null> => {
    const rows = await tx
      .insert(tasks)
      .values({
        userId: series.userId,
        seriesId: series.id,
        seriesOccurrenceAt: occurrence,
        parentTaskId,
        title: node.title,
        notes: node.notes,
        status: node.status,
        priority: node.priority,
        durationMinutes: node.durationMinutes,
        areaId: node.areaId,
        projectId: node.projectId,
        waitingFor: node.waitingFor,
        plannedOn: parentTaskId ? null : plannedOn,
        dueOn: dateFromOffset(plannedOn, node.dueOffsetDays),
        position,
      })
      .onConflictDoNothing()
      .returning({ id: tasks.id });
    const task = rows[0];
    if (!task) return null;
    if (node.dueOffsetDays !== null) dueTaskIds.push(task.id);

    if (node.tagIds.length > 0) {
      await tx
        .insert(taskTags)
        .values(node.tagIds.map((tagId) => ({ taskId: task.id, tagId })))
        .onConflictDoNothing();
    }
    for (const [childPosition, child] of node.children.entries()) {
      await insertNode(child, task.id, childPosition);
    }
    return task.id;
  };

  const root = await insertNode(template, null, 0);
  if (dueTaskIds.length > 0) await syncWorkReminders("task_due", dueTaskIds, now);
  return root;
}

async function sanitizeTemplateReferences(
  tx: Transaction,
  userId: string,
  template: TaskSeriesTemplateNode,
) {
  const areaIds = new Set<string>();
  const projectIds = new Set<string>();
  const tagIds = new Set<string>();
  const collect = (node: TaskSeriesTemplateNode) => {
    if (node.areaId) areaIds.add(node.areaId);
    if (node.projectId) projectIds.add(node.projectId);
    for (const tagId of node.tagIds) tagIds.add(tagId);
    for (const child of node.children) collect(child);
  };
  collect(template);

  const ownedAreaIds =
    areaIds.size > 0
      ? new Set(
          (
            await tx
              .select({ id: areas.id })
              .from(areas)
              .where(
                and(
                  eq(areas.userId, userId),
                  inArray(areas.id, [...areaIds]),
                ),
              )
          ).map((area) => area.id),
        )
      : new Set<string>();
  const ownedProjectIds =
    projectIds.size > 0
      ? new Set(
          (
            await tx
              .select({ id: projects.id })
              .from(projects)
              .where(
                and(
                  eq(projects.userId, userId),
                  inArray(projects.id, [...projectIds]),
                ),
              )
          ).map((project) => project.id),
        )
      : new Set<string>();
  const ownedTagIds =
    tagIds.size > 0
      ? new Set(
          (
            await tx
              .select({ id: tags.id })
              .from(tags)
              .where(
                and(
                  eq(tags.userId, userId),
                  inArray(tags.id, [...tagIds]),
                ),
              )
          ).map((tag) => tag.id),
        )
      : new Set<string>();

  const sanitize = (node: TaskSeriesTemplateNode): TaskSeriesTemplateNode => ({
    ...node,
    areaId: node.areaId && ownedAreaIds.has(node.areaId) ? node.areaId : null,
    projectId:
      node.projectId && ownedProjectIds.has(node.projectId)
        ? node.projectId
        : null,
    tagIds: node.tagIds.filter((tagId) => ownedTagIds.has(tagId)),
    children: node.children.map(sanitize),
  });
  return sanitize(template);
}

async function listOpenSeriesRoots(
  tx: Transaction,
  userId: string,
  seriesId: string,
) {
  return tx
    .select({
      id: tasks.id,
      status: tasks.status,
      plannedOn: tasks.plannedOn,
      seriesOccurrenceAt: tasks.seriesOccurrenceAt,
    })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.seriesId, seriesId),
        isNull(tasks.parentTaskId),
        isNull(tasks.deletedAt),
        notInArray(tasks.status, closedStatuses),
      ),
    )
    .orderBy(asc(tasks.seriesOccurrenceAt), asc(tasks.createdAt));
}

async function occurrenceHasTimeBlock(
  tx: Transaction,
  userId: string,
  seriesId: string,
  occurrence: Date,
) {
  const occurrenceTasks = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.seriesId, seriesId),
        eq(tasks.seriesOccurrenceAt, occurrence),
      ),
    );
  if (occurrenceTasks.length === 0) return false;
  const [block] = await tx
    .select({ id: timeBlocks.id })
    .from(timeBlocks)
    .where(
      and(
        eq(timeBlocks.userId, userId),
        inArray(
          timeBlocks.taskId,
          occurrenceTasks.map((task) => task.id),
        ),
      ),
    )
    .limit(1);
  return Boolean(block);
}

async function skipOccurrence(
  tx: Transaction,
  userId: string,
  seriesId: string,
  occurrence: Date,
  now: Date,
) {
  const rows = await tx
    .update(tasks)
    .set({
      status: "skipped",
      completedAt: null,
      canceledAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.seriesId, seriesId),
        eq(tasks.seriesOccurrenceAt, occurrence),
        notInArray(tasks.status, closedStatuses),
      ),
    )
    .returning({ id: tasks.id });
  return rows.length > 0 ? 1 : 0;
}

async function carryOccurrence(
  tx: Transaction,
  userId: string,
  seriesId: string,
  occurrence: Date,
  plannedOn: string,
  now: Date,
) {
  await tx
    .update(tasks)
    .set({ plannedOn, updatedAt: now })
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.seriesId, seriesId),
        eq(tasks.seriesOccurrenceAt, occurrence),
        isNull(tasks.parentTaskId),
        isNull(tasks.deletedAt),
        notInArray(tasks.status, closedStatuses),
      ),
    );
}

async function detachOccurrence(
  tx: Transaction,
  userId: string,
  seriesId: string,
  occurrence: Date,
  now = new Date(),
) {
  await tx
    .update(tasks)
    .set({
      seriesId: null,
      seriesOccurrenceAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.seriesId, seriesId),
        eq(tasks.seriesOccurrenceAt, occurrence),
      ),
    );
}

async function lockSeries(tx: Transaction, seriesId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${seriesId}))`,
  );
}

function dateFromOffset(
  occurrenceDateKey: string,
  dueOffsetDays: number | null,
) {
  return dueOffsetDays === null
    ? null
    : format(addDays(parseISO(occurrenceDateKey), dueOffsetDays), "yyyy-MM-dd");
}

function seriesNotFound() {
  return new PublicHttpError(
    404,
    "TASK_SERIES_NOT_FOUND",
    "반복 작업을 찾을 수 없습니다.",
  );
}
