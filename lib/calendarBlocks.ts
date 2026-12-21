import type { Item } from "./planner.ts";

// This is display geometry only. A preview never reserves time, gets saved
// as an end, or creates a scheduling conflict.
export function displayEnd(item: Item, items: Item[]) {
  if (item.end !== null) return item.end;
  const start = item.start!;
  let end = Math.min(1440, start + (item.minutes || 60));
  if (!item.minutes) {
    for (const next of items) {
      if (
        next.date === item.date &&
        next.id !== item.id &&
        next.start !== null &&
        next.start > start &&
        next.start < end
      )
        end = next.start;
    }
    // Keep very close starts side by side instead of slivers.
    if (end - start < 30) end = Math.min(1440, start + 30);
  }
  return end;
}

// The input is a day's timed items in start order. Each connected group
// shares a column count, even when a short event ends before the next starts.
export function calendarBlocks(day: Item[], first: number) {
  let ends: number[] = [];
  const blocks = day.map((item) => {
    const start = Math.max(first, item.start!);
    const end = displayEnd(item, day);
    if (ends.every((value) => value <= start)) ends = [];
    const free = ends.findIndex((value) => value <= start);
    const column = free === -1 ? ends.length : free;
    ends[column] = end;
    return { item, start, end, column, ends };
  });
  return blocks.map(({ item, start, end, column, ends }) => {
    const width = 100 / ends.length;
    return { item, start, end, width, left: column * width };
  });
}
