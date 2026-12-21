import { addDays, monday, routines, type Item } from "./planner.ts";
import {
  localAt,
  profileFor,
  toInstant,
  zoneOn,
  type Schedule,
} from "./schedule.ts";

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
// Sleep floats with local time. Keep a linked duration in the bedtime zone
// so a travel change tomorrow doesn't shift the alarm. DST still applies.
function bedtime(date: string, bed: number, schedule?: Schedule) {
  const night = bed >= day ? addDays(date, 1) : date;
  const zone = zoneOn(schedule, night, bed % day);
  return { zone, start: Date.parse(toInstant(night, bed % day, zone)) };
}

export function sleepMinutes(
  date: string,
  bed: number,
  wake: number,
  schedule?: Schedule,
) {
  const { zone, start } = bedtime(date, bed, schedule);
  return (Date.parse(toInstant(addDays(date, 1), wake, zone)) - start) / 60000;
}

function afterSleep(
  date: string,
  bed: number,
  minutes: number,
  schedule?: Schedule,
) {
  const { zone, start } = bedtime(date, bed, schedule);
  const end = localAt(new Date(start + minutes * 60000).toISOString(), zone);
  return (Date.parse(end.date) - Date.parse(date)) / 60000 + end.minute - day;
}

// Resolve mornings independently from nights. Later single-day edits beat
// repeating defaults, including a morning already set on the following day.
export function routineTimes(
  rules: Boundary[],
  date: string,
  schedule?: Schedule,
) {
  const prev = addDays(date, -1);
  const morningProfile = profileFor(schedule, date);
  const nightProfile = profileFor(schedule, date, true);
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
    // A new profile replaces older repeating defaults. One-off edits and
    // repeating changes made for the new period retain their own times.
    const useMorning =
      !rule.weekdays || !morningProfile || rule.date >= morningProfile.start;
    const useNight =
      !rule.weekdays || !nightProfile || rule.date >= nightProfile.start;
    if (
      useNight &&
      today &&
      rule.wind !== undefined &&
      takesPriority(night, index)
    )
      night = index;
    if (
      useMorning &&
      today &&
      rule.wake !== undefined &&
      takesPriority(morning, index)
    )
      morning = index;
    if (
      useMorning &&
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
        ? afterSleep(prev, linked.bed ?? day, linked.sleep, schedule)
        : linked.nextWake;
  }
  const times = {
    wake: wake ?? morningProfile?.wake ?? 420,
    morningMinutes: morningProfile?.morningMinutes ?? 60,
    wind: rules[night]?.wind ?? nightProfile?.wind ?? 1380,
    bed: (rules[night] ? rules[night].bed : nightProfile?.bed) ?? day,
  };
  if (!Object.values(times).every(Number.isInteger))
    throw Error("Planner unavailable.");
  return times;
}

export function boundariesFor(
  rules: Boundary[],
  date: string,
  schedule?: Schedule,
) {
  const [sleep, morning, wind] = routines(date);
  const current = routineTimes(rules, date, schedule);
  const previous = routineTimes(rules, addDays(date, -1), schedule);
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
  const sleepStart = Math.max(0, previous.bed - day);
  if (current.wake > sleepStart)
    blocks.push({ ...sleep, start: sleepStart, end: current.wake });
  blocks.push({
    ...morning,
    start: current.wake,
    end: current.wake + current.morningMinutes,
  });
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

export function withRoutines(
  items: Item[],
  date: string,
  rules: Boundary[],
  schedule?: Schedule,
) {
  const week = monday(date);
  const last = addDays(week, 6);
  const inWeek = (i: Item) =>
    i.kind === "routine" && i.date >= week && i.date <= last;
  const existing = new Map(items.filter(inWeek).map((i) => [i.id, i]));
  const blocks = Array.from({ length: 7 }, (_, i) =>
    boundariesFor(rules, addDays(week, i), schedule),
  ).flat();
  // Refresh cached boundaries when switching profiles or previewing a zone.
  if (
    schedule &&
    existing.size &&
    (existing.size !== blocks.length ||
      blocks.some((b) => {
        const i = existing.get(b.id);
        return i?.start !== b.start || i?.end !== b.end;
      }))
  )
    return items.filter((i) => !inWeek(i)).concat(blocks);
  const extra = blocks.filter((r) => !existing.has(r.id));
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
  schedule?: Schedule,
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
      ...Array.from(changed, (date) =>
        boundariesFor(boundaries, date, schedule),
      ),
    ),
  };
}
