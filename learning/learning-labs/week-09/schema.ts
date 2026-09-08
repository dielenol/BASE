import { sql } from "drizzle-orm";
import {
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

export const workshopUsers = pgTable("workshop_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});
export const workshopLessons = pgTable("workshop_lessons", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
});
export const workshopProgress = pgTable(
  "workshop_progress",
  {
    userId: text("user_id")
      .notNull()
      .references(() => workshopUsers.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => workshopLessons.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.lessonId] }),
    check(
      "workshop_progress_status",
      sql`${table.status} in ('started', 'completed')`,
    ),
  ],
);
export const workshopSessions = pgTable(
  "workshop_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => workshopUsers.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => workshopLessons.id, { onDelete: "restrict" }),
    minutes: integer("minutes").notNull(),
    // Week 9 change: add note: text("note"), here after the first migration.
  },
  (table) => [
    check("workshop_session_minutes", sql`${table.minutes} between 1 and 600`),
  ],
);

export const workshopAssignments = pgTable(
  "workshop_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => workshopUsers.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => workshopLessons.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("assigned"),
  },
  (table) => [
    check(
      "workshop_assignment_status",
      sql`${table.status} in ('assigned', 'submitted')`,
    ),
  ],
);
export const workshopSubmissions = pgTable(
  "workshop_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => workshopUsers.id, { onDelete: "cascade" }),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => workshopAssignments.id, { onDelete: "cascade" }),
    requestKey: uuid("request_key").notNull(),
    answer: text("answer").notNull(),
  },
  (table) => [
    unique("workshop_submission_request_unique").on(
      table.userId,
      table.assignmentId,
      table.requestKey,
    ),
  ],
);
