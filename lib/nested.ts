import { addDays, type Item } from "./planner.ts";
import { routineTimes, weekday, type Boundary } from "./boundaries.ts";
import type { DeskClock } from "./clock.ts";
import type { Occurrence, Routine } from "./flexible.ts";
import type { Schedule } from "./schedule.ts";

export function windDownMatches(routines: Routine[], date: string) {
  return [/^journall?ing$/i, /^reading$/i].map((pattern) =>
    routines.filter(
      (r) => (!r.until || r.until >= date) && pattern.test(r.title.trim()),
    ),
  );
}

export function parentWindow(
  rules: Boundary[],
  date: string,
  parent: Parent,
  schedule?: Schedule,
) {
  const times = routineTimes(rules, date, schedule);
  return parent === "screen-free-morning"
    ? { start: times.wake, end: times.wake + times.morningMinutes }
    : { start: times.wind, end: times.bed };
}

export type Parent = "wind-down" | "screen-free-morning";
export type Placement = { mode: "nested"; parent: Parent; order: number };
export type NestedChild = {
  id: string;
  title: string;
  category: string;
  order: number;
  status: Occurrence["status"];
  start: number | null;
  end: number | null;
  completed?: string;
};
export type NestedGroup = {
  parent: Parent;
  date: string;
  start: number;
  end: number;
  remaining: number;
  issue?: string;
  children: NestedChild[];
};
export type NestedSlot = Pick<
  NestedGroup,
  "parent" | "date" | "remaining" | "issue"
> &
  Pick<NestedChild, "order" | "start" | "end"> & {
    parentStart: number;
    parentEnd: number;
  };
export type CompletedSlot = Pick<
  NestedSlot,
  "date" | "parentStart" | "parentEnd"
> & { start: number; end: number };

// Keep one continuous timeline for the night. 00:30 tomorrow is minute
// 1470 on this timeline. Only the calendar and analytics slice it by day.
const difference = (a: string, b: string) =>
  (Date.parse(a) - Date.parse(b)) / 86400000;
export const baseDay = (o: Occurrence) => {
  const { routine: r, first, last } = o;
  if (first === last) return first;
  const index = Number(o.id.split(":").at(-1));
  const span = difference(last, first);
  const gap = r.spacing ?? 1;
  const effectiveGap = Math.min(
    gap,
    r.count > 1 ? Math.floor(span / (r.count - 1)) : gap,
  );
  // Stable choices within the original period keep IDs and dates unchanged
  // when looking back, skipping a session or crossing a Monday boundary.
  let prior = -effectiveGap,
    chosen = 0;
  for (let i = 0; i <= index; i++) {
    const latest = span - effectiveGap * (r.count - 1 - i);
    const target =
      r.strategy === "front"
        ? prior + effectiveGap
        : r.count === 1
          ? 0
          : Math.round((i * span) / (r.count - 1));
    let best = Infinity;
    for (let k = prior + effectiveGap; k <= latest; k++) {
      const cost =
        Math.abs(k - target) +
        (r.days?.length && !r.days.includes(weekday(addDays(first, k)))
          ? 32
          : 0);
      if (cost < best) {
        chosen = k;
        best = cost;
      }
    }
    prior = chosen;
  }
  return addDays(first, chosen);
};

function durations(rows: Occurrence[], available: number) {
  const lengths = rows.map(({ routine: r }) => r.minimum ?? r.minutes);
  let left = available - lengths.reduce((sum, n) => sum + n, 0);
  if (left < 0) return;
  // Equal shares on top of the minima. Redistribute the excess when one
  // activity reaches its preference. A spare minute goes to the earlier one.
  let eligible = rows.map((o, i) => ({
    i,
    max: o.routine.preferred ?? o.routine.minutes,
  }));
  while (left > 0) {
    eligible = eligible.filter(({ i, max }) => lengths[i] < max);
    if (!eligible.length) break;
    const share = Math.max(1, Math.floor(left / eligible.length));
    for (const { i, max } of eligible) {
      const n = Math.min(left, share, max - lengths[i]);
      lengths[i] += n;
      left -= n;
    }
  }
  return lengths;
}

function allocate(
  parent: Parent,
  date: string,
  rows: Occurrence[],
  rules: Boundary[],
  clock: DeskClock,
  schedule?: Schedule,
) {
  const morning = parent === "screen-free-morning";
  const { start, end } = parentWindow(rules, date, parent, schedule);
  const now = difference(clock.today, date) * 1440 + clock.now;
  const group: NestedGroup = {
    parent,
    date,
    start,
    end,
    children: [],
    remaining: end - start,
  };
  const name = morning ? "Screen-free morning" : "Wind down";
  const slots = new Map<string, { start: number; end: number }>();
  let cursor = start;
  let pending: Occurrence[] = [];
  function fit(stop: number) {
    if (pending.length) {
      const parts = durations(pending, stop - cursor);
      if (!parts) {
        const required = pending.reduce(
          (n, o) => n + (o.routine.minimum ?? o.routine.minutes),
          0,
        );
        group.issue =
          name +
          " needs " +
          required +
          " min for the remaining minimums. Only " +
          Math.max(0, stop - cursor) +
          " min fit here.";
      } else {
        for (const [i, o] of pending.entries()) {
          slots.set(o.id, { start: cursor, end: cursor + parts[i] });
          group.remaining -= parts[i];
          cursor += parts[i];
        }
      }
      pending = [];
    }
  }
  rows.sort(
    (a, b) =>
      a.routine.placement!.order - b.routine.placement!.order ||
      a.routine.id.localeCompare(b.routine.id) ||
      Number(a.id.split(":").at(-1)) - Number(b.id.split(":").at(-1)),
  );
  for (const row of rows) {
    const saved = row.record?.nested;
    if (saved) {
      slots.set(row.id, saved);
      if (saved.start < start || saved.end > end) {
        group.issue =
          "A completed session kept its original time outside the updated " +
          name.toLowerCase() +
          ".";
        if (saved.end <= start || saved.start >= end) continue;
      }
      const left = Math.max(cursor, saved.start);
      fit(Math.min(left, end));
      group.remaining -= Math.max(0, Math.min(end, saved.end) - left);
      cursor = Math.min(end, Math.max(cursor, saved.end));
    } else if (!row.record?.skipped) {
      // Keep a missed session's original allocation and its siblings' times.
      pending.push(row);
    }
  }
  fit(end);
  for (const o of rows) {
    const slot = slots.get(o.id);
    const order = o.routine.placement!.order;
    const a = slot?.start ?? null,
      b = slot?.end ?? null;
    const snapshot = o.record?.nested;
    o.nested = {
      date,
      parent,
      order,
      start: a,
      end: b,
      parentStart: snapshot?.parentStart ?? start,
      parentEnd: snapshot?.parentEnd ?? end,
      remaining: group.remaining,
      issue: group.issue,
    };
    if (!o.completed && !o.record?.skipped) {
      const expired = !o.routine.carry && o.last < clock.today && now >= end;
      if (expired) o.status = "expired";
      else if (
        (o.record?.misses?.length && !o.record.returnedToParent) ||
        now >= (b ?? end)
      )
        o.status = "missed";
      else if (a === null) o.status = "unscheduled";
      else o.status = now >= a ? "in_progress" : "scheduled";
    }
    group.children.push({
      id: o.id,
      title: o.title,
      category: o.routine.category,
      order,
      start: a,
      end: b,
      status: o.status,
      completed: o.completed,
    });
  }
  return group;
}

// Called only with newly created occurrence projections. No child Item is
// persisted or offered to calendar sync, flexible reservations or gap search.
export function assignNested(
  rows: Occurrence[],
  rules: Boundary[],
  clock: DeskClock,
  schedule?: Schedule,
) {
  const groups = new Map<
    string,
    { parent: Parent; date: string; rows: Occurrence[] }
  >();
  for (const row of rows) {
    const parent = row.routine.placement?.parent;
    if (!parent) continue;
    const date = row.record?.nested?.date ?? baseDay(row);
    const key = parent + "/" + date;
    if (!groups.has(key)) groups.set(key, { parent, date, rows: [] });
    // Moving the only child elsewhere leaves its protected parent intact.
    if (!row.block) groups.get(key)!.rows.push(row);
  }
  return [...groups.values()].map((g) =>
    allocate(g.parent, g.date, g.rows, rules, clock, schedule),
  );
}

// A carry segment and its evening parent share an occurrence ID. Consumers
// displaying a calendar day only receive the portion inside that segment.
export function nestedSegments(item: Item) {
  const group = item.nesting;
  if (!group || item.start === null || item.end === null) return [];
  const offset = group.date === item.date ? 0 : 1440;
  const lower = item.start,
    upper = item.end;
  return group.children
    .flatMap((child) => {
      if (child.start === null || child.end === null) return [];
      const start = Math.max(lower, child.start - offset);
      const end = Math.min(upper, child.end - offset);
      return start < end ? [{ ...child, start, end }] : [];
    })
    .sort((a, b) => a.start - b.start);
}
