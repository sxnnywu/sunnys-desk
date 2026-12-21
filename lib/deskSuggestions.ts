import type { DeskClock } from "./clock.ts";
import {
  capacity,
  conflicts,
  dayItems,
  duration,
  effectiveEnd,
  unplacedMinutes,
  type Item,
} from "./planner.ts";

export type Intent = "plan" | "late" | "focus";
type Slot = { start: number; end: number };
type Explanation = { id: string; reason: string };
export type DaySuggestion = {
  moves: (Slot & Explanation)[];
  held: Explanation[];
  fixed: string[];
  focus?: Slot;
  notes: string[];
};
type Work = { item: Item; length: number };
const limit = 10;

// A total of 60 minutes in small gaps needn't fit a 60-minute reservation.
// Keep a feasible place for each reservation, without actually scheduling it.
export function roomFor(gaps: Slot[], reserved: number[]) {
  const space = gaps.map((g) => g.end - g.start);
  for (const need of reserved) {
    let best = -1;
    for (let i = 0; i < space.length; i++)
      if (space[i] >= need && (best === -1 || space[i] < space[best])) best = i;
    if (best === -1) return false;
    space[best] -= need;
  }
  return true;
}

// Only take the front of a window. This leaves the longest possible
// uninterrupted remainder and keeps the preview stable as the clock ticks.
function takeSlot(gaps: Slot[], length: number, reserved: number[]) {
  for (const gap of gaps) {
    const start = gap.start;
    const end = start + length;
    if (end > gap.end) continue;
    gap.start = end;
    if (roomFor(gaps, reserved)) return { start, end };
    gap.start = start;
  }
}

// Input is a projected week or day, with recurrence exceptions and routines
// already resolved by itemsOn. Output IDs are internal to the planner.
export function suggestDay(
  items: Item[],
  date: string,
  clock: DeskClock,
  { intent, minutes }: { intent: Intent; minutes: number },
): DaySuggestion {
  const result: DaySuggestion = { moves: [], held: [], fixed: [], notes: [] };
  const { moves, held, fixed, notes } = result;
  if (date < clock.today) {
    notes.push("Choose today or a future day.");
    return result;
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    notes.push("Choose a duration between 1 and 1,440 minutes.");
    return result;
  }
  const day = dayItems(items, date);
  const now = date === clock.today ? clock.now : 0;
  const ends = new Map(day.map((i) => [i.id, effectiveEnd(i, day)]));
  const anchors = new Set<number>();
  let cutoff = 1440;
  const reserved = new Map<string, number>();
  for (const item of day) {
    const end = ends.get(item.id)!;
    if (item.kind === "routine")
      item.routineNeeds?.forEach((need, i) =>
        reserved.set(item.id + ":" + i, need),
      );
    if (item.start !== null && item.end === null) {
      // Don't move the start that defines a neighbour's automatic end, or
      // create a new end for the day's final open block by adding a start.
      if (end !== null) anchors.add(end);
      else cutoff = Math.min(cutoff, item.start);
    }
    if (
      (item.kind === "event" ||
        item.timing ||
        item.reviewZone ||
        item.routineKey ||
        item.kind === "routine" ||
        item.google?.source === "import") &&
      item.start !== null &&
      (end === null || end > now)
    )
      fixed.push(item.id);
    const left = unplacedMinutes(item, end, clock.today);
    if (left !== 0) reserved.set(item.id, left ?? Infinity);
  }
  if (cutoff < 1440)
    notes.push(
      "Time after the last open start stays untouched until it has an end.",
    );
  const needs = () => [...reserved.values()].sort((a, b) => b - a);
  if (needs().includes(Infinity))
    notes.push(
      "A flexible item needs a duration before the rest of the day can be budgeted.",
    );

  function gapsFor(rows: Item[], from = now) {
    return capacity(rows, date, clock)
      .gaps.map((g) => ({
        start: Math.max(from, g.start),
        end: Math.min(g.end, cutoff),
      }))
      .filter((g) => g.start < g.end);
  }
  const gaps = gapsFor(day);
  if (intent === "focus") {
    const slot = takeSlot(gaps, minutes, needs());
    if (slot) result.focus = slot;
    else
      notes.push(
        "No uninterrupted " +
          duration(minutes) +
          " window fits around the rest of your plan.",
      );
    return result;
  }

  const work: Work[] = [];
  const hold = (item: Item, reason: string) =>
    held.push({ id: item.id, reason });
  for (const item of day) {
    if (
      item.completed ||
      item.timing ||
      item.reviewZone ||
      item.routineKey ||
      item.kind === "routine" ||
      item.kind === "event" ||
      item.google?.source === "import"
    )
      continue;
    const { start } = item;
    const end = ends.get(item.id)!;
    if (intent === "late") {
      if (start === null || (end !== null && end <= now)) continue;
    } else if (start !== null) {
      if (item.kind === "flex" && reserved.has(item.id)) {
        hold(item, "Keep the existing slot and its remaining reservation.");
        continue;
      }
      // A missed flexible intention never becomes a catch-up task.
      if (item.kind !== "task" || end === null || end > now) continue;
    }
    if (item.seriesId) hold(item, "Leave repeating items on their schedule.");
    else if (item.inProgress) hold(item, "Already in progress.");
    else if (start !== null && anchors.has(start))
      hold(item, "This start sets another block’s end.");
    else if (start !== null && end === null)
      hold(item, "Set an end to keep this block’s length.");
    else if (start !== null && conflicts(day, item).length)
      hold(item, "Resolve its existing overlap first.");
    else {
      const length =
        start === null
          ? item.kind === "flex"
            ? item.minutes
            : minutes
          : end! - start;
      if (!length || !Number.isInteger(length) || length <= 0)
        hold(item, "Choose a duration first.");
      else work.push({ item, length });
    }
  }

  if (intent === "plan") {
    // Serve deadlines first, then existing reservations, then other work.
    // Equal-priority items retain their original planner order.
    const rank = (i: Item) => i.due ?? (i.kind === "flex" ? "flex" : "task");
    work.sort((a, b) => rank(a.item).localeCompare(rank(b.item)));
    for (const { item, length } of work) {
      if (moves.length >= limit) break;
      const flex = item.kind === "flex";
      if (flex) reserved.delete(item.id);
      // Try to fit all reservations. If the day is already overbooked, still
      // offer a full slot for a known reservation, leaving the others intact.
      const slot =
        takeSlot(gaps, length, needs()) ??
        (flex ? takeSlot(gaps, length, []) : undefined);
      if (!slot) {
        if (flex) reserved.set(item.id, length);
        hold(
          item,
          "No uninterrupted " +
            duration(length) +
            " slot fits around the other commitments.",
        );
        continue;
      }
      const reason = flex
        ? "Uses the " + duration(length) + " already reserved."
        : item.start !== null
          ? "Reschedules the missed " + duration(length) + " slot."
          : (item.due ? "Deadline first. " : "") +
            "Estimated " +
            duration(length) +
            " for this task.";
      moves.push({ id: item.id, ...slot, reason });
    }
  } else {
    // Shift a run of tasks as a unit, allowing each one to occupy the next
    // one's former slot. If the run doesn't fit, retry a shorter prefix while
    // keeping the rest of the schedule in place. Never swap the work order.
    const ready = now + minutes;
    const remaining = needs();
    let projected = day;
    for (let i = 0; i < work.length && moves.length < limit;) {
      const count = Math.min(work.length - i, limit - moves.length);
      let placed = 0;
      for (let size = count; size > 0; size--) {
        const group = work.slice(i, i + size);
        const ids = new Set(group.map((w) => w.item.id));
        const until = work[i + size]?.item.start ?? cutoff;
        const open = gapsFor(
          projected.filter((t) => !ids.has(t.id)),
          ready,
        );
        const proposal: DaySuggestion["moves"] = [];
        let cursor = Math.max(ready, moves.at(-1)?.end ?? 0);
        for (const { item, length } of group) {
          const target = item.start! + minutes;
          cursor = Math.max(target, cursor);
          const gap = open.find(
            (g) => Math.max(cursor, g.start) + length <= Math.min(g.end, until),
          );
          if (!gap) break;
          const start = Math.max(cursor, gap.start);
          const end = start + length;
          cursor = end;
          const reason =
            start === target
              ? "Starts " + duration(minutes) + " later."
              : "First fit after the delay and other commitments.";
          proposal.push({ id: item.id, start, end, reason });
        }
        if (proposal.length !== size) continue;
        const byId = new Map(proposal.map((m) => [m.id, m]));
        const after = projected.map((t) => {
          const move = byId.get(t.id);
          return move ? { ...t, start: move.start, end: move.end } : t;
        });
        if (!roomFor(gapsFor(after, ready), remaining)) continue;
        moves.push(...proposal);
        projected = after;
        placed = size;
        break;
      }
      if (!placed)
        hold(
          work[i].item,
          "No later slot keeps the full duration and other commitments.",
        );
      i += placed || 1;
    }
  }
  if (
    moves.some((m) =>
      day.some((i) => i.id === m.id && i.start !== null && i.end === null),
    )
  )
    notes.push(
      "Moved blocks with automatic ends keep their original length with a set end time.",
    );
  if (moves.length === limit && work.length > limit)
    notes.push("Review these ten changes before planning more.");
  if (!moves.length && !held.length)
    notes.push(
      intent === "late"
        ? "No upcoming movable blocks on this day."
        : "No unscheduled or missed items to place.",
    );
  return result;
}
