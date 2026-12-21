import {
  addDays,
  continuesOvernight,
  effectiveEnd,
  monday,
  TODAY,
  type Item,
} from "./planner.ts";
import {
  anchorItem,
  canonicalItems,
  sourceItem,
  profileFor,
  isPausedOn,
  projectItem,
  type Schedule,
} from "./schedule.ts";
import { withRoutines } from "./boundaries.ts";
import type { DeskClock } from "./clock.ts";
import { projectNeeds, type RoutineData } from "./flexible.ts";

export type RepeatRule = {
  frequency: "daily" | "weekdays" | "weekly" | "monthly";
  interval: number;
  days?: number[]; // Monday = 0
  until?: string; // Inclusive
  missed: "expire" | "catch-up";
};
export type RepeatScope = "one" | "following";
export type RepeatAction = "skip" | "pause" | "resume" | "delete";

export type Series = {
  id: string;
  template: Item;
  rule: RepeatRule;
  anchor: string;
  skipped: string[];
  pausedAfter?: string;
  pauses?: [string, string][];
  from?: string; // Protect history when this segment started with a split.
  before?: string; // Exclusive boundary when a later edit splits the series.
};

export const repeatFor = (series: Series[], item: Item) =>
  series.find((s) => s.id === item.seriesId)?.rule;

export const isPaused = (series: Series[], item: Item) =>
  !!series.find((s) => s.id === item.seriesId)?.pausedAfter;

export const pausedItems = (series: Series[]) =>
  series.filter((s) => s.pausedAfter).map((s) => s.template);

export const isExpired = (item: Item, today = TODAY) =>
  item.kind === "task" &&
  !item.completed &&
  item.missed === "expire" &&
  item.date < today;

function valid(date: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(date) &&
    !isNaN(Date.parse(date)) &&
    addDays(date, 0) === date
  );
}

export function repeatProblem(rule: RepeatRule | undefined, date: string) {
  if (!rule) return "";
  if (!valid(date)) return "Choose a start date.";
  if (
    !Number.isInteger(rule.interval) ||
    rule.interval < 1 ||
    rule.interval > 99
  )
    return "Choose an interval from 1 to 99.";
  if (
    rule.frequency === "weekly" &&
    !rule.days?.some((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  )
    return "Choose at least one weekday.";
  if (rule.until && (!valid(rule.until) || rule.until < date))
    return "Choose an end date on or after the start.";
  return "";
}

const distance = (from: string, to: string) =>
  (Date.parse(to) - Date.parse(from)) / 86400000;
export const weekday = (date: string) => (new Date(date).getUTCDay() + 6) % 7;

function scheduled(rule: RepeatRule, anchor: string, date: string) {
  if (rule.until && date > rule.until) return false;
  switch (rule.frequency) {
    case "daily":
      return distance(anchor, date) % rule.interval === 0;
    case "weekdays":
      return weekday(date) < 5;
    case "weekly":
      return (
        !!rule.days?.includes(weekday(date)) &&
        distance(monday(anchor), monday(date)) % (7 * rule.interval) === 0
      );
    case "monthly": {
      const [year, month, day] = date.split("-").map(Number);
      const [y, m, d] = anchor.split("-").map(Number);
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return (
        ((year - y) * 12 + month - m) % rule.interval === 0 &&
        day === Math.min(d, lastDay)
      );
    }
  }
}

// The chosen date is always a real first item, even when it falls outside
// the selected weekdays. The preview lists the subsequent occurrences.
export function nextDates(
  rule: RepeatRule,
  date: string,
  limit = 3,
  original?: Series,
  pivot?: string,
) {
  const dates: string[] = [];
  if (repeatProblem(rule, date)) return dates;
  const anchor = cadenceAnchor(original, pivot, rule, date);
  const last = rule.until || "2100-12-31";
  for (
    let day = addDays(date, 1);
    dates.length < limit &&
    day <= last &&
    (!original?.pausedAfter || day <= original.pausedAfter) &&
    (!original?.before || day < original.before);
    day = addDays(day, 1)
  ) {
    if (original && suppressed(original, day)) continue;
    if (scheduled(rule, anchor, day)) dates.push(day);
  }
  return dates;
}

function cadenceAnchor(
  old: Series | undefined,
  pivot: string | undefined,
  rule: RepeatRule,
  date: string,
) {
  return old &&
    old.rule.frequency === rule.frequency &&
    old.rule.interval === rule.interval &&
    pivot === date
    ? old.anchor
    : date;
}

function suppressed(s: Series, date: string) {
  return (
    (s.pausedAfter && date > s.pausedAfter) ||
    s.pauses?.some(([after, until]) => date > after && date < until) ||
    s.skipped.includes(date)
  );
}

function allowed(s: Series, date: string) {
  return (
    date >= s.template.date &&
    (!s.before || date < s.before) &&
    !suppressed(s, date) &&
    (date === s.template.date || scheduled(s.rule, s.anchor, date))
  );
}

function occurrence(s: Series, date: string): Item {
  const t = s.template;
  return anchorItem({
    ...t,
    id: date === t.date ? t.id : s.id + "/" + date,
    date,
    occurrence: date,
    due: t.due ? addDays(t.due, distance(t.date, date)) : undefined,
  });
}

// A missed checklist can need attention before its calendar week is opened.
// Only fill the opted-in series, and use original dates to avoid resurrecting
// a skipped, moved or completed item.
export function fillCatchUp(
  items: Item[],
  series: Series[],
  today = TODAY,
  schedule?: Schedule,
) {
  const added: Item[] = [];
  for (const s of series) {
    if (
      s.rule.missed !== "catch-up" ||
      s.template.kind !== "task" ||
      s.template.date >= today
    )
      continue;
    const existing = new Set(
      items.filter((i) => i.seriesId === s.id).map((i) => i.occurrence),
    );
    for (
      let day = s.template.date;
      day < today &&
      (!s.before || day < s.before) &&
      (!s.pausedAfter || day <= s.pausedAfter) &&
      (!s.rule.until || day <= s.rule.until);
      day = addDays(day, 1)
    ) {
      if (!existing.has(day) && allowed(s, day) && !paused(schedule, s, day))
        added.push(occurrence(s, day));
    }
  }
  return added.length ? items.concat(added) : items;
}

// Calendar drops, flex placement, and other direct planner edits may bypass
// the item editor. Treat them like explicit one-off exceptions, too.
function protectedItem(item: Item, series: Series) {
  item = sourceItem(item);
  if (
    item.completed ||
    item.inProgress ||
    item.exception ||
    !item.occurrence ||
    item.date !== item.occurrence
  )
    return true;
  const expected = occurrence(series, item.occurrence);
  const fields = [
    "start",
    "end",
    "title",
    "category",
    "kind",
    "minutes",
    "due",
    "companion",
    "short",
  ] as const;
  return fields.some((key) => item[key] !== expected[key]);
}

export function seriesProblem(
  series: Series[],
  draft: Item,
  scope: RepeatScope,
  items: Item[],
) {
  const old = series.find((s) => s.id === draft.seriesId);
  if (!old || scope === "one") return "";
  const pivot = draft.occurrence ?? draft.date;
  if (old.before && (pivot >= old.before || draft.date >= old.before))
    return "Choose a date before the next series starts.";
  if (
    (old.from && draft.date < old.from) ||
    (draft.date < pivot && pivot > old.template.date)
  )
    return "Choose this date or later to preserve earlier occurrences.";
  if (
    old.pausedAfter &&
    (pivot > old.pausedAfter || draft.date > old.pausedAfter)
  )
    return "Resume the series before changing future dates.";
  if (draft.date === pivot) return "";
  if (suppressed(old, draft.date))
    return "That date was skipped. Choose a different day.";
  const collision = items.some(
    (i) =>
      i.id !== draft.id &&
      i.seriesId === old.id &&
      (i.occurrence === draft.date || i.date === draft.date) &&
      protectedItem(i, old),
  );
  return collision
    ? "A completed or individually edited occurrence already uses this date."
    : "";
}

// The original slot is the identity, even when an occurrence has moved to
// another week. Existing rows are never overwritten during navigation.
export function materialize(
  items: Item[],
  series: Series[],
  date: string,
): Item[] {
  if (!series.length || !valid(date)) return items;
  const first = monday(date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const added = missingOccurrences(items, series, days);
  // Monday can start with the end of an unvisited Sunday's occurrence.
  const overnight = series.filter(
    (s) => !s.template.timing && continuesOvernight(s.template),
  );
  // A source date in a neighboring week can enter this one after conversion.
  const anchored = series.filter((s) => s.template.timing);
  if (anchored.length)
    added.push(
      ...missingOccurrences(
        items,
        anchored,
        [-2, -1, 7, 8].map((n) => addDays(first, n)),
      ),
    );
  if (overnight.length)
    added.push(...missingOccurrences(items, overnight, [addDays(first, -1)]));
  return added.length ? [...items, ...added] : items;
}

function missingOccurrences(items: Item[], series: Series[], days: string[]) {
  if (!series.length || !days.length) return [];
  const occupied = new Set(
    items.filter((i) => i.seriesId).map((i) => i.seriesId + "/" + i.occurrence),
  );
  const added: Item[] = [];
  for (const s of series) {
    for (const day of days) {
      if (!occupied.has(s.id + "/" + day) && allowed(s, day))
        added.push(occurrence(s, day));
    }
  }
  return added;
}

// A deletion opens a gap. Keep the previous displayed end only if its
// anchor disappeared and no remaining start gives the same or earlier end.
// A repeat may exist only in the calendar projection. Persist only the
// affected occurrence, never its template or the entire generated week.
export function preservedEnds(
  before: Item[],
  after: Item[],
  series: Series[] = [],
) {
  const ids = new Set(after.map((i) => i.id));
  const days = new Map<
    string,
    { lost: Set<number>; before: Item[]; after: Item[] }
  >();
  const pinned = new Map<string, Item>();
  for (const row of before) {
    if (ids.has(row.id) || row.start === null || row.kind === "routine")
      continue;
    if (!days.has(row.date))
      days.set(row.date, { lost: new Set(), before: [], after: [] });
    days.get(row.date)!.lost.add(row.start);
  }
  if (!days.size) return pinned;
  for (const row of before) days.get(row.date)?.before.push(row);
  for (const row of after) days.get(row.date)?.after.push(row);
  for (const row of missingOccurrences(after, series, [...days.keys()])) {
    const day = days.get(row.date)!;
    day.before.push(row);
    day.after.push(row);
  }
  for (const day of days.values()) {
    const previous = new Map(day.before.map((row) => [row.id, row]));
    for (const row of day.after) {
      const old = previous.get(row.id);
      if (
        row.kind === "routine" ||
        row.google?.source === "import" ||
        row.end !== null ||
        row.start === null ||
        old?.start !== row.start ||
        old.end !== null
      )
        continue;
      const end = effectiveEnd(old, day.before);
      if (
        end === null ||
        !day.lost.has(end) ||
        (effectiveEnd(row, day.after) ?? Infinity) <= end
      )
        continue;
      const saved = { ...row, end, ...(row.seriesId && { exception: true }) };
      pinned.set(row.id, row.timing ? anchorItem(saved) : saved);
    }
  }
  return pinned;
}

export function afterRemoval(before: Item[], after: Item[], series?: Series[]) {
  const pinned = preservedEnds(before, after, series);
  if (!pinned.size) return after;
  const result = after.map((row) => {
    const saved = pinned.get(row.id);
    pinned.delete(row.id);
    return saved ?? row;
  });
  return result.concat([...pinned.values()]);
}

function workout(series: Series) {
  return /^workouts?\b/i.test(series.template.title);
}
function paused(schedule: Schedule | undefined, series: Series, date: string) {
  if (series.template.timing) return false;
  return (
    isPausedOn(schedule, date, series.id) ||
    (workout(series) && isPausedOn(schedule, date, "workouts"))
  );
}

// Project from source wall clocks every time. Stored occurrences can have
// already been opened in another zone, week, or profile.
export function resolveItems(
  items: Item[],
  series: Series[],
  schedule?: Schedule,
) {
  if (!schedule && !items.some((i) => i.timing || i.originalTime)) return items;
  const byId = new Map(series.map((s) => [s.id, s]));
  const visible: Item[] = [];
  for (const raw of canonicalItems(items)) {
    let item = raw;
    const definition = item.seriesId && byId.get(item.seriesId);
    if (definition && !item.timing && !protectedItem(item, definition)) {
      if (paused(schedule, definition, item.date)) continue;
      const overrides = profileFor(schedule, item.date)?.activities;
      const active = overrides?.filter(
        (a) => !a.days || a.days.includes(weekday(item.date)),
      );
      const rule =
        active?.findLast((a) => a.seriesId === definition.id) ??
        (workout(definition) &&
          active?.findLast((a) => a.seriesId === "workouts"));
      if (rule) {
        const { date, start, end } = item;
        item = {
          ...item,
          start: rule.start,
          end: rule.end,
          originalTime: { date, start, end },
        };
      }
    }
    visible.push(projectItem(item, schedule));
  }
  return visible;
}

export function itemsOn(data: RoutineData, date: string, clock?: DeskClock) {
  const blocks = withRoutines(
    resolveItems(
      materialize(data.items, data.series, date),
      data.series,
      data.schedule,
    ),
    date,
    data.boundaries,
    data.schedule,
  );
  return clock ? projectNeeds(data, blocks, date, clock) : blocks;
}

function standalone(item: Item): Item {
  const copy = { ...item };
  delete copy.seriesId;
  delete copy.occurrence;
  delete copy.exception;
  delete copy.missed;
  return copy;
}

function upsert(items: Item[], draft: Item) {
  return items.some((i) => i.id === draft.id)
    ? items.map((i) => (i.id === draft.id ? draft : i))
    : [...items, draft];
}

export function saveRepeat(
  items: Item[],
  series: Series[],
  draft: Item,
  rule?: RepeatRule,
  scope: RepeatScope = "one",
) {
  const old = series.find((s) => s.id === draft.seriesId);
  if (old && scope === "one") {
    const changed = { ...draft, exception: true };
    return { items: upsert(items, changed), series };
  }
  if (!old && !rule) return { items: upsert(items, draft), series };
  if (
    repeatProblem(rule, draft.date) ||
    seriesProblem(series, draft, scope, items)
  )
    return { items, series };

  const pivot = draft.occurrence ?? draft.date;
  const id = "series-" + series.length;
  const weeks = new Set([monday(draft.date)]);
  const current = standalone(draft);
  if (rule) {
    current.seriesId = id;
    current.occurrence = draft.date;
    current.missed = rule.missed;
  }
  let updated = items;
  let next = series;
  if (old) {
    // Split rather than rewriting a historical template. Keep the original
    // identity of skipped/moved dates so they cannot silently grow back.
    next = series.map((s) =>
      s === old ? { ...s, before: pivot, pausedAfter: undefined } : s,
    );
    updated = [];
    for (const i of items) {
      if (i.id === draft.id) continue;
      if (i.seriesId !== old.id || !i.occurrence || i.occurrence < pivot) {
        updated.push(i);
      } else if (protectedItem(i, old)) {
        updated.push(
          rule ? { ...i, seriesId: id, exception: true } : standalone(i),
        );
      } else {
        weeks.add(monday(i.occurrence));
      }
    }
  }
  updated = upsert(updated, current);
  if (rule) {
    next = [
      ...next,
      {
        id,
        // A new checklist is independent of the source page and its status.
        template: {
          ...current,
          timing: current.timing
            ? { zone: current.timing.zone, endZone: current.timing.endZone }
            : undefined,
          source: undefined,
          inProgress: undefined,
          completed: undefined,
        },
        anchor: cadenceAnchor(old, pivot, rule, draft.date),
        rule,
        skipped: old?.skipped.filter((day) => day >= pivot) ?? [],
        from: old && pivot > old.template.date ? pivot : old?.from,
        before: old?.before,
        pausedAfter: old?.pausedAfter,
        pauses: old?.pauses,
      },
    ];
  }
  for (const week of weeks) updated = materialize(updated, next, week);
  return { items: updated, series: next };
}

export function changeRepeat(
  items: Item[],
  series: Series[],
  item: Item,
  action: RepeatAction,
  effectiveDate = TODAY,
) {
  const old = series.find((s) => s.id === item.seriesId);
  if (!old) return { items, series };
  const pivot = item.occurrence ?? item.date;
  const changed = { ...old };
  let updated = items;
  if (action === "skip") {
    changed.skipped = [...old.skipped, pivot];
    updated = items.filter((i) => i.id !== item.id);
  } else if (action === "resume") {
    if (!old.pausedAfter) return { items, series };
    if (effectiveDate > old.pausedAfter)
      changed.pauses = [
        ...(old.pauses ?? []),
        [old.pausedAfter, effectiveDate],
      ];
    changed.pausedAfter = undefined;
  } else {
    if (action === "pause") {
      if (old.pausedAfter) return { items, series };
      changed.pausedAfter = pivot;
    } else {
      changed.before =
        old.pausedAfter && old.pausedAfter < pivot
          ? addDays(old.pausedAfter, 1)
          : pivot;
      changed.pausedAfter = undefined;
    }
    updated = items.flatMap((i) => {
      if (i.seriesId !== old.id || !i.occurrence || i.occurrence < pivot)
        return [i];
      if (i.id === item.id) {
        if (action === "pause") return [i];
        return i.completed ? [standalone(i)] : [];
      }
      if (!protectedItem(i, old)) return [];
      return [action === "pause" ? i : standalone(i)];
    });
  }
  const next = series.map((s) => (s === old ? changed : s));
  if (action === "skip" || action === "delete") {
    // A later dated item can already exist even if the owner has never
    // opened its week, so account for a disappearing repeat on that day.
    const dates = new Set([pivot]);
    if (action === "delete") {
      for (const row of updated)
        if (row.date > pivot && row.start !== null && row.end === null)
          dates.add(row.date);
    }
    const missing = missingOccurrences(items, [old], [...dates]);
    updated = afterRemoval(items.concat(missing), updated, next);
  }
  return {
    items: materialize(
      updated,
      next,
      action === "resume" ? effectiveDate : item.date,
    ),
    series: next,
  };
}
