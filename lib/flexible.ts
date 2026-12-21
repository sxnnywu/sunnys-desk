import type { DeskClock } from "./clock.ts";
import type { Boundary } from "./boundaries.ts";
import type { Series } from "./recurrence.ts";
import { isPausedOn, type Schedule } from "./schedule.ts";
import { addDays, monday, type Item } from "./planner.ts";
import {
  assignNested,
  baseDay,
  type Placement,
  type NestedSlot,
  type NestedGroup,
  type CompletedSlot,
} from "./nested.ts";

export type Routine = {
  placement?: Placement;
  id: string;
  title: string;
  category: string;
  period: "daily" | "weekly" | "monthly";
  since: string;
  until?: string;
  count: number;
  minutes: number;
  minimum?: number;
  preferred?: number;
  time?: number;
  days?: number[];
  priority: "high" | "normal" | "low";
  strategy: "front" | "even" | "flexible";
  carry: boolean;
  subtypes?: { name: string; count: number }[];
  sequence?: string[];
  spacing?: number;
  recovery?: number;
};
// Only exceptions and actions need storage. Empty periods, including periods
// that elapsed while the desk was closed, are reconstructed on demand.
export type RoutineRecord = {
  nested?: CompletedSlot;
  id: string;
  completed?: string;
  skipped?: boolean;
  misses?: string[];
  moves?: number;
  returnedToParent?: boolean;
};
export type RoutineData = {
  schedule?: Schedule;
  items: Item[];
  series: Series[];
  boundaries: Boundary[];
  routines?: Routine[];
  routineRecords?: RoutineRecord[];
};
export type Occurrence = {
  nested?: NestedSlot;
  id: string;
  routine: Routine;
  first: string;
  last: string;
  subtype?: string;
  title: string;
  status:
    | "unscheduled"
    | "scheduled"
    | "in_progress"
    | "completed"
    | "missed"
    | "skipped"
    | "expired";
  block?: Item;
  record?: RoutineRecord;
  completed?: string;
};

export function validDay(d: unknown): d is string {
  return (
    typeof d === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    d >= "1900-01-01" &&
    d <= "2100-12-31" &&
    Number.isFinite(Date.parse(d)) &&
    addDays(d, 0) === d
  );
}
const int = (n: number, min: number, max: number) =>
  Number.isSafeInteger(n) && n >= min && n <= max;
const name = (s: unknown, max = 100) =>
  typeof s === "string" && s.length > 0 && s.length <= max && s.trim() === s;
export function validRoutine(value: unknown): value is Routine {
  if (!value || typeof value !== "object") return false;
  const r = value as Routine;
  if (
    !name(r.id) ||
    !/^[\w-]+$/.test(r.id) ||
    !name(r.title) ||
    !name(r.category) ||
    !validDay(r.since) ||
    (r.until !== undefined && (!validDay(r.until) || r.until < r.since)) ||
    !["daily", "weekly", "monthly"].includes(r.period) ||
    !["high", "normal", "low"].includes(r.priority) ||
    !["front", "even", "flexible"].includes(r.strategy) ||
    typeof r.carry !== "boolean" ||
    (r.placement !== undefined &&
      (!r.placement ||
        r.placement.mode !== "nested" ||
        !["wind-down", "screen-free-morning"].includes(r.placement.parent) ||
        !int(r.placement.order, 1, 99))) ||
    !int(r.count, 1, 31) ||
    !int(r.minutes, 1, 1440) ||
    (r.minimum !== undefined && !int(r.minimum, 1, r.minutes)) ||
    (r.preferred !== undefined && !int(r.preferred, r.minutes, 1440)) ||
    (r.time !== undefined && !int(r.time, 0, 1439)) ||
    (r.days !== undefined &&
      (!Array.isArray(r.days) ||
        r.days.length > 7 ||
        !r.days.every((d) => int(d, 0, 6)) ||
        new Set(r.days).size !== r.days.length)) ||
    ![r.spacing, r.recovery].every((n) => n === undefined || int(n, 0, 31)) ||
    (r.subtypes !== undefined &&
      (!Array.isArray(r.subtypes) || r.subtypes.length > r.count)) ||
    (r.sequence !== undefined &&
      (!Array.isArray(r.sequence) || r.sequence.length > r.count))
  )
    return false;
  const quotas = new Map<string, number>();
  let count = 0;
  for (const sub of r.subtypes ?? []) {
    if (
      !sub ||
      !name(sub.name, 60) ||
      !int(sub.count, 1, r.count) ||
      quotas.has(sub.name)
    )
      return false;
    quotas.set(sub.name, sub.count);
    count += sub.count;
  }
  if (count && count !== r.count) return false;
  for (const step of r.sequence ?? []) {
    const n = quotas.get(step);
    if (!n) return false;
    quotas.set(step, n - 1);
  }
  return true;
}

export function periodFor(period: Routine["period"], date: string) {
  if (period === "daily") return { first: date, last: date };
  if (period === "weekly") {
    const first = monday(date);
    return { first, last: addDays(first, 6) };
  }
  const first = date.slice(0, 8) + "01";
  return { first, last: addDays(addDays(first, 31).slice(0, 8) + "01", -1) };
}

function order(r: Routine) {
  const unassigned =
    r.subtypes?.flatMap((s) => Array<string>(s.count).fill(s.name)) ?? [];
  for (const step of r.sequence ?? [])
    unassigned.splice(unassigned.indexOf(step), 1);
  return [...(r.sequence ?? []), ...unassigned];
}

function state(
  r: Routine,
  last: string,
  block: Item | undefined,
  record: RoutineRecord | undefined,
  clock: DeskClock,
): Occurrence["status"] {
  if (record?.completed || block?.completed) return "completed";
  if (record?.skipped) return "skipped";
  if (last < clock.today && !r.carry) return "expired";
  if (block) {
    if (
      block.date < clock.today ||
      (block.date === clock.today && block.end! <= clock.now)
    )
      return "missed";
    if (
      block.inProgress ||
      (block.date === clock.today && block.start! <= clock.now)
    )
      return "in_progress";
    return "scheduled";
  }
  if (record?.misses?.length || last < clock.today) return "missed";
  return "unscheduled";
}

function rawOccurrences(
  data: RoutineData,
  from: string,
  to: string,
  clock: DeskClock,
): Occurrence[] {
  if (!data.routines?.length || from > to || !validDay(from) || !validDay(to))
    return [];
  const blocks = new Map(
    data.items.filter((i) => i.routineKey).map((i) => [i.routineKey, i]),
  );
  const records = new Map(data.routineRecords?.map((r) => [r.id, r]));
  const result: Occurrence[] = [];
  for (const routine of data.routines) {
    const start = from > routine.since ? from : routine.since;
    const stop = routine.until && routine.until < to ? routine.until : to;
    const names = order(routine);
    for (let day = start; day <= stop;) {
      const period = periodFor(routine.period, day);
      const first = period.first < routine.since ? routine.since : period.first;
      const last =
        routine.until && routine.until < period.last
          ? routine.until
          : period.last;
      for (let i = 0; i < routine.count; i++) {
        const id = routine.id + ":" + period.first + ":" + i;
        const subtype = names[i];
        const block = blocks.get(id),
          record = records.get(id);
        const status = state(routine, last, block, record, clock);
        const row: Occurrence = {
          id,
          routine,
          first,
          last,
          subtype,
          title: routine.title + (subtype ? " · " + subtype : ""),
          status,
          block,
          record,
          completed: record?.completed ?? block?.completed,
        };
        // Keep the original index and subtype even when only part of a
        // weekly quota falls on vacation. Explicit bookings and logged
        // actions survive. A paused session creates no debt or history.
        if (
          !block &&
          !record?.completed &&
          !record?.skipped &&
          !record?.misses?.length &&
          data.schedule?.vacations.length &&
          isPausedOn(data.schedule, baseDay(row), routine.id)
        )
          continue;
        result.push(row);
      }
      day = addDays(period.last, 1);
    }
  }
  return result;
}

function project(
  data: RoutineData,
  from: string,
  to: string,
  clock: DeskClock,
) {
  const rows = rawOccurrences(data, from, to, clock);
  if (!rows.some((o) => o.routine.placement))
    return { rows, groups: [] as NestedGroup[] };
  // A requested weekly or monthly occurrence can fall outside the day
  // requested. Include its daily siblings before distributing minutes.
  let first = from,
    last = to;
  for (const o of rows) {
    if (!o.routine.placement) continue;
    if (o.first < first) first = o.first;
    if (o.last > last) last = o.last;
  }
  const all =
    first === from && last === to
      ? rows
      : rawOccurrences(data, first, last, clock);
  const groups = assignNested(all, data.boundaries, clock, data.schedule);
  return {
    rows:
      all === rows ? rows : all.filter((o) => o.first <= to && o.last >= from),
    groups,
  };
}

export function occurrences(
  data: RoutineData,
  from: string,
  to: string,
  clock: DeskClock,
) {
  return project(data, from, to, clock).rows;
}

export function nestedGroups(
  data: RoutineData,
  date: string,
  clock: DeskClock,
  to = date,
) {
  return project(data, date, to, clock).groups.filter(
    (g) => g.date >= date && g.date <= to,
  );
}

function periodOf(key: string, routines: Map<string, Routine>) {
  if (typeof key !== "string") return;
  const [id, first, index, ...extra] = key.split(":");
  const r = routines.get(id);
  if (
    !r ||
    extra.length ||
    !validDay(first) ||
    !int(+index, 0, r.count - 1) ||
    String(+index) !== index
  )
    return;
  const period = periodFor(r.period, first);
  if (
    period.first !== first ||
    period.last < r.since ||
    (r.until && first > r.until)
  )
    return;
  return {
    r,
    first: first < r.since ? r.since : first,
    last: r.until && r.until < period.last ? r.until : period.last,
  };
}

export function occurrenceById(
  data: RoutineData,
  id: string,
  clock: DeskClock,
) {
  const p = periodOf(id, new Map(data.routines?.map((r) => [r.id, r])));
  return (
    p &&
    occurrences(
      p.r.placement ? data : { ...data, routines: [p.r] },
      p.first,
      p.first,
      clock,
    ).find((o) => o.id === id)
  );
}

export function summarize(rows: Occurrence[]) {
  let nestedMinutes = 0,
    nestedCount = 0,
    nestedUnplaced = 0;
  let completed = 0,
    scheduled = 0,
    outstanding = 0,
    scheduledMinutes = 0,
    unallocatedMinutes = 0,
    missed = 0,
    skipped = 0,
    rescheduled = 0,
    expired = 0;
  for (const o of rows) {
    if (o.record?.moves) rescheduled++;
    if (
      o.record?.misses?.length ||
      o.status === "missed" ||
      (o.status === "expired" && (o.block || o.nested))
    )
      missed++;
    switch (o.status) {
      case "completed":
        completed++;
        break;
      case "expired":
        expired++;
        break;
      case "skipped":
        skipped++;
        break;
      case "scheduled":
      case "in_progress":
        scheduled++;
        if (o.nested) {
          const minutes = o.nested.end! - o.nested.start!;
          nestedMinutes += minutes;
          nestedCount++;
          scheduledMinutes += minutes;
        } else scheduledMinutes += o.block!.end! - o.block!.start!;
        break;
      default:
        outstanding++;
        if (o.nested) nestedUnplaced++;
        else unallocatedMinutes += o.routine.minutes;
    }
  }
  return {
    required: rows.length,
    nestedCount,
    nestedMinutes,
    nestedUnplaced,
    completed,
    scheduled,
    outstanding,
    scheduledMinutes,
    unallocatedMinutes,
    remainingMinutes: scheduledMinutes + unallocatedMinutes,
    missed,
    skipped,
    rescheduled,
    expired,
  };
}

// Only obligations with a specific due day reserve that day's open minutes.
// A weekly or monthly quota is budgeted once in the period overview.
export function projectNeeds(
  data: RoutineData,
  items: Item[],
  date: string,
  clock: DeskClock,
  excluded?: ReadonlySet<string>,
) {
  if (!data.routines?.length) return items;
  const week = periodFor("weekly", date);
  const needs = new Map<string, number[]>();
  const { rows, groups } = project(
    data,
    addDays(week.first, -1),
    week.last,
    clock,
  );
  for (const o of rows) {
    if (o.routine.placement || excluded?.has(o.id)) continue;
    if (
      o.last < clock.today ||
      o.last > week.last ||
      isPausedOn(data.schedule, o.last, o.routine.id) ||
      (o.status !== "unscheduled" && o.status !== "missed")
    )
      continue;
    if (o.first !== o.last && o.last !== clock.today) continue;
    const list = needs.get(o.last) ?? [];
    list.push(o.routine.minutes);
    needs.set(o.last, list);
  }
  const byBlock = new Map<string, NestedGroup>();
  for (const group of groups) {
    byBlock.set(
      (group.parent === "wind-down" ? "wind-" : "morning-") + group.date,
      group,
    );
    if (group.parent === "wind-down" && group.end > 1440)
      byBlock.set("wind-carry-" + addDays(group.date, 1), group);
  }
  return items.map((i) => {
    if (i.kind !== "routine" || i.date < week.first || i.date > week.last)
      return i;
    const routineNeeds =
      i.id === "morning-" + i.date ? needs.get(i.date) : undefined;
    const nesting = byBlock.get(i.id);
    return routineNeeds || nesting || i.routineNeeds || i.nesting
      ? { ...i, routineNeeds, nesting }
      : i;
  });
}

export function validRoutines(data: RoutineData) {
  const { routines = [], routineRecords = [] } = data;
  if (
    !Array.isArray(routines) ||
    !Array.isArray(routineRecords) ||
    !routines.every(validRoutine)
  )
    return false;
  const byId = new Map(routines.map((r) => [r.id, r]));
  if (byId.size !== routines.length) return false;
  const records = new Map<string, RoutineRecord>();
  const stamp = (s: string) =>
    typeof s === "string" &&
    validDay(s.slice(0, 10)) &&
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
  for (const entry of routineRecords) {
    const period = entry && periodOf(entry.id, byId);
    const saved = entry?.nested;
    if (
      !entry ||
      records.has(entry.id) ||
      !period ||
      (saved !== undefined &&
        (!saved ||
          !period.r.placement ||
          !entry.completed ||
          !validDay(saved.date) ||
          saved.date < period.first ||
          saved.date > period.last ||
          !int(saved.parentStart, 0, 2159) ||
          !int(saved.parentEnd, saved.parentStart + 1, 2160) ||
          !int(saved.start, saved.parentStart, saved.parentEnd - 1) ||
          !int(saved.end, saved.start + 1, saved.parentEnd))) ||
      (entry.completed !== undefined &&
        (!stamp(entry.completed) || entry.skipped)) ||
      (entry.skipped !== undefined && typeof entry.skipped !== "boolean") ||
      (entry.returnedToParent !== undefined &&
        (typeof entry.returnedToParent !== "boolean" || !period.r.placement)) ||
      (entry.misses !== undefined &&
        (!Array.isArray(entry.misses) || !entry.misses.every(stamp))) ||
      (entry.moves !== undefined &&
        !int(entry.moves, 0, Number.MAX_SAFE_INTEGER))
    )
      return false;
    records.set(entry.id, entry);
  }
  const keys = new Set<string>();
  for (const i of data.items) {
    if (i.routineKey === undefined) continue;
    const p = periodOf(i.routineKey, byId);
    if (
      !p ||
      keys.has(i.routineKey) ||
      i.kind !== "task" ||
      i.taskId ||
      i.targetId ||
      i.seriesId ||
      i.google?.source === "import" ||
      !validDay(i.date) ||
      i.date < p.first ||
      (!p.r.carry && i.date > p.last) ||
      i.start === null ||
      i.end === null ||
      i.end <= i.start ||
      records.get(i.routineKey)?.skipped ||
      records.get(i.routineKey)?.nested ||
      records.get(i.routineKey)?.completed !== i.completed
    )
      return false;
    keys.add(i.routineKey);
  }
  return true;
}
