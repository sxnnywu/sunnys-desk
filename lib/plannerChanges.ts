import { createHash, randomUUID } from "node:crypto";
import type {
  ChangePreview,
  ChangeSnapshot,
  PlannerChange,
} from "./changeTypes.ts";
import { clockAt, localTimestamp } from "./clock.ts";
import { validDesk } from "./deskFormat.ts";
import {
  capacity,
  conflicts,
  continuesOvernight,
  effectiveEnd,
  type Item,
} from "./planner.ts";
import { roomFor } from "./deskSuggestions.ts";
import {
  hhmm,
  isPlannerDate,
  plannerId,
  publicItemTimes,
  readDay,
} from "./plannerRead.ts";
import {
  preservedEnds,
  changeRepeat,
  saveRepeat,
  type Series,
} from "./recurrence.ts";

import { sharedFields, storeAway, type Collections } from "./taskPlan.ts";
type Desk = {
  data: Collections & { items: Item[]; series: Series[] };
  prefs: { categories: { name: string }[] };
};

function minutes(value: string | null, end = false) {
  if (value === null) return null;
  if (end && value === "24:00") return 1440;
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    throw new RangeError("Use HH:mm, with 24:00 only for the end of the day.");
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

function label(value: string, limit: number) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > limit ||
    /[\p{Cc}]/u.test(value)
  )
    throw new RangeError("Use a short, single-line title or category.");
  return value.trim();
}

function validate(change: PlannerChange) {
  if (
    !change ||
    !isPlannerDate(change.date) ||
    (change.toDate !== undefined && !isPlannerDate(change.toDate)) ||
    (change.due != null && !isPlannerDate(change.due))
  )
    throw new RangeError("Choose a valid date in YYYY-MM-DD format.");
  const { action } = change;
  const fields = ["action", "date"];
  if (action === "add") {
    fields.push("kind");
    if (
      change.kind !== undefined &&
      !["task", "event", "flex"].includes(change.kind)
    )
      throw new RangeError("Choose task, event or flex.");
    if (!change.title) throw new RangeError("Give the new item a title.");
  } else {
    if (
      !["edit", "complete", "reopen", "delete"].includes(action) ||
      !change.id
    )
      throw new RangeError("Use an action and item ID from the current plan.");
    fields.push("id");
    if (action === "edit") fields.push("toDate");
  }
  if (action === "edit" || action === "add")
    fields.push("title", "category", "start", "end", "minutes", "due");
  if (Object.keys(change).some((key) => !fields.includes(key)))
    throw new RangeError("Unexpected fields for this action.");
}

function revise(
  item: Item,
  change: PlannerChange,
  categories: string[],
  instant: Date,
): Item | null {
  if (item.routineKey)
    throw new RangeError(
      "Use get_flexible_routines and propose_routine_change to update this commitment.",
    );
  if (item.google?.source === "import")
    throw new RangeError(
      "This busy block belongs to Google Calendar. Edit the original in Google.",
    );
  if (item.continuationOf)
    throw new RangeError("Use the start date to change an overnight event.");
  if (item.kind === "routine")
    throw new RangeError("Edit protected routines in Sunny’s Desk.");
  const { action, due, title, category } = change;
  if (action === "delete") return null;
  if (action === "complete" || action === "reopen") {
    if (item.kind !== "task")
      throw new RangeError("Only tasks can be marked complete or reopened.");
    if ((action === "complete") === !!item.completed)
      throw new RangeError("The task already has that completion status.");
    return {
      ...item,
      completed:
        action === "complete" ? localTimestamp(clockAt(instant)) : undefined,
      inProgress: undefined,
    };
  }

  const next = { ...item, date: change.toDate ?? item.date };
  if (title !== undefined) {
    next.title = label(title, 240);
    if (next.title !== item.title) delete next.short;
  }
  if (category !== undefined) {
    const name = label(category, 80).toLowerCase();
    const match = categories.find((c) => c.toLowerCase() === name);
    if (!match)
      throw new RangeError("Choose an existing planner category or General.");
    next.category = match;
  }
  if (due !== undefined) {
    if (item.kind !== "task")
      throw new RangeError("Only tasks have deadlines.");
    if (due === null) delete next.due;
    else next.due = due;
  }
  if (
    change.minutes !== undefined ||
    (item.kind === "flex" && action === "add")
  ) {
    if (
      item.kind !== "flex" ||
      change.minutes === undefined ||
      !Number.isInteger(change.minutes) ||
      change.minutes < 1 ||
      change.minutes > 1440
    )
      throw new RangeError(
        "Reserve 1 to 1,440 minutes for a flexible item only.",
      );
    next.minutes = change.minutes;
  }

  // A move keeps the chosen duration. An automatic end stays unset in storage.
  if (change.start !== undefined) {
    next.start = minutes(change.start);
    next.end =
      next.start !== null && item.start !== null && item.end !== null
        ? next.start + (item.end - item.start)
        : null;
  }
  if (change.end !== undefined) next.end = minutes(change.end, true);
  const sameOvernightSlot =
    continuesOvernight(item) &&
    item.start === next.start &&
    item.date === next.date &&
    item.end === next.end;
  if (
    next.end !== null &&
    (next.start === null ||
      next.end <= next.start ||
      (next.end > 1440 && !sameOvernightSlot))
  )
    throw new RangeError("Choose an end after the start, up to midnight.");
  if (
    action === "edit" &&
    next.title === item.title &&
    next.category === item.category &&
    next.date === item.date &&
    next.due === item.due &&
    next.minutes === item.minutes &&
    next.start === item.start &&
    next.end === item.end
  )
    throw new RangeError("This item already matches the requested changes.");
  return next;
}

function snapshot(item: Item, day: Item[]): ChangeSnapshot {
  const times = publicItemTimes(item, effectiveEnd(item, day));
  return {
    id: plannerId(item),
    date: item.date,
    title: item.title,
    category: item.category,
    kind: item.kind,
    completed: !!item.completed,
    start: times.start,
    end: times.end,
    ...(times.endDate && { details: ["Ends on " + times.endDate] }),
    automaticEnd: item.start !== null && item.end === null,
    ...(item.kind === "flex" &&
      item.minutes !== undefined && { minutes: item.minutes }),
    ...(item.due && isPlannerDate(item.due) && { due: item.due }),
  };
}

// The planner omits unknown durations from capacity. A start without a known
// end can still fall inside another block or tie with another open start.
function conflictSlots(day: Item[]) {
  return day.map((item) =>
    item.start !== null && item.end === null
      ? { ...item, end: effectiveEnd(item, day) ?? item.start + 1 }
      : item,
  );
}

// Evaluate one complete request against the original schedule, then resolve
// all inferred ends and overlaps against the final schedule. Use the same
// server-generated seed for preview and approval so new IDs are stable.
export function prepareChanges(
  document: unknown,
  changes: PlannerChange[],
  instant = new Date(),
  seed: string = randomUUID(),
) {
  if (!validDesk(document)) throw new Error("Planner unavailable.");
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 12)
    throw new RangeError("Submit 1 to 12 changes at once.");
  const desk = document as Desk;
  const categories = ["General", ...desk.prefs.categories.map((c) => c.name)];
  const dates = new Set<string>();
  for (const change of changes) {
    validate(change);
    dates.add(change.date);
    if (change.toDate) dates.add(change.toDate);
  }
  function daysFor(doc: Desk) {
    return new Map(
      [...dates].map((date) => [date, readDay(doc, date, instant).items]),
    );
  }

  const original = daysFor(desk);
  // A task edit may update sessions outside the dates explicitly requested.
  const removed: Item[] = [];
  const reasons = new Set<string>();
  if (changes.length > 1)
    reasons.add("Multiple changes will be applied together.");
  const targets = new Map<
    string,
    { before: Item | null; after: Item | null; indirect?: true }
  >();
  let { items, series } = desk.data;
  for (const [index, change] of changes.entries()) {
    const { action, date } = change;
    const item: Item | undefined =
      action === "add"
        ? {
            id:
              "agent-" +
              createHash("sha256")
                .update(seed + "/" + index)
                .digest("base64url"),
            date,
            title: "",
            category: "General",
            kind: change.kind ?? "task",
            start: null,
            end: null,
          }
        : original.get(date)!.find((i) => plannerId(i) === change.id);
    if (!item || (action === "add" && items.some((i) => i.id === item.id)))
      throw new RangeError(
        "The schedule changed. Read the day again before retrying.",
      );
    if (targets.has(item.id))
      throw new RangeError("Include each item just once.");
    const draft = revise(item, change, categories, instant);
    targets.set(item.id, {
      before: action === "add" ? null : item,
      after: draft,
    });
    if (
      item.taskId &&
      draft &&
      (item.title !== draft.title ||
        item.category !== draft.category ||
        item.due !== draft.due ||
        item.completed !== draft.completed)
    ) {
      for (const sibling of items.filter(
        (i) => i.taskId === item.taskId && i.id !== item.id,
      )) {
        if (sibling.routineKey)
          throw new RangeError("This session belongs to a flexible routine.");
        if (targets.has(sibling.id))
          throw new RangeError(
            "Update the linked task once, independently from any session moves.",
          );
        if (!original.has(sibling.date)) {
          dates.add(sibling.date);
          original.set(
            sibling.date,
            readDay(desk, sibling.date, instant).items,
          );
        }
        const next = sharedFields(sibling, draft);
        targets.set(sibling.id, { before: sibling, after: next });
        items = items.map((i) => (i.id === sibling.id ? next : i));
        reasons.add("This also updates linked work sessions.");
      }
    }
    if (item.kind === "event") reasons.add("This affects a fixed event.");
    if (action === "reopen") reasons.add("This reopens a completed task.");
    if (item.kind === "flex")
      reasons.add("This affects a flexible reservation.");
    if (item.seriesId)
      reasons.add("This affects one occurrence of a repeating item.");
    if (draft) {
      ({ items, series } = saveRepeat(items, series, draft));
    } else {
      reasons.add("This removes an item.");
      // Keep skipped occurrences from reappearing, without persisting the
      // whole generated week returned for the interactive calendar.
      if (item.seriesId)
        series = changeRepeat(items, series, item, "skip", date).series;
      if (!item.seriesId) removed.push(item);
      items = items.filter((i) => i.id !== item.id);
    }
  }
  let nextData = desk.data;
  for (const item of removed)
    nextData = storeAway(
      nextData,
      item.id,
      "trash",
      localTimestamp(clockAt(instant)),
      false,
    );
  const updated = { ...desk, data: { ...nextData, items, series } };
  const final = daysFor(updated);
  if (changes.some((c) => c.action === "delete")) {
    // Compare both projections as a whole, so moving a block between dates
    // or replacing a deleted anchor in the same request keeps normal auto ends.
    const previous = [...original.values()].flat();
    const kept = preservedEnds(previous, [...final.values()].flat());
    for (const row of kept.values()) {
      const target = targets.get(row.id);
      if (target) target.after = row;
      else
        targets.set(row.id, {
          before: previous.find((i) => i.id === row.id)!,
          after: row,
          indirect: true,
        });
      reasons.add("A previous block keeps its displayed end time.");
      updated.data.items = saveRepeat(updated.data.items, series, row).items;
    }
    if (kept.size)
      for (const [date, day] of final)
        final.set(
          date,
          day.map((row) => kept.get(row.id) ?? row),
        );
  }
  const preview: ChangePreview[] = [];
  for (const { before, after, indirect } of targets.values()) {
    preview.push({
      before: before && snapshot(before, original.get(before.date)!),
      after: after && snapshot(after, final.get(after.date)!),
      ...(indirect && { indirect }),
    });
  }
  for (const [date, day] of final) {
    const previous = original.get(date)!;
    const needs = day.flatMap((i) =>
      i.kind === "routine" ? (i.routineNeeds ?? []) : [],
    );
    if (needs.length) {
      const clock = clockAt(instant);
      const now = capacity(day, date, clock);
      const before = capacity(previous, date, clock);
      if (
        now.free < before.free &&
        (now.free < 0 ||
          !roomFor(
            now.gaps,
            needs.sort((a, b) => b - a),
          ))
      )
        reasons.add(
          "This may leave too little time for an outstanding routine.",
        );
    }
    const slots = conflictSlots(day);
    const checked = new Set<string>();
    for (const [index, item] of day.entries()) {
      if (!targets.has(item.id)) {
        if (
          item.end !== null ||
          item.start === null ||
          effectiveEnd(item, previous) === effectiveEnd(item, day)
        )
          continue;
        reasons.add("A neighboring item’s automatic end also changes.");
        preview.push({
          before: snapshot(item, previous),
          after: snapshot(item, day),
          indirect: true,
        });
      }
      if (item.start === null) continue;
      checked.add(item.id);
      for (const other of conflicts(slots, slots[index])) {
        if (other.nesting) {
          const prior = previous.find((i) => i.id === item.id);
          if (
            !prior ||
            prior.start !== item.start ||
            effectiveEnd(prior, previous) !== effectiveEnd(item, day)
          )
            throw new RangeError(
              other.title +
                " is protected. Use an open slot or propose a nested activity.",
            );
        }
        if (checked.has(other.id)) continue;
        reasons.add(
          item.title +
            " overlaps " +
            other.title +
            " on " +
            date +
            " at " +
            hhmm(Math.max(item.start, other.start!)) +
            ".",
        );
      }
    }
  }
  return { document: updated, preview, reasons: [...reasons] };
}
