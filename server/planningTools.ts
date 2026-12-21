import { localTimestamp } from "../lib/clock.ts";
import type { Intent } from "../lib/deskSuggestions.ts";
import { suggestAroundRoutines } from "../lib/routinePlan.ts";
import {
  occurrences,
  summarize as routineSummary,
  type RoutineData,
} from "../lib/flexible.ts";
import { addDays, capacity, effectiveEnd, monday } from "../lib/planner.ts";
import { prepareChanges } from "../lib/plannerChanges.ts";
import {
  getDay,
  hhmm,
  isPlannerDate,
  plannerContext,
  plannerId,
  publicItemTimes,
  readDay,
} from "../lib/plannerRead.ts";
import type { Stored } from "./storage.ts";

// A week is a short index into get_day. Never use a raw record, a recurrence
// template or the shelf to fill in a title that the day projection omitted.
const briefTitle = (title: string) =>
  title.length > 100 ? title.slice(0, 99) + "…" : title;

function summarize(day: ReturnType<typeof getDay>) {
  const byId = new Map(day.items.map((i) => [i.id, i]));
  const tasks = day.items
    .filter(
      (i) =>
        i.kind === "task" &&
        ["in_progress", "not_started", "scheduled", "missed"].includes(
          i.status,
        ),
    )
    .sort(
      (a, b) =>
        (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31") ||
        Number(b.status === "in_progress") -
          Number(a.status === "in_progress") ||
        Number(a.start !== null) - Number(b.start !== null),
    );
  const deadlines = day.deadlines ?? [];
  const conflicts: {
    start: string;
    titles: string[];
    fixed: boolean;
    protected: boolean;
  }[] = [];
  let conflictCount = 0;
  for (const a of day.items) {
    for (const id of a.conflictIds ?? []) {
      const b = byId.get(id);
      if (!b || a.id >= id || !a.start || !b.start) continue;
      conflictCount++;
      const fixed =
        a.kind === "event" ||
        b.kind === "event" ||
        a.timeMode === "anchored" ||
        b.timeMode === "anchored";
      const protectedTime = a.kind === "routine" || b.kind === "routine";
      const aStart = a.startDate && a.startDate < day.date ? "00:00" : a.start;
      const bStart = b.startDate && b.startDate < day.date ? "00:00" : b.start;
      const pair = {
        start: aStart > bStart ? aStart : bStart,
        titles: [briefTitle(a.title), briefTitle(b.title)],
        fixed,
        protected: protectedTime,
      };
      if (fixed || protectedTime) conflicts.unshift(pair);
      else conflicts.push(pair);
      conflicts.length = Math.min(conflicts.length, 3);
    }
  }
  // A final open start may run past the nominal gap. Do not advertise that
  // span as uninterrupted. The totals still match the planner's calculation.
  const largestGap = day.uncertain
    ? null
    : day.windows.reduce<(typeof day.windows)[number] | null>(
        (best, gap) => (!best || gap.minutes > best.minutes ? gap : best),
        null,
      );
  return {
    date: day.date,
    timeZone: day.timeZone,
    committedMinutes: day.committedMinutes,
    openMinutes: day.openMinutes,
    reservedMinutes: day.reservedMinutes,
    unclaimedMinutes: day.unclaimedMinutes,
    uncertain: day.uncertain,
    largestGap,
    openTaskCount: tasks.length,
    priorityTasks: tasks
      .slice(0, 3)
      .map(({ id, title, due, start, status }) => ({
        id,
        title: briefTitle(title),
        due,
        start,
        status,
      })),
    deadlineCount: deadlines.length,
    deadlines: deadlines.slice(0, 3).map(({ title, workDate }) => ({
      title: briefTitle(title),
      workDate,
    })),
    conflictCount,
    conflicts,
  };
}

export function weekBrief(
  { document, version }: Stored,
  date?: string,
  instant = new Date(),
) {
  const context = plannerContext(document, date, instant);
  const { clock, currentTimeZone, timeZone } = context;
  const first = monday(context.date);
  const last = addDays(first, 6);
  if (!isPlannerDate(first) || !isPlannerDate(last))
    throw new RangeError(
      "Choose a full week within the supported planner dates.",
    );
  const days = Array.from({ length: 7 }, (_, i) =>
    summarize(getDay(document, addDays(first, i), instant)),
  );
  const commitments = occurrences(
    (document as { data: RoutineData }).data,
    first,
    last,
    clock,
  );
  return {
    version,
    first,
    last,
    timeZone,
    currentTimeZone,
    asOf: localTimestamp(clock),
    days,
    ...(commitments.length && {
      routineCommitments: routineSummary(
        commitments.filter((o) => o.routine.period !== "monthly"),
      ),
      monthlyCommitments: routineSummary(
        commitments.filter((o) => o.routine.period === "monthly"),
      ),
    }),
  };
}

export function dayPlan(
  { document, version }: Stored,
  input: { date?: string; intent?: Intent; minutes?: number },
  instant = new Date(),
) {
  const { items, date, clock, timeZone, currentTimeZone } = readDay(
    document,
    input.date,
    instant,
  );
  if (date < clock.today)
    throw new RangeError("Choose today or a future planner day.");
  const intent = input.intent ?? "plan";
  const minutes = input.minutes ?? { plan: 25, late: 30, focus: 60 }[intent];
  const { plan: draft, draft: routines } = suggestAroundRoutines(
    (document as { data: RoutineData }).data,
    items,
    date,
    clock,
    { intent, minutes },
  );
  if (routines.moves.length || routines.unplaced.length)
    draft.notes.push(
      "Use get_flexible_routines and propose_routine_change for routine placement. " +
        routines.moves.length +
        " suggested, " +
        routines.unplaced.length +
        " cannot fit.",
    );
  const byId = new Map(items.map((i) => [i.id, i]));
  const describe = (id: string) => {
    const item = byId.get(id);
    if (!item) throw new Error("Unknown item in plan.");
    const end = effectiveEnd(item, items);
    return {
      id: plannerId(item),
      title: briefTitle(item.title),
      kind: item.kind,
      ...publicItemTimes(item, end),
    };
  };
  const changes = draft.moves.map(({ id, start, end }) => ({
    action: "edit" as const,
    date,
    id: plannerId({ id }),
    start: hhmm(start),
    end: hhmm(end),
  }));
  // Use the same diff as the real approval path. Never queue a proposal here
  // and never return the reconstructed desk to the client.
  const checked = changes.length
    ? prepareChanges(document, changes, instant)
    : null;
  if (checked?.preview.some((p) => p.indirect))
    throw new RangeError(
      "This plan would change a neighboring automatic end. Check the day before proposing an edit.",
    );
  const before = capacity(items, date, clock);
  return {
    version,
    date,
    timeZone,
    currentTimeZone,
    asOf: localTimestamp(clock),
    intent,
    minutes,
    status: "preview",
    uncertain: before.uncertain,
    reservedMinutes: before.reserved,
    unclaimedMinutes: before.free,
    changes,
    preview: (checked?.preview ?? []).map(({ before, after }, i) => ({
      id: before!.id,
      title: briefTitle(before!.title),
      before: { start: before!.start, end: before!.end },
      after: { start: after!.start, end: after!.end },
      reason: draft.moves[i].reason,
    })),
    reviewReasons: checked?.reasons ?? [],
    fixedCount: draft.fixed.length,
    fixed: draft.fixed.slice(0, 12).map(describe),
    heldCount: draft.held.length,
    held: draft.held
      .slice(0, 8)
      .map(({ id, reason }) => ({ ...describe(id), reason })),
    focus: draft.focus
      ? { start: hhmm(draft.focus.start), end: hhmm(draft.focus.end) }
      : null,
    notes: draft.notes.slice(0, 5),
  };
}
