import { addDays, monday, routines, type Item } from "./planner.ts";
import { DEFAULT_TIME_ZONE } from "./clock.ts";

export type Boundary = {
  date: string;
  // An edit may cover one morning, one night, or both. An old rule without
  // a bedtime always ends wind-down at midnight, as it did before.
  wake?: number;
  wind?: number;
  bed?: number; // Minutes since the selected day's midnight. 1am tonight = 1500.
  sleep?: number | null; // Elapsed minutes. Null restores independent wake rules.
  nextWake?: number; // Explicit wake time after this night.
  // No weekdays means an explicit exception on this one date.
  weekdays?: number[];
};

export function weekday(date: string) {
  return (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7;
}

export function applies(rule: Boundary, date: string) {
  return rule.weekdays
    ? rule.date <= date && rule.weekdays.includes(weekday(date))
    : rule.date === date;
}

const day = 1440;
const display = new Intl.DateTimeFormat("en-CA", {
  timeZone: DEFAULT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Convert an instant to local calendar minutes. The planner displays civil
// times, while an overnight duration measures actual elapsed time.
function localMinutes(utc: number) {
  const fields = Object.fromEntries(
    display
      .formatToParts(utc * 60000)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return (
    Date.UTC(
      fields.year,
      fields.month - 1,
      fields.day,
      fields.hour,
      fields.minute,
    ) / 60000
  );
}

function utcMinutes(local: number) {
  // Resolve repeated times to the first occurrence. If a spring-forward
  // time is skipped, use the first offset (e.g. 02:30 becomes 03:30).
  const first = local + (local - localMinutes(local));
  const diff = local - localMinutes(first);
  return diff > 0 ? first + diff : first;
}

export function sleepMinutes(date: string, bed: number, wake: number) {
  const start = Date.parse(date) / 60000;
  return utcMinutes(start + day + wake) - utcMinutes(start + bed);
}

function afterSleep(date: string, bed: number, minutes: number) {
  const start = Date.parse(date) / 60000;
  return localMinutes(utcMinutes(start + bed) + minutes) - start - day;
}

// Resolve mornings independently from nights. Later single-day edits beat
// repeating defaults, including a morning already set on the following day.
export function routineTimes(rules: Boundary[], date: string) {
  const prev = addDays(date, -1);
  let morning = -1,
    night = -1,
    overnight = -1;
  function takesPriority(previous: number, proposed: number) {
    if (previous === -1) return true;
    const oneDay = !rules[proposed].weekdays;
    return oneDay === !rules[previous].weekdays ? proposed >= previous : oneDay;
  }
  for (const [index, rule] of rules.entries()) {
    const today = applies(rule, date);
    if (today && rule.wind !== undefined && takesPriority(night, index))
      night = index;
    if (today && rule.wake !== undefined && takesPriority(morning, index))
      morning = index;
    if (
      (rule.sleep !== undefined || rule.nextWake !== undefined) &&
      applies(rule, prev) &&
      takesPriority(overnight, index)
    )
      overnight = index;
  }
  const linked = rules[overnight];
  let wake = rules[morning]?.wake;
  if (linked && linked.sleep !== null && takesPriority(morning, overnight)) {
    wake =
      linked.sleep !== undefined
        ? afterSleep(prev, linked.bed ?? day, linked.sleep)
        : linked.nextWake;
  }
  const times = {
    wake: wake ?? 420,
    wind: rules[night]?.wind ?? 1380,
    bed: rules[night]?.bed ?? day,
  };
  if (!Object.values(times).every(Number.isInteger))
    throw Error("Planner unavailable.");
  return times;
}

export function boundariesFor(rules: Boundary[], date: string) {
  const [sleep, morning, wind] = routines(date);
  const current = routineTimes(rules, date);
  const previous = routineTimes(rules, addDays(date, -1));
  const blocks: Item[] = [];
  // Split overnight blocks at the day boundary. Each calendar column and
  // each MCP date receives only the protected minutes that belong to it.
  if (previous.bed > day) {
    blocks.push({
      ...wind,
      id: "wind-carry-" + date,
      start: Math.max(0, previous.wind - day),
      end: previous.bed - day,
    });
  }
  blocks.push(
    { ...sleep, start: Math.max(0, previous.bed - day), end: current.wake },
    { ...morning, start: current.wake, end: current.wake + 60 },
  );
  if (current.wind < day)
    blocks.push({
      ...wind,
      start: current.wind,
      end: Math.min(day, current.bed),
    });
  if (current.bed < day)
    blocks.push({
      ...sleep,
      id: "sleep-night-" + date,
      start: current.bed,
      end: day,
    });
  return blocks;
}

// Preserve single-day changes from desks saved before recurring routines.
export function existingBoundaries(items: Item[]): Boundary[] {
  return items.flatMap((item) => {
    if (item.id !== "morning-" + item.date || item.start === null) return [];
    const wind = items.find((i) => i.id === "wind-" + item.date)?.start ?? 1380;
    return item.start === 420 && wind === 1380
      ? []
      : [{ date: item.date, wake: item.start, wind }];
  });
}

export function withRoutines(items: Item[], date: string, rules: Boundary[]) {
  const week = monday(date);
  const existing = new Set(
    items.filter((i) => i.kind === "routine").map((i) => i.id),
  );
  const extra = Array.from({ length: 7 }, (_, i) =>
    boundariesFor(rules, addDays(week, i)),
  )
    .flat()
    .filter((r) => !existing.has(r.id));
  return extra.length ? [...items, ...extra] : items;
}

export function editRules(rules: Boundary[], rule: Boundary) {
  const boundaries: Boundary[] = [];
  for (const prior of rules) {
    if (
      prior.date !== rule.date ||
      (prior.weekdays && prior.weekdays.join() !== rule.weekdays?.join())
    ) {
      boundaries.push(prior);
      continue;
    }
    const rest = { ...prior };
    if (rule.wake !== undefined) delete rest.wake;
    if (rule.wind !== undefined) delete rest.wind;
    if (rule.nextWake !== undefined || rule.sleep !== undefined) {
      delete rest.nextWake;
      delete rest.sleep;
    }
    if (rest.wind === undefined && rest.sleep === undefined) delete rest.bed;
    if (
      rest.wake !== undefined ||
      rest.wind !== undefined ||
      rest.nextWake !== undefined ||
      rest.sleep !== undefined
    )
      boundaries.push(rest);
  }
  boundaries.push(rule);
  return boundaries;
}

export function applyBoundary(
  items: Item[],
  rules: Boundary[],
  rule: Boundary,
) {
  const boundaries = editRules(rules, rule);
  const changed = new Set([rule.date]);
  if (rule.bed !== undefined) changed.add(addDays(rule.date, 1));
  for (const i of items) {
    if (
      i.kind === "routine" &&
      (applies(rule, i.date) || applies(rule, addDays(i.date, -1)))
    )
      changed.add(i.date);
  }
  const retained = items.filter(
    (i) => i.kind !== "routine" || !changed.has(i.date),
  );
  return {
    boundaries,
    items: retained.concat(
      ...Array.from(changed, (date) => boundariesFor(boundaries, date)),
    ),
  };
}
