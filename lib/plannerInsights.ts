import { continuation, effectiveEnd, type Item } from "./planner.ts";
import { nestedSegments } from "./nested.ts";

type Allocation = { category: string; scheduled: number; inferred: number };
type Source = "scheduled" | "inferred";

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
  function include(item: Item) {
    if (
      item.date < first ||
      item.date > last ||
      item.start === null ||
      (item.kind === "routine" && !item.nesting)
    )
      return;
    if (!days.has(item.date)) days.set(item.date, []);
    days.get(item.date)!.push(item);
  }
  for (const item of items) {
    include(item);
    const next = continuation(item);
    if (next) include(next);
  }

  const totals = { scheduled: 0, inferred: 0 };
  const byCategory = new Map<string, Allocation>();
  let overlaps = false;
  for (const day of days.values()) {
    // A final start can close an earlier span without contributing any
    // time of its own.
    const blocks = day.flatMap((item) => {
      const end = effectiveEnd(item, day);
      if (end === null) return [];
      // Split the protected time in place. Only unallocated minutes keep
      // the parent's category. A midnight carry contributes its slice once.
      if (item.nesting) {
        let cursor = item.start!;
        const spans = [];
        for (const child of nestedSegments(item)) {
          if (child.start > cursor)
            spans.push({
              category: item.category,
              start: cursor,
              end: child.start,
              inferred: false,
            });
          spans.push({
            category: child.category,
            start: child.start,
            end: child.end,
            inferred: false,
          });
          cursor = child.end;
        }
        if (cursor < end)
          spans.push({
            category: item.category,
            start: cursor,
            end,
            inferred: false,
          });
        return spans;
      }
      return {
        category: item.category,
        start: item.start!,
        end: Math.min(end, 1440),
        inferred: item.end === null,
      };
    });
    const times = [...new Set(blocks.flatMap((b) => [b.start, b.end]))].sort(
      (a, b) => a - b,
    );
    // Between adjacent boundaries the active blocks are constant. Count the
    // span once, prioritizing explicit ends over overlapping inferred spans.
    for (let i = 1; i < times.length; i++) {
      const start = times[i - 1];
      const active = blocks.filter((b) => b.start <= start && b.end > start);
      if (!active.length) continue;
      if (active.length > 1) overlaps = true;
      const scheduled = active.filter((b) => !b.inferred);
      const source = scheduled.length ? "scheduled" : "inferred";
      const categories = new Set(
        (scheduled.length ? scheduled : active).map((b) => b.category),
      );
      const minutes = times[i] - start;
      totals[source] += minutes;
      for (const category of categories) {
        const row = byCategory.get(category) ?? {
          category,
          scheduled: 0,
          inferred: 0,
        };
        row[source] += minutes / categories.size;
        byCategory.set(category, row);
      }
    }
  }

  const rows = [...byCategory.values()];
  roundMinutes(rows, "scheduled", totals.scheduled);
  roundMinutes(rows, "inferred", totals.inferred);
  const categories = rows
    .map((row) => ({ ...row, minutes: row.scheduled + row.inferred }))
    .filter((row) => row.minutes > 0)
    .sort(
      (a, b) => b.minutes - a.minutes || a.category.localeCompare(b.category),
    );
  return {
    ...totals,
    minutes: totals.scheduled + totals.inferred,
    categories,
    overlaps,
  };
}
