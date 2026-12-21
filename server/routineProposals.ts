import type { ChangePreview, ChangeSnapshot } from "../lib/changeTypes.ts";
import { clockAt, type DeskClock } from "../lib/clock.ts";
import { validDesk } from "../lib/deskFormat.ts";
import {
  occurrenceById,
  occurrences,
  validRoutine,
  type Occurrence,
  type Routine,
  type RoutineData,
} from "../lib/flexible.ts";
import { duration, effectiveEnd, time, type Item } from "../lib/planner.ts";
import { hhmm, plannerId, readDay } from "../lib/plannerRead.ts";
import { prepareRoutine, type RoutineAction } from "../lib/routineChanges.ts";
import type { RoutineCommand } from "./routineTools.ts";

type Desk = { data: RoutineData; prefs: { categories: { name: string }[] } };
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const asMinutes = (value: string) =>
  Number(value.slice(0, 2)) * 60 + Number(value.slice(3));

// Never accept internal IDs or a saved plan from the client. Re-resolve
// opaque references and rebuild every change inside the conditional write.
function resolve(
  desk: Desk,
  command: RoutineCommand,
  clock: DeskClock,
): RoutineAction {
  const { data } = desk;
  function routine(id: string) {
    const found = data.routines?.find((r) => plannerId(r) === id);
    if (!found)
      throw new RangeError("Read the routine again before proposing changes.");
    return found;
  }
  function target(id: string, date: string) {
    const found = occurrences(data, date, date, clock).find(
      (o) => plannerId(o) === id,
    );
    if (!found)
      throw new RangeError(
        "Use an occurrence ID and date from the original period.",
      );
    return found;
  }
  switch (command.action) {
    case "create":
    case "edit": {
      const { time, ...input } = command.routine;
      const categories = [
        "General",
        ...desk.prefs.categories.map((c) => c.name),
      ];
      const category = categories.find(
        (c) => c.toLowerCase() === input.category.toLowerCase(),
      );
      if (!category)
        throw new RangeError("Choose an existing planner category or General.");
      const definition = {
        ...input,
        category,
        time: time === undefined ? undefined : asMinutes(time),
      };
      if (!validRoutine({ ...definition, id: "proposal" }))
        throw new RangeError(
          "Check routine durations, days, subtype counts and sequence.",
        );
      if (command.action === "create")
        return { action: "create", routine: definition, plan: command.plan };
      const current = routine(command.routineId);
      if (current.since !== definition.since)
        throw new RangeError(
          "Keep the original start date when editing a routine.",
        );
      return { action: "edit", routineId: current.id, routine: definition };
    }
    case "pause":
      return {
        action: "pause",
        routineId: routine(command.routineId).id,
        date: command.date,
      };
    case "plan": {
      const r = routine(command.routineId);
      const row =
        command.occurrenceId &&
        target(command.occurrenceId, command.occurrenceDate ?? command.date);
      if (row && row.routine.id !== r.id)
        throw new RangeError("Use an occurrence from the selected routine.");
      if (!row && command.occurrenceDate)
        throw new RangeError("Provide an occurrence ID for this date.");
      return {
        action: "plan",
        routineId: r.id,
        date: command.date,
        occurrenceId: row ? row.id : undefined,
        rebalance: command.rebalance,
      };
    }
    case "move":
      return {
        action: "move",
        id: target(command.id, command.date).id,
        date: command.toDate,
        start: asMinutes(command.start),
        end: asMinutes(command.end),
      };
    case "miss":
      return {
        action: "miss",
        id: target(command.id, command.date).id,
        rebalance: command.rebalance,
      };
    default:
      return {
        action: command.action,
        id: target(command.id, command.date).id,
      };
  }
}

function definition(r: Routine): ChangeSnapshot {
  const details = [
    r.count + " × " + duration(r.minutes) + " · " + r.period,
    r.until ? "Through " + r.until : "Ongoing",
    (r.minimum ? "Minimum " + duration(r.minimum) : "No minimum set") +
      (r.preferred ? " · Preferred " + duration(r.preferred) : ""),
    (r.time === undefined ? "Any time" : time(r.time)) +
      " · " +
      (r.days?.map((n) => weekdays[n]).join(", ") || "Any day"),
    r.priority +
      " priority · " +
      {
        front: "front-loaded",
        even: "evenly distributed",
        flexible: "flexible",
      }[r.strategy],
    r.carry ? "Carry missed occurrences forward" : "Expire at period end",
    "Spacing " +
      (r.spacing ?? (r.period === "daily" ? 0 : 1)) +
      " days · Recovery " +
      (r.recovery ?? 0) +
      " days",
  ];
  if (r.subtypes?.length)
    details.push(r.subtypes.map((s) => s.name + " × " + s.count).join(", "));
  if (r.sequence?.length) details.push(r.sequence.join(" → "));
  return {
    id: plannerId(r),
    date: r.since,
    title: r.title,
    kind: "routine definition",
    category: r.category,
    completed: false,
    automaticEnd: false,
    start: null,
    end: null,
    details,
  };
}

function obligation(row: Occurrence): ChangeSnapshot {
  const { block, first, last, completed, record } = row;
  const details = [
    "For " + first + (first === last ? "" : " – " + last),
    completed
      ? "Completed on " + completed.slice(0, 10)
      : row.status.replace("_", " "),
  ];
  if (record?.misses?.length)
    details.push("Misses recorded · " + record.misses.length);
  if (block && block.title !== row.title)
    details.push("Block · " + block.title);
  return {
    id: plannerId(row),
    date: block?.date ?? first,
    title: row.title,
    category: block?.category ?? row.routine.category,
    kind: "routine occurrence",
    completed: !!completed,
    automaticEnd: false,
    start: block?.start == null ? null : hhmm(block.start),
    end: block?.end == null ? null : hhmm(block.end),
    details,
  };
}

function block(item: Item, desk: Desk, now: Date): ChangeSnapshot {
  if (item.google?.source === "import")
    throw new RangeError("An imported event cannot be changed.");
  const end =
    item.end ??
    (item.start === null
      ? null
      : effectiveEnd(item, readDay(desk, item.date, now).items));
  return {
    id: plannerId(item),
    date: item.date,
    title: item.title,
    category: item.category,
    kind: item.routineKey ? "routine block" : item.kind,
    completed: !!item.completed,
    automaticEnd: item.start !== null && item.end === null,
    start: item.start === null ? null : hhmm(item.start),
    end: end === null ? null : hhmm(end),
  };
}

export function prepareRoutineRequest(
  document: unknown,
  command: RoutineCommand,
  now: Date,
  seed: string,
) {
  if (!validDesk(document)) throw new Error("Planner unavailable.");
  const desk = document as Desk;
  const clock = clockAt(now);
  const action = resolve(desk, command, clock);
  const original = desk.data;
  const first = prepareRoutine(original, action, clock, seed);
  const preview: ChangePreview[] = [];
  const reasons = [first.summary];
  const data = first.data;
  const target =
    "id" in action ? occurrenceById(original, action.id, clock) : undefined;
  const updated = { ...desk, data };
  if (!validDesk(updated))
    throw new RangeError("This would leave an invalid routine.");
  if (
    action.action === "create" ||
    action.action === "edit" ||
    action.action === "pause"
  ) {
    const before =
      action.action === "create"
        ? null
        : original.routines?.find((r) => r.id === action.routineId);
    const known = new Set(original.routines?.map((r) => r.id));
    const after =
      data.routines?.find((r) => !known.has(r.id)) ??
      data.routines?.find((r) => r.id === before?.id);
    if (!after) throw new RangeError("Could not preview the routine rules.");
    preview.push({
      before: before ? definition(before) : null,
      after: definition(after),
    });
  }
  if (target) {
    const after = occurrenceById(data, target.id, clock);
    if (!after) throw new RangeError("Could not preview the occurrence.");
    preview.push({ before: obligation(target), after: obligation(after) });
  }
  for (const { before, after, description } of first.changes) {
    if (!before && !after) continue;
    if (
      target &&
      (before?.routineKey === target.id || after?.routineKey === target.id)
    )
      continue;
    const prior =
      before ??
      (after && !after.routineKey
        ? readDay(desk, after.date, now).items.find((i) => i.id === after.id)
        : null);
    const next = after && block(after, updated, now);
    if (next && after.routineKey) next.details = [description];
    preview.push({
      before: prior ? block(prior, desk, now) : null,
      after: next,
      indirect: !(before?.routineKey || after?.routineKey),
    });
  }
  for (const { id, reason } of first.unplaced) {
    const row = occurrenceById(data, id, clock);
    reasons.push(row ? row.title + " · " + row.first + " · " + reason : reason);
  }
  if (!preview.length)
    throw new RangeError(
      reasons.join(" ").slice(0, 500) || "No routine changes to review.",
    );
  return { document: updated, preview, reasons };
}
