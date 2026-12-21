import type { DeskClock } from "./clock.ts";
import { roomFor, suggestDay, type Intent } from "./deskSuggestions.ts";
import {
  occurrenceById,
  occurrences,
  projectNeeds,
  type Occurrence,
  type Routine,
  type RoutineData,
} from "./flexible.ts";
import {
  addDays,
  capacity,
  dayItems,
  duration,
  effectiveEnd,
  monday,
  unplacedMinutes,
  type Item,
} from "./planner.ts";
import { afterRemoval, itemsOn, weekday } from "./recurrence.ts";
import { isPausedOn } from "./schedule.ts";

type Options = {
  routineId?: string;
  rebalance?: boolean;
  occurrenceId?: string;
};
type Slot = { date: string; start: number; end: number };

// Tentative routine slots stay out of stored data and ordinary task proposals.
// Leave room for them while making day suggestions, on both the desk and MCP.
export function suggestAroundRoutines(
  data: RoutineData,
  day: Item[],
  date: string,
  clock: DeskClock,
  options: { intent: Intent; minutes: number },
) {
  const draft = planRoutines(data, date, clock);
  const holds = draft.moves.filter((m) => m.date === date);
  const excluded = new Set(draft.moves.map((m) => m.id));
  const projected = projectNeeds(data, day, date, clock, excluded);
  const tentative: Item[] = holds.map((m) => ({
    id: "preview-" + m.id,
    kind: "routine",
    category: "Routine",
    title: "Routine",
    date,
    start: m.start,
    end: m.end,
  }));
  const plan = suggestDay([...projected, ...tentative], date, clock, options);
  if (tentative.length) {
    const ids = new Set(tentative.map((t) => t.id));
    plan.fixed = plan.fixed.filter((id) => !ids.has(id));
    plan.notes.push(
      "Leaves space for " +
        duration(holds.reduce((sum, m) => sum + m.end - m.start, 0)) +
        " of proposed routines today.",
    );
  }
  return { plan, draft };
}
type Issue = { id: string; reason: string };
type Result = { moves: (Slot & Issue)[]; unplaced: Issue[] };
type Gap = Pick<Slot, "start" | "end">;
type Day = { date: string; gaps: Gap[]; reserved: number[] };
type Candidate = Slot & { row: Occurrence; cost: number; recovery: boolean };
type Group = {
  routine: Routine;
  first: string;
  last: string;
  rows: Occurrence[];
  reserve?: Map<string, number[]>;
};
const priority = { high: 0, normal: 1, low: 2 };
const dayNumber = (date: string) => Date.parse(date) / 86400000;
const later = (a: string, b: string) => (a > b ? a : b);

function groups(
  data: RoutineData,
  date: string,
  clock: DeskClock,
  options: Options,
) {
  const start = monday(date),
    end = addDays(start, 6);
  const target =
    options.occurrenceId && occurrenceById(data, options.occurrenceId, clock);
  const rows = options.occurrenceId
    ? target
      ? [target]
      : []
    : occurrences(data, start, end, clock);
  const result = new Map<string, Group>();
  for (const row of rows) {
    const { routine } = row;
    if (routine.placement) continue;
    if (options.routineId && options.routineId !== routine.id) continue;
    const catchingUp = target && routine.carry && row.last < clock.today;
    if (
      !target &&
      routine.period !== "daily" &&
      (date < row.first || date > row.last)
    )
      continue;
    const first = later(clock.today, catchingUp ? date : row.first);
    const last = catchingUp ? end : row.last;
    if (first > last) continue;
    const key = routine.id + "/" + first;
    if (!result.has(key)) result.set(key, { routine, first, last, rows: [] });
    result.get(key)!.rows.push(row);
  }
  return [...result.values()].sort(
    (a, b) =>
      a.last.localeCompare(b.last) ||
      priority[a.routine.priority] - priority[b.routine.priority] ||
      b.routine.minutes - a.routine.minutes,
  );
}

// Keep the same reserved, contiguous lengths as the day planner. A final
// open start must remain open. A new block after it would invent an end.
function windows(
  data: RoutineData,
  first: string,
  last: string,
  clock: DeskClock,
  planning: ReadonlySet<string>,
) {
  const days: Day[] = [];
  let week: Item[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    if (date === first || weekday(date) === 0)
      week = projectNeeds(data, itemsOn(data, date), date, clock, planning);
    const items = dayItems(week, date);
    const reserved: number[] = [];
    let cutoff = 1440;
    for (const item of items) {
      if (item.kind === "routine" && item.routineNeeds)
        reserved.push(...item.routineNeeds);
      const end = effectiveEnd(item, items);
      if (item.start !== null && end === null)
        cutoff = Math.min(cutoff, item.start);
      const left = unplacedMinutes(item, end, clock.today);
      if (left !== 0) reserved.push(left ?? Infinity);
    }
    const gaps = capacity(items, date, clock)
      .gaps.map((g) => ({ start: g.start, end: Math.min(g.end, cutoff) }))
      .filter((g) => g.end > g.start);
    reserved.sort((a, b) => b - a);
    if (gaps.length && roomFor(gaps, reserved))
      days.push({ date, gaps, reserved });
  }
  return days;
}

function subtract(gaps: Gap[], slot: Gap) {
  return gaps.flatMap((g) =>
    slot.start >= g.end || slot.end <= g.start
      ? [g]
      : [
          ...(slot.start > g.start
            ? [{ start: g.start, end: slot.start }]
            : []),
          ...(slot.end < g.end ? [{ start: slot.end, end: g.end }] : []),
        ],
  );
}

function unchanged(row: Occurrence, slot: Slot) {
  const b = row.block;
  return b?.date === slot.date && b.start === slot.start && b.end === slot.end;
}

// Try the nearest preferred start and both edges. Edges keep a longer
// uninterrupted remainder for reservations and other occurrences.
function choices(
  row: Occurrence,
  day: Day,
  prior: Candidate[],
  multiple: boolean,
  reserve?: number[],
) {
  const r = row.routine;
  const old = row.block;
  const existing =
    old?.start != null && old.end != null ? old.end - old.start : 0;
  const min = r.minimum ?? Math.min(existing || r.minutes, r.minutes);
  const desired = r.preferred ?? r.minutes;
  const lengths = new Set([desired, r.minutes, min]);
  if (existing >= min) lengths.add(existing);
  const gaps = prior.reduce((g, slot) => subtract(g, slot), day.gaps);
  const wanted = reserve && [...day.reserved, ...reserve].sort((a, b) => b - a);
  const from = prior.at(-1)?.end ?? 0;
  let best: Candidate | undefined, earliest: Candidate | undefined;
  for (const gap of gaps) {
    for (const length of lengths) {
      const lo = Math.max(gap.start, from),
        hi = gap.end - length;
      if (lo > hi || length < min) continue;
      const starts = new Set([
        Math.max(lo, Math.min(hi, r.time ?? lo)),
        lo,
        hi,
      ]);
      if (old?.start != null && old.start >= lo && old.start <= hi)
        starts.add(old.start);
      for (const start of starts) {
        const slot = { date: day.date, start, end: start + length };
        const remaining =
          day.reserved.length || wanted ? subtract(gaps, slot) : [];
        if (day.reserved.length && !roomFor(remaining, day.reserved)) continue;
        const cost =
          (wanted && !roomFor(remaining, wanted) ? 200 : 0) +
          (length < r.minutes && length !== existing
            ? 60
            : length !== desired
              ? 6
              : 0) +
          (r.time === undefined ? 0 : Math.abs(start - r.time) / 45) -
          (unchanged(row, slot)
            ? 20
            : old?.start === start && existing === length
              ? 2
              : 0);
        const candidate = { ...slot, row, cost, recovery: false };
        if (!best || cost < best.cost) best = candidate;
        if (!earliest || slot.end < earliest.end) earliest = candidate;
      }
    }
  }
  if (!best) return [];
  return multiple && earliest && earliest !== best ? [best, earliest] : [best];
}

type Path = { placed: Candidate[]; pending: Occurrence[]; cost: number };
type Anchor = { date: string; subtype?: string };

// Build plans chronologically across the whole period. Keep a bounded set
// of alternatives plus the earliest-finishing path, so a preferred late
// slot cannot crowd out a hard quota. Recovery can change subtype order.
function distribute(
  group: Group,
  rows: Occurrence[],
  days: Day[],
  anchors: Anchor[],
  clock: DeskClock,
) {
  const { routine: r, first, last } = group;
  const spacing = r.spacing ?? (r.period === "daily" ? 0 : 1);
  const recovery = r.recovery ?? 0;
  const canReorder =
    recovery &&
    (anchors.length || new Set(rows.map((o) => o.subtype)).size < rows.length);
  const span = dayNumber(last) - dayNumber(first);
  const missedToday =
    span > 0 &&
    rows.some(
      (o) =>
        o.status === "missed" &&
        (o.block?.date === clock.today ||
          o.record?.misses?.some((at) => at.startsWith(clock.today))),
    );
  const cache = new Map<string, Candidate[]>();
  let paths: Path[] = [{ placed: [], pending: rows, cost: 0 }];
  for (let step = 0; step < rows.length; step++) {
    const next: Path[] = [];
    const target =
      rows.length === 1 ? span / 2 : (step * span) / (rows.length - 1);
    for (const path of paths) {
      const previous = path.placed.at(-1);
      const seen = new Set<string | undefined>();
      for (const row of path.pending) {
        if (seen.has(row.subtype)) continue;
        if (seen.size && (!canReorder || seen.size >= 4)) break;
        seen.add(row.subtype);
        const pending = path.pending.filter((o) => o !== row);
        for (const day of days) {
          const dayIndex = dayNumber(day.date);
          if (previous && dayIndex - dayNumber(previous.date) < spacing)
            continue;
          if (
            anchors.some(
              (a) => Math.abs(dayNumber(a.date) - dayIndex) < spacing,
            )
          )
            continue;
          const sameDay =
            !spacing && day.date === previous?.date
              ? path.placed.filter((p) => p.date === day.date)
              : [];
          const key = row.id + "/" + day.date;
          let slots = sameDay.length ? undefined : cache.get(key);
          if (!slots) {
            slots = choices(
              row,
              day,
              sameDay,
              !spacing,
              group.reserve?.get(day.date),
            );
            if (!sameDay.length) cache.set(key, slots);
          }
          if (!slots.length) continue;
          const close = !!(
            recovery &&
            row.subtype &&
            (path.placed.some(
              (p) =>
                p.row.subtype === row.subtype &&
                dayIndex - dayNumber(p.date) < recovery,
            ) ||
              anchors.some(
                (a) =>
                  a.subtype === row.subtype &&
                  Math.abs(dayNumber(a.date) - dayIndex) < recovery,
              ))
          );
          const offset = dayIndex - dayNumber(first);
          // A catch-up request names the desired day. Prefer it to waiting
          // until tomorrow just to match a preferred time that has passed.
          const dayCost =
            (row.last < clock.today && day.date !== first ? 80 : 0) +
            (r.strategy === "front"
              ? offset * 4
              : r.strategy === "even"
                ? Math.abs(offset - target) * 8
                : 0) +
            (r.days?.length && !r.days.includes(weekday(day.date)) ? 28 : 0) +
            (missedToday && day.date === clock.today ? 90 : 0) +
            (close ? 100 : 0) +
            (seen.size - 1) * 24;
          for (const slot of slots) {
            next.push({
              placed: [...path.placed, { ...slot, recovery: close }],
              pending,
              cost: path.cost + dayCost + slot.cost,
            });
          }
        }
      }
    }
    if (!next.length) break;
    next.sort((a, b) => a.cost - b.cost);
    paths = next.slice(0, 16);
    const earliest = next.reduce((a, b) => {
      const x = a.placed.at(-1)!,
        y = b.placed.at(-1)!;
      return x.date < y.date || (x.date === y.date && x.end <= y.end) ? a : b;
    });
    if (!paths.includes(earliest)) paths.push(earliest);
  }
  return paths[0];
}

function planPeriod(
  data: RoutineData,
  group: Group,
  clock: DeskClock,
  rebalance: boolean,
  planning: ReadonlySet<string>,
): Path {
  const { routine, first, last } = group;
  const rows = group.rows.filter(
    (o) =>
      !o.completed &&
      !o.block?.completed &&
      !o.block?.inProgress &&
      !o.block?.timing &&
      o.block?.google?.source !== "import" &&
      !(o.block && isPausedOn(data.schedule, o.block.date, routine.id)) &&
      (o.status === "unscheduled" ||
        o.status === "missed" ||
        (rebalance &&
          o.status === "scheduled" &&
          o.block &&
          o.block.date >= first &&
          o.block.date <= last)),
  );
  if (!rows.length) return { placed: [], pending: [], cost: 0 };
  const moving = new Set(rows.map((row) => row.id));
  const items = afterRemoval(
    data.items,
    data.items.filter((i) => !i.routineKey || !moving.has(i.routineKey)),
    data.series,
  );
  const days = windows({ ...data, items }, first, last, clock, planning).filter(
    (day) => !isPausedOn(data.schedule, day.date, routine.id),
  );
  // A carried session may belong to a much older period. Space these by
  // their actual completion or booking dates, never by their original due dates.
  const pad = Math.max(routine.spacing ?? 1, routine.recovery ?? 0);
  const from = addDays(first, -pad),
    to = addDays(last, pad);
  const anchors: Anchor[] = [];
  const definition = {
    routines: [routine],
    items: [],
    series: [],
    boundaries: [],
  };
  function anchor(id: string, date: string) {
    if (moving.has(id) || date < from || date > to) return;
    const row = occurrenceById(definition, id, clock);
    if (row) anchors.push({ date, subtype: row.subtype });
  }
  for (const record of data.routineRecords ?? []) {
    if (record.completed) anchor(record.id, record.completed.slice(0, 10));
  }
  for (const item of data.items) {
    if (
      item.routineKey &&
      !item.completed &&
      (item.inProgress ||
        item.date > clock.today ||
        (item.date === clock.today &&
          item.end !== null &&
          item.end > clock.now))
    )
      anchor(item.routineKey, item.date);
  }
  const plan = distribute(group, rows, days, anchors, clock);
  // An incomplete replacement must never leave an old block underneath a
  // proposed move. Retry around existing bookings if one would be displaced.
  if (rebalance && plan.pending.some((row) => row.status === "scheduled"))
    return planPeriod(data, group, clock, false, planning);
  return plan;
}

function explanation(slot: Candidate) {
  const { row } = slot;
  const r = row.routine;
  let reason = "Fits around your other commitments.";
  if (row.status === "missed") reason = "Replaces a missed session.";
  else if (row.status === "scheduled")
    reason = "Rebalances the remaining sessions.";
  else if (r.days?.includes(weekday(slot.date)))
    reason =
      r.time === slot.start
        ? "Matches your preferred day and time."
        : "Fits on a preferred day.";
  else if (r.time === slot.start) reason = "Matches your preferred time.";
  else if (slot.date === row.last && row.first !== row.last)
    reason = "Fits on the last day before reset.";
  else if (r.strategy === "even" && r.count > 1)
    reason = "Spreads sessions across the period.";
  else if (r.strategy === "front" && slot.date < row.last)
    reason = "Keeps later days open.";
  return [
    reason,
    slot.end - slot.start < r.minutes
      ? "Shortened to " + duration(slot.end - slot.start) + "."
      : "",
    slot.recovery ? "Less recovery than preferred." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function preview(
  data: RoutineData,
  scope: Group[],
  clock: DeskClock,
  options: Options,
): Result {
  const result: Result = { moves: [], unplaced: [] };
  const planning = new Set(scope.flatMap((g) => g.rows.map((o) => o.id)));
  let board = data;
  for (const group of scope) {
    const { placed, pending } = planPeriod(
      board,
      group,
      clock,
      !!options.rebalance || !!options.occurrenceId,
      planning,
    );
    for (const row of pending)
      result.unplaced.push({
        id: row.id,
        reason:
          "No " +
          duration(row.routine.minimum ?? row.routine.minutes) +
          " opening fits by " +
          group.last +
          " with your commitments and spacing.",
      });
    const blocks: Item[] = [];
    for (const slot of placed) {
      const { row, date, start, end } = slot;
      if (unchanged(row, slot)) continue;
      result.moves.push({
        id: row.id,
        date,
        start,
        end,
        reason: explanation(slot),
      });
      blocks.push({
        id: row.block?.id ?? row.id,
        title: row.title,
        kind: "task",
        category: row.routine.category,
        routineKey: row.id,
        date,
        start,
        end,
      });
    }
    if (!blocks.length) continue;
    const ids = new Set(blocks.map((b) => b.routineKey));
    board = {
      ...board,
      items: afterRemoval(
        board.items,
        board.items.filter((i) => !ids.has(i.routineKey)),
        board.series,
      ).concat(blocks),
    };
  }
  return result;
}

// Preview only. Retry once when a preferred length or start may have
// split the only remaining window for a different routine. Accept a retry
// only if it gains sessions without displacing any other commitment.
export function planRoutines(
  data: RoutineData,
  date: string,
  clock: DeskClock,
  options: Options = {},
): Result {
  const scope = groups(data, date, clock, options);
  const plan = standalone(data, scope, clock, options);
  if (data.routines?.some((r) => r.placement)) {
    const start = monday(date),
      end = addDays(start, 6);
    const target =
      options.occurrenceId && occurrenceById(data, options.occurrenceId, clock);
    const seen = new Set<string>();
    for (const o of target ? [target] : occurrences(data, start, end, clock)) {
      const n = o.nested;
      if (
        !n?.issue ||
        n.date < clock.today ||
        (!target && (n.date < start || n.date > end)) ||
        (options.routineId && o.routine.id !== options.routineId)
      )
        continue;
      const key = n.parent + n.date;
      if (seen.has(key)) continue;
      seen.add(key);
      plan.unplaced.push({ id: o.id, reason: n.date + " · " + n.issue });
    }
  }
  return plan;
}

function standalone(
  data: RoutineData,
  scope: Group[],
  clock: DeskClock,
  options: Options,
) {
  const plan = preview(data, scope, clock, options);
  if (!plan.unplaced.length || !plan.moves.length || scope.length < 2)
    return plan;
  const missed = new Set(plan.unplaced.map((o) => o.id));
  const needs = new Map<string, number[]>();
  const retry = [...scope];
  for (let i = scope.length - 1; i >= 0; i--) {
    const group = scope[i];
    if (needs.size) retry[i] = { ...group, reserve: new Map(needs) };
    for (const row of group.rows) {
      if (!missed.has(row.id)) continue;
      const day = plan.moves.find(
        (m) =>
          m.date >= group.first &&
          m.date <= group.last &&
          !group.rows.some((o) => o.id === m.id),
      )?.date;
      if (day)
        needs.set(day, [
          ...(needs.get(day) ?? []),
          row.routine.minimum ?? row.routine.minutes,
        ]);
    }
  }
  if (!needs.size) return plan;
  const alternative = preview(data, retry, clock, options);
  return alternative.unplaced.length < missed.size &&
    alternative.unplaced.every((o) => missed.has(o.id))
    ? alternative
    : plan;
}
