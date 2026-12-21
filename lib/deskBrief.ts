import {
  addDays,
  capacity,
  conflicts,
  dayItems,
  effectiveEnd,
  monday,
  type Item,
} from "./planner.ts";
import type { DeskClock } from "./clock.ts";
import type { Reading } from "./extrasData.ts";
import { itemsOn } from "./recurrence.ts";
import { searchShelf } from "./shelf.ts";
import { deadlines, targetProgress, type Collections } from "./taskPlan.ts";

export type BriefData = Parameters<typeof itemsOn>[0] & Collections;

// These projections stay in the owner's browser. MCP has a separate,
// limited view of dates and planner data, with no access to personal goals.
export function briefDay(data: BriefData, date: string, clock: DeskClock) {
  const rows = itemsOn(data, date, clock);
  const day = dayItems(rows, date);
  const pool = capacity(day, date, clock);
  const from = date === clock.today ? clock.now : date < clock.today ? 1440 : 0;
  const pending = day.filter((i) => !i.completed && i.kind !== "routine");
  const end = (i: Item) => effectiveEnd(i, day);
  const later = pending.filter(
    (i) => i.start !== null && Math.min(1440, end(i) ?? 1440) > from,
  );
  const current = later.filter((i) => i.start! <= from && end(i) !== null);
  const next = later.find((i) => i.start! > from);
  const lastOpen = day.find((i) => i.start !== null && end(i) === null);
  const overlap = later.find((i) => conflicts(day, i).length);
  const deadlineMap = deadlines({ ...data, items: rows });
  const due = deadlineMap.get(date) ?? [];
  const waiting = (data.inbox ?? [])
    .filter((i) => !i.completed && i.due && i.due <= date)
    .sort((a, b) => a.due!.localeCompare(b.due!));
  const goals = (data.weekly ?? [])
    .filter((g) => !g.paused && g.since <= date)
    .map((goal) => ({ goal, ...targetProgress(goal, rows, date) }))
    .filter((g) => g.left > 0);
  // Never rely on time beyond a start that has no known end, including
  // inserting work that would silently set the end of a preceding item.
  const gaps = pool.gaps
    .map((g) => ({ ...g, end: Math.min(g.end, lastOpen?.start ?? 1440) }))
    .filter((g) => g.end > g.start);
  const open = Math.max(
    0,
    gaps.reduce((sum, g) => sum + g.end - g.start, 0) - pool.reserved,
  );
  const longest = Math.max(0, ...gaps.map((g) => g.end - g.start));
  return {
    day,
    rows,
    pool,
    open,
    longest,
    current,
    next,
    overlap,
    waiting,
    goals,
    due,
    lastOpen,
    later,
    date,
    from,
  };
}

export function briefWeek(data: BriefData, date: string, clock: DeskClock) {
  const first = monday(date);
  return Array.from({ length: 7 }, (_, offset) => {
    const d = addDays(first, offset);
    const { pool, open, longest, due, overlap } = briefDay(data, d, clock);
    return {
      date: d,
      open,
      longest,
      due: due.length,
      clash: !!overlap,
      uncertain: pool.uncertain,
    };
  });
}

export function shelfFit(shelf: Reading[], brief: ReturnType<typeof briefDay>) {
  const active = shelf.filter(
    (r) => !brief.day.some((i) => i.shelfId === r.id),
  );
  for (const walk of brief.later) {
    if (
      walk.shelfId ||
      walk.companion ||
      walk.google?.source === "import" ||
      !/\b(walk(ing)?|run(ning)?|gym|commute|jog|bike ride)\b/i.test(walk.title)
    )
      continue;
    const end = effectiveEnd(walk, brief.day);
    if (end === null || walk.start === null) continue;
    const [podcast] = searchShelf(active, {
      kind: "Podcast",
      minutes: end - Math.max(walk.start, brief.from),
      limit: 1,
    });
    if (podcast) return { reading: podcast, walk };
  }
  const minutes = Math.min(brief.open, brief.longest);
  if (minutes < 10 || brief.pool.uncertain) return;
  const [reading] = searchShelf(active, { minutes, limit: 1 });
  if (reading)
    return { reading, minutes: reading.minutes ?? Math.min(20, minutes) };
}

// Only apply a complete, unchanged preview to the projected day. This is an
// owner interaction. No external client can post to this helper.
export function moveDay(
  items: Item[],
  date: string,
  moves: { id: string; start: number; end: number }[],
) {
  const byId = new Map(moves.map((m) => [m.id, m]));
  if (!moves.length || byId.size !== moves.length) return;
  const before = dayItems(items, date);
  const next = before.map((row) => {
    const move = byId.get(row.id);
    if (!move) return row;
    if (
      row.completed ||
      row.timing ||
      row.reviewZone ||
      row.seriesId ||
      row.routineKey ||
      row.inProgress ||
      row.kind === "event" ||
      row.kind === "routine" ||
      row.google?.source === "import" ||
      !Number.isInteger(move.start) ||
      !Number.isInteger(move.end) ||
      move.start < 0 ||
      move.end <= move.start ||
      move.end > 1440
    )
      return row;
    return { ...row, start: move.start, end: move.end };
  });
  if (next.filter((row, i) => row !== before[i]).length !== moves.length)
    return;
  for (const row of next) {
    if (byId.has(row.id)) {
      if (conflicts(next, row).length) return;
    } else if (
      row.start !== null &&
      row.end === null &&
      effectiveEnd(row, next) !== effectiveEnd(row, before)
    )
      return;
  }
  const updates = new Map(
    next.filter((i) => byId.has(i.id)).map((i) => [i.id, i]),
  );
  return items.map((i) => updates.get(i.id) ?? i);
}
