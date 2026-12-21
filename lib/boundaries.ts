import { addDays, monday, routines, type Item } from "./planner.ts";

export type Boundary = {
  date: string;
  wake: number;
  wind: number;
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

export function boundariesFor(rules: Boundary[], date: string) {
  const block = routines(date);
  const rule =
    rules.find((r) => !r.weekdays && r.date === date) ??
    rules.findLast((r) => applies(r, date));
  if (rule) {
    block[0].end = rule.wake;
    block[1].start = rule.wake;
    block[1].end = rule.wake + 60;
    block[2].start = rule.wind;
  }
  return block;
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

export function applyBoundary(
  items: Item[],
  rules: Boundary[],
  rule: Boundary,
) {
  const boundaries = rules.filter(
    (r) => !(r.date === rule.date && !r.weekdays),
  );
  boundaries.push(rule);
  const changed = new Set([rule.date]);
  for (const i of items) {
    if (i.kind === "routine" && applies(rule, i.date)) changed.add(i.date);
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
