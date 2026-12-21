import { createHash } from "node:crypto";
import { clockAt, localTimestamp } from "./clock.ts";
import { validDesk } from "./deskFormat.ts";
import { occurrences, summarize, validDay } from "./flexible.ts";
import {
  addDays,
  capacity,
  conflicts,
  continuesOvernight,
  dayItems,
  effectiveEnd,
  unplacedMinutes,
  type Item,
} from "./planner.ts";
import { isExpired, itemsOn } from "./recurrence.ts";
import { sourceItem, zoneAt, zoneOn } from "./schedule.ts";
import { deadlines, type Collections } from "./taskPlan.ts";
import { plannerWeek } from "./weeklyInsights.ts";
import type { NestedGroup } from "./nested.ts";

export const isPlannerDate = validDay;

// Use 24:00 exclusively for the end of this calendar day.
export function hhmm(minutes: number) {
  const two = (n: number) => String(n).padStart(2, "0");
  return two(Math.floor(minutes / 60)) + ":" + two(minutes % 60);
}

export function localSpan(
  date: string,
  start: number | null,
  end: number | null,
) {
  const edge = (minute: number | null, closing = false) => {
    if (minute === null) return { date: null, time: null };
    const offset = Math.floor(
      (minute - (closing && minute > 0 ? 1 : 0)) / 1440,
    );
    return { date: addDays(date, offset), time: hhmm(minute - offset * 1440) };
  };
  const a = edge(start),
    b = edge(end, true);
  return { start: a.time, end: b.time, startDate: a.date, endDate: b.date };
}

// An overnight event has one public identity and one dated range, even
// though conflict and availability calculations use a slice on each day.
export function publicItemTimes(
  item: Item,
  end: number | null,
): {
  start: string | null;
  end: string | null;
  startDate?: string | null;
  endDate?: string | null;
} {
  const original = item.continuationOf ?? item;
  if (continuesOvernight(original))
    return localSpan(original.date, original.start, original.end);
  return {
    start: item.start === null ? null : hhmm(item.start),
    end: end === null ? null : hhmm(end),
  };
}

// Event times above always match the daybook. Make the original wall clock
// explicit for edits, even when crossing midnight shifted the visible date.
function publicTiming(item: Item) {
  if (
    (item.kind !== "event" && item.kind !== "task") ||
    item.google?.source === "import"
  )
    return;
  const raw = sourceItem(item.continuationOf ?? item);
  const { timing } = raw;
  return {
    timeMode: timing ? "anchored" : "floating",
    ...(raw.reviewZone && { reviewZone: true }),
    ...(timing && {
      timeZone: timing.zone,
      endTimeZone: timing.endZone ?? timing.zone,
      original: localSpan(raw.date, raw.start, raw.end),
    }),
  };
}

export function publicNested(group: NestedGroup) {
  return {
    parent: group.parent,
    date: group.date,
    ...localSpan(group.date, group.start, group.end),
    remainingMinutes: group.remaining,
    issue: group.issue,
    children: group.children.map((child) => ({
      id: plannerId(child),
      title: child.title,
      category: child.category,
      order: child.order,
      status: child.status,
      ...localSpan(group.date, child.start, child.end),
      completedOn: child.completed?.slice(0, 10),
    })),
  };
}

export function plannerContext(
  document: unknown,
  requested: string | undefined,
  instant: Date,
) {
  if (!validDesk(document)) throw new Error("Planner unavailable.");
  const desk = document as { data: Parameters<typeof itemsOn>[0] };
  const currentTimeZone = zoneAt(desk.data.schedule, instant);
  const clock = clockAt(instant, currentTimeZone);
  const date = requested === undefined ? clock.today : requested;
  if (!isPlannerDate(date)) throw new RangeError("Invalid planner date.");
  const timeZone =
    date === clock.today ? currentTimeZone : zoneOn(desk.data.schedule, date);
  return { clock, date, currentTimeZone, timeZone };
}

export function readDay(
  document: unknown,
  requested: string | undefined,
  instant: Date,
) {
  const context = plannerContext(document, requested, instant);
  const { clock, date } = context;
  const desk = document as { data: Parameters<typeof itemsOn>[0] };
  const items = dayItems(itemsOn(desk.data, date, clock), date);
  // Repeat templates and routine rules can add rows absent from the stored
  // item list. Validate the source of any display-only continuation.
  const sources = items.map((item) => sourceItem(item.continuationOf ?? item));
  if (
    !validDesk({ ...desk, data: { ...desk.data, items: sources } }) ||
    items.some(
      (item) =>
        item.kind === "flex" &&
        item.minutes !== undefined &&
        (!Number.isSafeInteger(item.minutes) || item.minutes < 0),
    )
  )
    throw new Error("Planner unavailable.");
  // Google consent covers the desk. Existing MCP clients only see busy time.
  const busy = { title: "Busy", category: "Calendar" };
  return {
    items: items.map((item) =>
      item.google?.source === "import"
        ? {
            ...item,
            ...busy,
            ...(item.continuationOf && {
              continuationOf: { ...item.continuationOf, ...busy },
            }),
          }
        : item,
    ),
    ...context,
  };
}

function availability(
  { items, date, clock, timeZone, currentTimeZone }: ReturnType<typeof readDay>,
  minMinutes: number,
) {
  const open = capacity(items, date, clock);
  const gaps = open.gaps.map(({ start, end }) => ({
    start: hhmm(start),
    end: hhmm(end),
    minutes: end - start,
  }));
  return {
    date,
    timeZone,
    currentTimeZone,
    asOf: localTimestamp(clock),
    committedMinutes: open.committed,
    openMinutes: open.total,
    reservedMinutes: open.reserved,
    unclaimedMinutes: open.free,
    largestGapMinutes: Math.max(0, ...gaps.map((gap) => gap.minutes)),
    uncertain: open.uncertain,
    openEndedStarts: items.flatMap((item) =>
      item.start !== null && effectiveEnd(item, items) === null
        ? [hhmm(item.start)]
        : [],
    ),
    windows: gaps.filter((gap) => gap.minutes >= minMinutes),
  };
}

// Deliberately exclude even titles and categories from availability reads.
export function findOpenWindows(
  document: unknown,
  date?: string,
  minMinutes = 1,
  instant = new Date(),
) {
  if (!Number.isInteger(minMinutes) || minMinutes < 1 || minMinutes > 1440)
    throw new RangeError("Invalid minimum duration.");
  return availability(readDay(document, date, instant), minMinutes);
}

function status(item: Item, today: string) {
  if (item.completed) return "completed";
  if (isExpired(item, today)) return "expired";
  if (item.kind !== "task") return "planned";
  return item.inProgress ? "in_progress" : "not_started";
}

// Imported IDs embed Notion identifiers. Keep a stable reference without
// returning those source IDs, source links, notes, logs or workspace data.
export function plannerId(item: Pick<Item, "id">) {
  return createHash("sha256").update(item.id).digest("base64url").slice(0, 22);
}

export function getDay(document: unknown, date?: string, instant = new Date()) {
  const day = readDay(document, date, instant);
  const { items, clock } = day;
  const desk = (document as { data: Parameters<typeof itemsOn>[0] }).data;
  const routineStates = new Map(
    occurrences(desk, day.date, day.date, clock).map((o) => [o.id, o.status]),
  );
  const now =
    day.date === clock.today ? clock.now : day.date > clock.today ? -1 : 1440;
  const next = items.find(
    (item) =>
      item.start !== null &&
      item.start > now &&
      !item.continuationOf &&
      item.kind !== "routine" &&
      !item.completed,
  )?.start;
  const currentIds: string[] = [];
  const nextIds: string[] = [];
  const ids = new Map(items.map((item) => [item, plannerId(item)]));
  const rows = items.map((item) => {
    const id = ids.get(item)!;
    const end = effectiveEnd(item, items);
    if (
      day.date === clock.today &&
      item.start !== null &&
      item.start <= now &&
      end !== null &&
      end > now
    )
      currentIds.push(id);
    if (
      item.start === next &&
      !item.continuationOf &&
      item.kind !== "routine" &&
      !item.completed
    )
      nextIds.push(id);
    const conflictIds = conflicts(items, item).map((other) => ids.get(other)!);
    return {
      id,
      title: item.title,
      category: item.category,
      kind: item.kind,
      ...(item.nesting && { nesting: publicNested(item.nesting) }),
      ...(item.routineKey && {
        routineOccurrenceId: plannerId({ id: item.routineKey }),
      }),
      status:
        (item.routineKey && routineStates.get(item.routineKey)) ||
        status(item, clock.today),
      ...publicItemTimes(item, end),
      ...publicTiming(item),
      ...(desk.schedule &&
        item.start !== null && {
          displayTimeZone: zoneOn(desk.schedule, day.date, item.start),
          ...(end !== null && {
            displayEndTimeZone: zoneOn(
              desk.schedule,
              addDays(day.date, Math.floor(end / 1440)),
              end % 1440,
            ),
          }),
        }),
      endInferred: item.end === null && end !== null,
      due: item.due && isPlannerDate(item.due) ? item.due : null,
      ...(item.kind === "flex" && {
        intendedMinutes: item.minutes ?? null,
        reservedMinutes: unplacedMinutes(item, end, clock.today),
      }),
      ...(conflictIds.length > 0 && { conflictIds }),
    };
  });
  const data = (document as { data: Collections & { items: Item[] } }).data;
  const due = deadlines({
    ...data,
    items: itemsOn(desk, day.date, clock),
  }).get(day.date);
  return {
    ...availability(day, 1),
    currentIds,
    nextIds,
    items: rows,
    ...(due?.length
      ? {
          deadlines: due.map((t) => ({
            title: t.title,
            category: t.category,
            workDate: "date" in t ? t.date : null,
          })),
        }
      : {}),
  };
}

// Use the same projected calendar weeks as Insights. The aggregate does not
// read meal notes, transactions, the shelf, personal goals or private IDs.
export function plannerSummary(
  document: unknown,
  requested?: string,
  instant = new Date(),
) {
  const day = readDay(document, requested, instant);
  const { data } = document as { data: Parameters<typeof itemsOn>[0] };
  const previous = addDays(day.date, -7);
  const blocks = (date: string) =>
    itemsOn(data, date, day.clock).map((i) =>
      i.google?.source === "import" ? { ...i, category: "Calendar" } : i,
    );
  const week = plannerWeek(blocks(day.date), day.date);
  const last = plannerWeek(blocks(previous), previous);
  const obligations = occurrences(data, week.first, week.last, day.clock);
  return {
    timeZone: day.timeZone,
    currentTimeZone: day.currentTimeZone,
    first: week.first,
    last: week.last,
    plannedMinutes: week.minutes,
    previousWeekMinutes: last.minutes,
    ...(obligations.length && {
      routineCommitments: summarize(
        obligations.filter((o) => o.routine.period !== "monthly"),
      ),
      monthlyCommitments: summarize(
        obligations.filter((o) => o.routine.period === "monthly"),
      ),
    }),
    inferredMinutes: week.inferred,
    overlaps: week.overlaps,
    categories: week.categories.map(({ category, minutes }) => ({
      category,
      minutes,
    })),
    days: week.days.map(({ date, minutes }) => ({
      date,
      minutes,
      timeZone:
        date === day.clock.today
          ? day.currentTimeZone
          : zoneOn(data.schedule, date),
    })),
  };
}
