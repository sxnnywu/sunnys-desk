import { displayEnd } from "./calendarBlocks.ts";
import type { Item } from "./planner.ts";

type Allocation = { category: string; scheduled: number; estimated: number };
type Source = "scheduled" | "estimated";

// Split overlapping categories before rounding. Distribute leftover minutes
// by largest remainder so each column still adds up to the calendar total.
function roundMinutes(rows: Allocation[], source: Source, total: number) {
  const remainder = (row: Allocation) => row[source] % 1;
  rows.sort((a, b) => remainder(b) - remainder(a));
  for (const row of rows) {
    row[source] = Math.floor(row[source]);
    total -= row[source];
  }
  for (let i = 0; i < total; i++) rows[i][source]++;
}

// Items include the planner's materialized occurrences for the selected dates.
export function plannerTime(items: Item[], first: string, last: string) {
  const days = new Map<string, Item[]>();
  for (const item of items) {
    if (item.date < first || item.date > last || item.start === null) continue;
    if (!days.has(item.date)) days.set(item.date, []);
    days.get(item.date)!.push(item);
  }

  const totals = { scheduled: 0, estimated: 0 };
  const byCategory = new Map<string, Allocation>();
  let overlaps = false;
  for (const day of days.values()) {
    // Protected routines can shorten a preview, just as on the calendar,
    // but aren't part of the user's allocation.
    const blocks = day
      .filter((item) => item.kind !== "routine")
      .map((item) => ({
        category: item.category,
        start: item.start!,
        end: displayEnd(item, day),
        estimated: item.end === null,
      }));
    const times = [...new Set(blocks.flatMap((b) => [b.start, b.end]))].sort(
      (a, b) => a - b,
    );
    // Between adjacent boundaries the active blocks are constant. Count the
    // span once, prioritizing real end times over any overlapping previews.
    for (let i = 1; i < times.length; i++) {
      const start = times[i - 1];
      const active = blocks.filter((b) => b.start <= start && b.end > start);
      if (!active.length) continue;
      if (active.length > 1) overlaps = true;
      const scheduled = active.filter((b) => !b.estimated);
      const source = scheduled.length ? "scheduled" : "estimated";
      const categories = new Set(
        (scheduled.length ? scheduled : active).map((b) => b.category),
      );
      const minutes = times[i] - start;
      totals[source] += minutes;
      for (const category of categories) {
        const row = byCategory.get(category) ?? {
          category,
          scheduled: 0,
          estimated: 0,
        };
        row[source] += minutes / categories.size;
        byCategory.set(category, row);
      }
    }
  }

  const rows = [...byCategory.values()];
  roundMinutes(rows, "scheduled", totals.scheduled);
  roundMinutes(rows, "estimated", totals.estimated);
  const categories = rows
    .map((row) => ({ ...row, minutes: row.scheduled + row.estimated }))
    .filter((row) => row.minutes > 0)
    .sort(
      (a, b) => b.minutes - a.minutes || a.category.localeCompare(b.category),
    );
  return {
    ...totals,
    minutes: totals.scheduled + totals.estimated,
    categories,
    overlaps,
  };
}
