import { z } from "zod";
import { clockAt, DEFAULT_TIME_ZONE, localTimestamp } from "../lib/clock.ts";
import { validDesk } from "../lib/deskFormat.ts";
import {
  occurrences,
  summarize,
  type Occurrence,
  type Routine,
  type RoutineData,
} from "../lib/flexible.ts";
import { addDays } from "../lib/planner.ts";
import { hhmm, isPlannerDate, plannerId } from "../lib/plannerRead.ts";
import type { Stored } from "./storage.ts";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isPlannerDate);
const id = z.string().regex(/^[a-zA-Z0-9_-]{22}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const count = z.int().min(1).max(31);
const minutes = z.int().min(1).max(1440);
const interval = z.int().min(0).max(31);
const title = (length: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(length)
    .refine((value) => !/\p{Cc}/u.test(value), "Use one line of text.");
const subtype = title(60);

export const routineQuery = z.strictObject({
  date: date
    .describe("Date inside the desired period. Defaults to today.")
    .optional(),
  routineId: id.describe("Limit results to one definition.").optional(),
  historyDays: z
    .int()
    .min(0)
    .max(90)
    .describe(
      "Look back this many days for previous periods and carry-over, default 7.",
    )
    .optional(),
  offset: z
    .int()
    .min(0)
    .describe("Use nextOffset from the last result.")
    .optional(),
});

const definition = z.strictObject({
  title: title(100),
  category: title(100).describe("An existing category or General."),
  period: z.enum(["daily", "weekly", "monthly"]),
  since: date.describe("First day. Keep the original value on edit."),
  count,
  minutes,
  minimum: minutes.optional(),
  preferred: minutes.optional(),
  time: time.describe("Preferred local start, HH:mm.").optional(),
  days: z
    .array(z.int().min(0).max(6))
    .max(7)
    .describe("Preferred days, Monday = 0.")
    .optional(),
  priority: z.enum(["high", "normal", "low"]),
  strategy: z.enum(["front", "even", "flexible"]),
  carry: z.boolean().describe("Keep outstanding after the period ends."),
  subtypes: z
    .array(z.strictObject({ name: subtype, count }))
    .max(31)
    .optional(),
  sequence: z.array(subtype).max(31).optional(),
  spacing: interval.describe("Preferred days between occurrences.").optional(),
  recovery: interval
    .describe("Preferred days between repeats of the same subtype.")
    .optional(),
});

const target = {
  id: id.describe("Occurrence ID from get_flexible_routines."),
  date: date.describe("A date in its original period, e.g. its first day."),
};
export const routineCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"),
    routine: definition,
    plan: z.boolean().optional(),
  }),
  z.strictObject({
    action: z.literal("edit"),
    routineId: id,
    routine: definition.describe(
      "Full replacement starting next period, or on the original start date for future routines.",
    ),
  }),
  z.strictObject({
    action: z.literal("pause"),
    routineId: id,
    date: date.describe("Last active day, inclusive."),
  }),
  z.strictObject({
    action: z.literal("plan"),
    date,
    routineId: id,
    occurrenceId: id.optional(),
    occurrenceDate: date
      .describe("Original period when finding time for an older occurrence.")
      .optional(),
    rebalance: z
      .boolean()
      .describe("Also reconsider existing routine slots.")
      .optional(),
  }),
  z.strictObject({
    action: z.literal("miss"),
    ...target,
    rebalance: z.boolean().optional(),
  }),
  z.strictObject({
    action: z.enum(["complete", "skip", "unschedule", "reopen"]),
    ...target,
  }),
  z.strictObject({
    action: z.literal("move"),
    ...target,
    toDate: date,
    start: time,
    end: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/),
  }),
]);
export type RoutineCommand = z.infer<typeof routineCommand>;

// Keep source IDs, free-form notes and external calendar metadata out of both
// MCP response formats. A block's planner ID is distinct from the obligation.
function publicOccurrence(row: Occurrence) {
  const { block, completed, record } = row;
  return {
    id: plannerId(row),
    first: row.first,
    last: row.last,
    subtype: row.subtype,
    status: row.status,
    completedOn: completed?.slice(0, 10),
    missedCount:
      (record?.misses?.length ?? 0) +
      (block && (row.status === "missed" || row.status === "expired") ? 1 : 0),
    moveCount: record?.moves ?? 0,
    block: block && {
      id: plannerId(block),
      date: block.date,
      start: block.start === null ? null : hhmm(block.start),
      end: block.end === null ? null : hhmm(block.end),
    },
  };
}

function publicDefinition(r: Routine) {
  return {
    title: r.title,
    category: r.category,
    period: r.period,
    since: r.since,
    count: r.count,
    minutes: r.minutes,
    minimum: r.minimum,
    preferred: r.preferred,
    time: r.time === undefined ? undefined : hhmm(r.time),
    days: r.days,
    priority: r.priority,
    strategy: r.strategy,
    carry: r.carry,
    subtypes: r.subtypes?.map(({ name, count }) => ({ name, count })),
    sequence: r.sequence,
    spacing: r.spacing,
    recovery: r.recovery,
  };
}

export function readRoutines(
  { document, version }: Stored,
  {
    date,
    routineId,
    historyDays = 7,
    offset = 0,
  }: z.infer<typeof routineQuery>,
  now = new Date(),
) {
  if (!validDesk(document)) throw new Error("Planner unavailable.");
  const { data } = document as { data: RoutineData };
  const clock = clockAt(now);
  const day = date ?? clock.today;
  const start = addDays(day, -historyDays);
  const from = start < "1900-01-01" ? "1900-01-01" : start;
  const definitions = (data.routines ?? []).filter(
    (r) => !routineId || plannerId(r) === routineId,
  );
  const page = definitions.slice(offset, offset + (historyDays > 31 ? 1 : 5));
  const rows = occurrences({ ...data, routines: page }, from, day, clock);
  const routines = page.map((r) => {
    const mine = rows.filter((o) => o.routine.id === r.id);
    const current = mine.filter((o) => o.first <= day && day <= o.last);
    const previous = mine.filter((o) => o.last < day && o.last < clock.today);
    const { completed, required } = summarize(previous);
    const history = new Map<string, Occurrence[]>();
    for (const row of previous) {
      const group = history.get(row.first) ?? [];
      group.push(row);
      history.set(row.first, group);
    }
    const carried = previous.filter(
      (o) => r.carry && !["completed", "skipped", "expired"].includes(o.status),
    );
    return {
      id: plannerId(r),
      definition: publicDefinition(r),
      until: r.until,
      progress: !current.length
        ? null
        : {
            first: current[0].first,
            last: current[0].last,
            ...summarize(current),
            subtypes: r.subtypes?.map(({ name }) => ({
              name,
              ...summarize(current.filter((o) => o.subtype === name)),
            })),
          },
      occurrences: current.map(publicOccurrence),
      historySummary: {
        completed,
        required,
        completionPercent: required
          ? Math.round((completed * 100) / required)
          : null,
      },
      history: [...history.values()].map((group) => {
        const { completed, required, missed, skipped, rescheduled, expired } =
          summarize(group);
        return {
          first: group[0].first,
          last: group[0].last,
          completed,
          required,
          missed,
          skipped,
          rescheduled,
          expired,
        };
      }),
      carriedCount: carried.length,
      carried: carried.slice(-12).map(publicOccurrence),
    };
  });
  return {
    version,
    timeZone: DEFAULT_TIME_ZONE,
    asOf: localTimestamp(clock),
    date: day,
    historyFrom: from,
    routines,
    nextOffset:
      offset + page.length < definitions.length ? offset + page.length : null,
  };
}
