import { DEFAULT_TIME_ZONE, DEMO_CLOCK, type DeskClock } from "./clock.ts";
import type { NestedGroup } from "./nested.ts";

// Dates are ISO calendar days, times are local minutes since midnight.
// Seeds are created once at module evaluation, before browser initialization.
export const DEMO_TODAY = DEMO_CLOCK.today;
export const DEMO_NOW = DEMO_CLOCK.now;
export let TODAY = DEMO_TODAY;
export let NOW = DEMO_NOW;
export let LIVE_CLOCK = false;
export let CLOCK_ZONE = DEFAULT_TIME_ZONE;

export function setPlannerClock(clock: DeskClock, live: boolean, zone: string) {
  if (typeof window === "undefined") return;
  TODAY = clock.today;
  NOW = clock.now;
  LIVE_CLOCK = live;
  CLOCK_ZONE = zone;
}

export const clockTitle = () => (LIVE_CLOCK ? CLOCK_ZONE : "Sample clock");

// Category names are shared across all planner views, including custom ones.
export type Category = string;
export const categories: Category[] = [
  "Health",
  "Personal",
  "Content",
  "Work",
  "Social",
  "Routine",
  "Learning",
];

export type Item = {
  // Floating items have no timing metadata. Recurring templates omit instants.
  timing?: {
    zone: string;
    endZone?: string;
    instant?: string;
    endInstant?: string;
  };
  reviewZone?: boolean;
  originalTime?: { date: string; start: number | null; end: number | null };
  // Display only. Edits on the arrival day belong to the original event.
  continuationOf?: Item;
  // Display-only children, never separate calendar items.
  nesting?: NestedGroup;
  routineKey?: string;
  // Temporary daily reservations on a projected morning boundary only.
  routineNeeds?: number[];
  inProgress?: boolean;
  source?: {
    id: string;
    url: string;
    start: string;
    end: string | null;
    status: string;
    category: string;
    notes?: string;
  };
  id: string;
  date: string;
  title: string;
  start: number | null;
  end: number | null; // Minutes from date's midnight, possibly > 1440 for events.
  category: Category;
  kind: "task" | "event" | "routine" | "flex";
  completed?: string;
  due?: string;
  minutes?: number;
  short?: string;
  companion?: string;
  shelfId?: string;
  // Work sessions share task-level fields but keep independent slots and IDs.
  taskId?: string;
  targetId?: string;
  google?: {
    source: "import" | "published";
    calendarId: string;
    eventId: string;
    [key: string]: unknown;
  };
  seriesId?: string;
  occurrence?: string;
  missed?: "expire" | "catch-up";
  exception?: boolean;
};

// UTC arithmetic keeps calendar-day math independent of the device's time zone.
export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function monday(date: string): string {
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

export function label(
  date: string,
  opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
  },
): string {
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", {
    ...opts,
    timeZone: "UTC",
  });
}

export function time(min: number): string {
  const hour = Math.floor(min / 60) % 24;
  return `${hour % 12 || 12}:${String(min % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function duration(min: number): string {
  const hours = Math.floor(Math.abs(min) / 60);
  const minutes = Math.abs(min) % 60;
  const parts = [];
  if (hours) parts.push(hours + "h");
  if (minutes || !hours) parts.push(minutes + "m");
  return (min < 0 ? "-" : "") + parts.join(" ");
}

export function canMove(item: Item) {
  return (
    item.kind !== "routine" &&
    item.google?.source !== "import" &&
    !(item.routineKey && item.completed)
  );
}

export function continuesOvernight(item: Item) {
  return (
    (item.kind === "event" || !!item.timing) &&
    item.start !== null &&
    (item.end ?? 0) > 1440
  );
}

// Keep a single stored item. Only day views need a slice after midnight.
export function continuation(item: Item): Item | undefined {
  if (!continuesOvernight(item)) return;
  return {
    ...item,
    date: addDays(item.date, 1),
    start: 0,
    end: item.end! - 1440,
    continuationOf: item,
  };
}

function itemsForDate(items: Item[], date: string) {
  const day = items.filter((item) => item.date === date);
  let previous: string | undefined;
  for (const item of items) {
    if (item.date >= date || !continuesOvernight(item)) continue;
    previous ??= addDays(date, -1);
    if (item.date === previous && !day.some((row) => row.id === item.id))
      day.push(continuation(item)!);
  }
  return day;
}

export function dayItems(items: Item[], date: string): Item[] {
  return itemsForDate(items, date).sort(
    (a, b) => (a.start ?? Infinity) - (b.start ?? Infinity),
  );
}

// Derive this from the whole day's schedule. Deletion saves any end that
// would lose its anchor before the next render (see afterRemoval).
export function effectiveEnd(item: Item, items: Item[]): number | null {
  if (item.end !== null || item.start === null || item.kind === "routine")
    return item.end;
  let end: number | null = null;
  for (const next of items) {
    if (
      next.date === item.date &&
      next.id !== item.id &&
      next.kind !== "routine" &&
      next.start !== null &&
      next.start > item.start &&
      (end === null || next.start < end)
    )
      end = next.start;
  }
  return end;
}

export function timeRange(item: Item, items: Item[]) {
  if (item.start === null) return "Anytime";
  const end = effectiveEnd(item, items);
  const range = time(item.start) + (end === null ? "" : " – " + time(end));
  if (item.continuationOf)
    return range + " · From " + label(item.continuationOf.date);
  return range + (continuesOvernight(item) ? " (+1 day)" : "");
}

type Interval = { start: number; end: number };

function interval(item: Item, day: Item[]): Interval | null {
  const { start } = item;
  const end = effectiveEnd(item, day);
  return start !== null && end !== null && end > start ? { start, end } : null;
}

export function conflicts(items: Item[], item: Item): Item[] {
  if (item.start === null) return [];
  const hits = dayConflicts(items, item);
  const next = continuation(item);
  if (next) {
    for (const other of dayConflicts(items, next))
      if (!hits.some((hit) => hit.id === other.id)) hits.push(other);
  }
  return hits;
}

function dayConflicts(items: Item[], item: Item): Item[] {
  const others = itemsForDate(items, item.date).filter(
    (other) => other.id !== item.id,
  );
  const target = interval(item, others);
  if (!target) {
    const start = item.start!;
    return others.filter(
      (i) =>
        i.nesting &&
        i.start !== null &&
        i.end !== null &&
        i.start <= start &&
        start < i.end,
    );
  }
  // Check the proposed schedule without the item's previous position.
  const day = [...others, item];
  return others.filter((other) => {
    if (other.start === null || other.start >= target.end) return false;
    // An earlier inferred span ends at or before this new user start.
    if (
      other.end === null &&
      other.start < target.start &&
      item.kind !== "routine"
    )
      return false;
    const span = interval(other, day);
    if (!span && item.nesting) return other.start >= target.start;
    return span !== null && span.end > target.start;
  });
}

// Reservations track placed minutes separately from calendar conflicts.
export function unplacedMinutes(item: Item, end: number | null, today = TODAY) {
  if (item.kind !== "flex" || item.completed || item.date < today) return 0;
  const placed =
    item.start !== null && end !== null ? Math.max(0, end - item.start) : 0;
  if (item.minutes === undefined && !placed) return null;
  return Math.max(0, (item.minutes ?? 0) - placed);
}

export function capacity(
  items: Item[],
  date: string,
  clock: DeskClock = { today: TODAY, now: NOW },
) {
  const day = dayItems(items, date);
  const morning = day.find((item) => item.id === "morning-" + date);
  // An evening whose wind-down starts after midnight is open until the
  // clock rolls over. Tomorrow's column owns any remaining minutes.
  const until =
    day.find((item) => item.id === "wind-" + date)?.start ??
    (morning ? 1440 : 23 * 60);
  const morningEnd = morning?.end ?? 8 * 60;
  const beforeSleep =
    day.find((item) => item.id === "wind-carry-" + date)?.start ?? 0;
  const from =
    date < clock.today
      ? 1440
      : date === clock.today
        ? clock.now
        : beforeSleep > 0
          ? 0
          : morningEnd;
  const gaps: Interval[] = [];
  let cursor = from;
  let reserved = 0;
  let uncertain = false;

  for (const item of day) {
    const span = interval(item, day);
    if (item.kind === "routine" && date >= clock.today)
      for (const need of item.routineNeeds ?? []) reserved += need;
    const remaining = unplacedMinutes(item, span?.end ?? null, clock.today);
    if (remaining === null) uncertain = true;
    else reserved += remaining;
    if (!span) {
      if (
        (item.start !== null || item.end !== null) &&
        (item.start ?? 0) < until &&
        (item.end ?? 1440) > from
      )
        uncertain = true;
      continue;
    }
    // Sweep in start order. Advancing to the furthest occupied endpoint
    // counts overlapping blocks once and keeps the gaps independent.
    if (span.end <= cursor || span.start >= until) continue;
    if (cursor < span.start) gaps.push({ start: cursor, end: span.start });
    cursor = span.end;
  }
  if (cursor < until) gaps.push({ start: cursor, end: until });
  const total = gaps.reduce((sum, gap) => sum + gap.end - gap.start, 0);
  const committed = Math.max(0, until - from) - total;
  return {
    gaps,
    total,
    committed,
    reserved,
    free: total - reserved,
    until,
    uncertain,
  };
}

export function routines(date: string): Item[] {
  const base = { date, kind: "routine", category: "Routine" } as const;
  return [
    { ...base, id: "sleep-" + date, title: "Sleep", start: 0, end: 420 },
    {
      ...base,
      id: "morning-" + date,
      title: "Screen-free morning",
      short: "Morning",
      start: 420,
      end: 480,
    },
    {
      ...base,
      id: "wind-" + date,
      title: "Wind down",
      short: "Unwind",
      start: 1380,
      end: 1440,
    },
  ];
}

// Decimal hours keep the sample week easy to read. Only the seeds use them.
function block(
  day: number,
  id: string,
  start: number,
  end: number,
  category: Category,
  title: string,
  short: string,
  kind: Item["kind"] = "task",
): Item {
  return {
    id,
    date: addDays(TODAY, day),
    start: start * 60,
    end: end * 60,
    category,
    title,
    short,
    kind,
  };
}

export const seed: Item[] = [
  ...Array.from({ length: 8 }, (_, i) =>
    routines(addDays(TODAY, i - 1)),
  ).flat(),
  block(-1, "yesterday", 17, 17.5, "Work", "Send meeting notes", "Notes"),

  {
    ...block(0, "workout", 8, 9, "Health", "Morning workout", "Workout"),
    completed: TODAY + "T09:00",
  },
  {
    ...block(0, "design", 10, 12, "Work", "Design review", "Design"),
    completed: TODAY + "T12:00",
  },
  block(0, "lunch", 13, 14, "Personal", "Lunch break", "Lunch", "event"),
  {
    ...block(0, "walk", 14.25, 15, "Health", "Walk", "Walk"),
    companion: "Podcast",
    completed: TODAY + "T15:00",
  },
  block(0, "draft", 15.5, 16.5, "Content", "Draft LinkedIn post", "LinkedIn"),
  block(0, "oro", 17, 18, "Work", "Oro call", "Oro call", "event"),
  block(0, "dinner", 19, 20.5, "Social", "Dinner with Mia", "Dinner", "event"),
  block(0, "demo", 21.5, 22, "Work", "Prep demo", "Demo"),
  {
    id: "reading",
    date: TODAY,
    kind: "flex",
    title: "Reading",
    category: "Learning",
    start: null,
    end: null,
    minutes: 20,
  },
  {
    id: "x",
    date: TODAY,
    kind: "flex",
    title: "X",
    category: "Content",
    start: null,
    end: null,
    minutes: 25,
  },

  block(1, "pilates", 9, 10, "Health", "Pilates class", "Pilates", "event"),
  block(1, "focus", 10.5, 12.5, "Work", "Deep work", "Focus"),
  block(
    1,
    "coffee",
    13.5,
    14.5,
    "Social",
    "Coffee with Ella",
    "Coffee",
    "event",
  ),
  block(1, "film", 15, 16.5, "Content", "Film a short video", "Film"),
  block(1, "book", 18, 19, "Learning", "Book club", "Books", "event"),
  block(
    1,
    "pottery",
    20,
    21.5,
    "Personal",
    "Pottery class",
    "Pottery",
    "event",
  ),

  block(2, "writing", 8.5, 10.5, "Content", "Write newsletter", "Write"),
  block(2, "yoga", 11.5, 12.5, "Health", "Yoga", "Yoga"),
  block(2, "review", 13, 15, "Work", "Oro product review", "Oro", "event"),
  block(2, "groceries", 16, 17, "Personal", "Get groceries", "Shop"),
  block(
    2,
    "dinner-wed",
    18,
    20,
    "Social",
    "Dinner with friends",
    "Dinner",
    "event",
  ),
  {
    id: "proposal",
    date: addDays(TODAY, 2),
    kind: "task",
    title: "Send proposal",
    category: "Work",
    start: null,
    end: null,
    due: addDays(TODAY, 2),
  },

  block(
    3,
    "dentist",
    8.5,
    9.5,
    "Personal",
    "Dentist appointment",
    "Dentist",
    "event",
  ),
  block(3, "research", 10, 12, "Learning", "Research notes", "Research"),
  block(3, "editing", 13, 14.5, "Content", "Edit video", "Edit"),
  block(3, "team", 16.5, 17.5, "Work", "Team sync", "Team", "event"),
  block(3, "run", 18.5, 19.5, "Health", "Evening run", "Run"),

  block(4, "build", 9.5, 11.5, "Work", "Build prototype", "Build"),
  block(4, "lunch-fri", 12, 13.5, "Social", "Lunch with Jen", "Lunch", "event"),
  block(4, "gym", 14.5, 15.5, "Health", "Gym", "Gym"),
  block(4, "post", 16, 17, "Content", "Schedule posts", "Posts"),
  block(4, "movie", 19.5, 21.5, "Social", "Movie night", "Movie", "event"),

  block(5, "brunch", 10, 12, "Social", "Brunch with Mira", "Brunch", "event"),
  block(5, "museum", 13, 15, "Personal", "Visit the museum", "Museum", "event"),
  block(5, "read", 16.5, 17.5, "Learning", "Read at the park", "Read"),
  block(5, "party", 19, 22, "Social", "Birthday party", "Party", "event"),

  block(6, "hike", 9, 11, "Health", "Morning hike", "Hike"),
  block(6, "market", 12.5, 13.5, "Personal", "Farmers market", "Market"),
  block(6, "study", 15, 16.5, "Learning", "Study session", "Study"),
  block(6, "plan", 17.5, 18.5, "Work", "Plan next week", "Plan"),
  block(6, "family", 20, 21, "Social", "Call family", "Family", "event"),
];
