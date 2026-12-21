import { effectiveEnd, type Item } from "./planner.ts";

// A final start without a known end gets a small calendar marker only.
function markerEnd(item: Item) {
  return Math.min(1440, item.start! + 15);
}

export function displayEnd(item: Item, items: Item[]) {
  return Math.min(1440, effectiveEnd(item, items) ?? markerEnd(item));
}

// The input is a day's timed items in start order. Each connected group
// shares a column count, even when a short event ends before the next starts.
export function calendarBlocks(day: Item[], first: number, allDay = day) {
  let ends: number[] = [];
  const blocks = day.map((item) => {
    const start = Math.max(first, item.start!);
    const until = effectiveEnd(item, allDay);
    const end = Math.min(1440, until ?? markerEnd(item));
    if (ends.every((value) => value <= start)) ends = [];
    const free = ends.findIndex((value) => value <= start);
    const column = free === -1 ? ends.length : free;
    ends[column] = end;
    return { item, start, end, open: until === null, column, ends };
  });
  return blocks.map(({ item, start, end, open, column, ends }) => {
    const width = 100 / ends.length;
    return { item, start, end, open, width, left: column * width };
  });
}
