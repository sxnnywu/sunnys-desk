import { localTimestamp, type DeskClock } from "./clock.ts";
import {
  occurrenceById,
  occurrences,
  periodFor,
  validDay,
  validRoutine,
  validRoutines,
  type Routine,
  type RoutineData,
  type RoutineRecord,
  type Occurrence,
} from "./flexible.ts";
import {
  addDays,
  capacity,
  conflicts,
  dayItems,
  effectiveEnd,
  unplacedMinutes,
  type Item,
} from "./planner.ts";
import { afterRemoval, itemsOn } from "./recurrence.ts";
import { planRoutines } from "./routinePlan.ts";
import { windDownMatches } from "./nested.ts";
import { roomFor } from "./deskSuggestions.ts";

type Definition = Omit<Routine, "id" | "until">;
export type RoutineAction =
  | { action: "windDownPair"; date: string; categories?: [string, string] }
  | { action: "create"; routine: Definition; plan?: boolean }
  | { action: "edit"; routineId: string; routine: Definition }
  | { action: "pause"; routineId: string; date: string }
  | {
      action: "plan";
      date: string;
      routineId?: string;
      rebalance?: boolean;
      occurrenceId?: string;
    }
  | {
      action: "complete" | "skip" | "unschedule" | "reopen";
      id: string;
    }
  | { action: "miss"; id: string; rebalance?: boolean }
  | { action: "move"; id: string; date: string; start: number; end: number }
  | { action: "adopt"; id: string; itemId: string };

type Change = { before: Item | null; after: Item | null; description: string };
type Move = {
  id: string;
  date: string;
  start: number;
  end: number;
  reason: string;
};
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RangeError(message);
}

export function blockProblem(
  data: RoutineData,
  o: Occurrence,
  item: Item,
  clock: DeskClock,
) {
  const { date, start, end } = item;
  if (o.status === "completed") return "Reopen this session before moving it.";
  if (o.status === "expired" || o.status === "skipped")
    return "This session is closed.";
  if (!validDay(date) || date < o.first || (!o.routine.carry && date > o.last))
    return "Choose a day in this routine’s period.";
  if (
    start === null ||
    end === null ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    start >= end
  )
    return "Choose both a start and an end.";
  if (end - start < (o.routine.minimum ?? 1))
    return "This time is shorter than the routine’s minimum.";
  if (date < clock.today || (date === clock.today && start < clock.now))
    return "Choose a time that hasn’t passed.";
  const spacing = o.routine.spacing ?? (o.routine.period === "daily" ? 0 : 1);
  if (
    spacing &&
    occurrences(
      { ...data, routines: [o.routine] },
      addDays(date, -spacing),
      addDays(date, spacing),
      clock,
    ).some((other) => {
      if (
        other.id === o.id ||
        other.routine.id !== o.routine.id ||
        other.status === "missed" ||
        other.status === "expired"
      )
        return false;
      const when =
        other.completed?.slice(0, 10) ??
        other.block?.date ??
        other.nested?.date;
      return (
        when &&
        Math.abs(Date.parse(date) - Date.parse(when)) < spacing * 86400000
      );
    })
  )
    return "Leave more space between sessions or adjust the spacing rule.";
  const rest = afterRemoval(
    data.items,
    data.items.filter((i) => i.id !== item.id),
    data.series,
  );
  const day = dayItems(itemsOn({ ...data, items: rest }, date, clock), date);
  if (
    conflicts(day, item).length ||
    day.some(
      (i) =>
        i.start !== null &&
        i.end === null &&
        i.start <= start &&
        (effectiveEnd(i, day) ?? Infinity) > start,
    )
  )
    return "That time is already occupied. Pick another slot.";
  if (o.routine.placement) {
    const { gaps } = capacity([...day, item], date, clock);
    const reserved = day.flatMap((i) =>
      i.kind === "routine"
        ? (i.routineNeeds ?? [])
        : i.kind === "flex"
          ? [unplacedMinutes(i, effectiveEnd(i, day), clock.today) ?? Infinity]
          : [],
    );
    if (
      !roomFor(
        gaps,
        reserved.sort((a, b) => b - a),
      )
    )
      return "That would use time reserved for other commitments.";
  }
  return "";
}

function recordFor(o: Occurrence, clock: DeskClock, markMiss = false) {
  const record: RoutineRecord = { ...o.record, id: o.id };
  if (markMiss) {
    delete record.returnedToParent;
    const when =
      o.block && o.status === "missed"
        ? localTimestamp({
            today: o.block.date,
            now: Math.min(1439, o.block.end!),
          })
        : localTimestamp(clock);
    record.misses = [...(record.misses ?? []), when];
  }
  return record;
}

function updateRecord<T extends RoutineData>(
  data: T,
  record: RoutineRecord,
): T {
  return {
    ...data,
    routineRecords: [
      ...(data.routineRecords ?? []).filter((r) => r.id !== record.id),
      record,
    ],
  };
}

// The ordinary task editor and drag target keep their familiar controls.
// Route any calendar changes through the same constraints as agent proposals.
export function updateRoutineBlock<T extends RoutineData>(
  data: T,
  item: Item,
  clock: DeskClock,
): T {
  const o = occurrenceById(data, item.routineKey!, clock);
  check(
    o?.block && o.block.id === item.id,
    "This session changed. Reopen it to try again.",
  );
  const moved =
    o.block.start !== item.start ||
    o.block.end !== item.end ||
    o.block.date !== item.date;
  if (moved) {
    const problem = blockProblem(data, o, item, clock);
    check(!problem, problem);
  }
  if (item.completed && !o.completed)
    check(o.first <= clock.today, "This period hasn’t started yet.");
  const record = recordFor(o, clock, moved && o.status === "missed");
  if (moved) record.moves = (record.moves ?? 0) + 1;
  record.completed = item.completed;
  const rest = moved
    ? afterRemoval(
        data.items,
        data.items.filter((i) => i.id !== item.id),
        data.series,
      )
    : data.items;
  const items = moved
    ? [...rest, item]
    : rest.map((i) => (i.id === item.id ? item : i));
  const result = updateRecord({ ...data, items }, record);
  check(validRoutines(result), "Keep a routine as a single scheduled task.");
  return result;
}

export function prepareRoutine<T extends RoutineData>(
  original: T,
  command: RoutineAction,
  clock: DeskClock,
  seed: string,
) {
  let data = original;
  const changes: Change[] = [];
  let unplaced: { id: string; reason: string }[] = [];
  let summary = "";
  const stamp = localTimestamp(clock);
  const id = "routine-" + seed;
  const get = (key: string) => {
    const row = occurrenceById(data, key, clock);
    check(row, "That session is no longer available.");
    return row;
  };
  function remove(block: Item) {
    data = {
      ...data,
      items: afterRemoval(
        data.items,
        data.items.filter((i) => i.id !== block.id),
        data.series,
      ),
    };
  }
  function place(moves: Move[]) {
    const rows = moves.map((m) => get(m.id));
    const ids = new Set(moves.map((m) => m.id));
    check(ids.size === moves.length, "A session can only have one block.");
    const rest = afterRemoval(
      data.items,
      data.items.filter((i) => !i.routineKey || !ids.has(i.routineKey)),
      data.series,
    );
    const placed = moves.map(({ date, start, end, reason }, index) => {
      const o = rows[index];
      check(
        ["scheduled", "missed", "unscheduled"].includes(o.status) ||
          (command.action === "move" && o.status === "in_progress"),
        "Only open sessions can be planned.",
      );
      check(
        date >= o.first &&
          (date <= o.last || o.routine.carry) &&
          end > start &&
          end <= 1440 &&
          start >= 0 &&
          (date > clock.today || (date === clock.today && start >= clock.now)),
        "Choose a future slot in this period.",
      );
      // Rebalancing a missed block in the same operation keeps any adopted
      // item's original ID, Google link, title and notes.
      const prior =
        o.block ??
        (command.action === "miss" && command.id === o.id
          ? original.items.find((i) => i.routineKey === o.id)
          : undefined);
      const after: Item = {
        ...(prior ?? {
          id: "block-" + o.id,
          title: o.title,
          category: o.routine.category,
          kind: "task",
        }),
        routineKey: o.id,
        date,
        start,
        end,
        inProgress: undefined,
      };
      if (o.block || o.nested || o.record?.misses?.length) {
        const r = recordFor(o, clock, !!o.block && o.status === "missed");
        r.moves = (r.moves ?? 0) + 1;
        data = updateRecord(data, r);
      }
      changes.push({ before: prior ?? null, after, description: reason });
      return after;
    });
    if (placed.length) data = { ...data, items: [...rest, ...placed] };
  }
  function plan(options: Extract<RoutineAction, { action: "plan" }>) {
    check(validDay(options.date), "Choose a valid planning date.");
    if (options.routineId)
      check(
        data.routines?.some((r) => r.id === options.routineId),
        "Choose a current routine.",
      );
    if (options.occurrenceId) get(options.occurrenceId);
    const draft = planRoutines(data, options.date, clock, options);
    place(draft.moves);
    unplaced = draft.unplaced;
    if (!summary)
      summary = draft.moves.length
        ? (options.rebalance ? "Rebalance" : "Schedule") +
          " " +
          draft.moves.length +
          (draft.moves.length === 1 ? " session" : " sessions")
        : "No blocks to change";
  }
  const c = command;
  if (c.action === "plan") plan(c);
  else if (c.action === "windDownPair") {
    check(validDay(c.date), "Choose a valid start date.");
    const routines = data.routines ?? [];
    const additions: Routine[] = [];
    for (const [i, matches] of windDownMatches(routines, c.date).entries()) {
      const title = i === 0 ? "Journalling" : "Reading";
      if (matches.length) {
        check(
          matches.length === 1 &&
            matches[0].placement?.parent === "wind-down" &&
            matches[0].since <= c.date,
          title +
            " already exists. Edit the existing routine to avoid a duplicate.",
        );
        continue;
      }
      additions.push({
        id: id + (i === 0 ? "-journal" : "-read"),
        title,
        period: "daily",
        since: c.date,
        category: c.categories?.[i] ?? (i === 0 ? "Personal" : "Learning"),
        count: 1,
        minutes: 30,
        preferred: 30,
        minimum: i === 0 ? 10 : 15,
        priority: "normal",
        strategy: "flexible",
        carry: false,
        placement: { mode: "nested", parent: "wind-down", order: i + 1 },
      });
    }
    check(additions.length, "Both routines are already in Wind down.");
    data = { ...data, routines: [...routines, ...additions] };
    summary =
      "Add " +
      additions.map((r) => r.title).join(" and ") +
      " inside Wind down";
    changes.push({ before: null, after: null, description: summary });
  } else if (
    c.action === "create" ||
    c.action === "edit" ||
    c.action === "pause"
  ) {
    let since = c.action === "pause" ? c.date : c.routine.since;
    let routines = [...(data.routines ?? [])];
    if (c.action !== "create") {
      const old = routines.find((r) => r.id === c.routineId);
      check(old && !old.until, "That routine has already ended.");
      const replace = c.action === "edit" && old.since > clock.today;
      const until =
        c.action === "pause"
          ? c.date
          : replace
            ? addDays(old.since, -1)
            : periodFor(old.period, clock.today).last;
      check(
        validDay(until) &&
          until >= clock.today &&
          (replace || until >= old.since),
        "Choose an end date on or after today and the start date.",
      );
      const affected = (key: string) =>
        key.startsWith(old.id + ":") && (replace || key.split(":")[1] > until);
      check(
        !data.routineRecords?.some((r) => affected(r.id) && r.completed),
        "A future session has already been completed. Keep it in this plan.",
      );
      const removeIds = new Set<string>();
      for (const before of data.items) {
        if (
          !before.routineKey?.startsWith(old.id + ":") ||
          before.date <= until
        )
          continue;
        check(
          !before.completed && !before.inProgress,
          "A future session is in progress or completed. Keep it in this plan.",
        );
        removeIds.add(before.id);
        changes.push({
          before,
          after: null,
          description: "Remove future block",
        });
      }
      routines = replace
        ? routines.filter((r) => r.id !== old.id)
        : routines.map((r) => (r.id === old.id ? { ...r, until } : r));
      data = {
        ...data,
        routines,
        items: afterRemoval(
          data.items,
          data.items.filter((i) => !removeIds.has(i.id)),
          data.series,
        ),
        routineRecords: data.routineRecords?.filter((r) => !affected(r.id)),
      };
      since = addDays(until, 1);
      // Editing creates a new definition. Keep vacation pauses attached
      // across that split without changing pauses on historical dates.
      if (c.action === "edit" && data.schedule?.vacations.length) {
        const vacations = data.schedule.vacations.map((trip) => {
          if (trip.end < since || !trip.paused.includes(old.id)) return trip;
          const paused = trip.paused.filter(
            (key) => key !== old.id || (!replace && trip.start < since),
          );
          return { ...trip, paused: [...paused, id] };
        });
        data = { ...data, schedule: { ...data.schedule, vacations } };
      }
      summary =
        c.action === "pause"
          ? "Stop " + old.title + " after " + until
          : "Update " + old.title + " from " + since;
    }
    if (c.action !== "pause") {
      const routine = { ...c.routine, id, since };
      check(
        validRoutine(routine) &&
          routine.until === undefined &&
          !routines.some((r) => r.id === id),
        "Check the dates, durations, counts and sequence for this routine.",
      );
      routines = [...routines, routine];
      data = { ...data, routines };
      if (c.action === "create") {
        summary = "Create " + routine.title;
        if (c.plan)
          plan({
            action: "plan",
            routineId: id,
            date: since < clock.today ? clock.today : since,
          });
      }
    }
    changes.unshift({ before: null, after: null, description: summary });
  } else {
    const o = get(c.id);
    const before = o.block ?? null;
    const record = recordFor(
      o,
      clock,
      c.action === "miss" ||
        (c.action === "unschedule" && o.status === "missed"),
    );
    if (c.action === "move") {
      const test: Item = {
        id: before?.id ?? "block-" + o.id,
        kind: "task",
        title: o.title,
        category: o.routine.category,
        start: c.start,
        end: c.end,
        date: c.date,
      };
      const problem = blockProblem(data, o, test, clock);
      check(!problem, problem);
      summary = (before ? "Move " : "Schedule ") + o.title;
      place([{ ...c, reason: summary }]);
    } else if (c.action === "adopt") {
      const source = data.items.find((i) => i.id === c.itemId);
      check(
        !before &&
          !o.completed &&
          o.status !== "skipped" &&
          source &&
          !source.seriesId &&
          !source.timing &&
          !source.routineKey &&
          !source.taskId &&
          !source.targetId &&
          source.google?.source !== "import" &&
          (source.kind === "task" || source.kind === "event") &&
          source.start !== null &&
          source.end !== null &&
          source.end > source.start &&
          source.date >= o.first &&
          (source.date <= o.last || o.routine.carry),
        "Choose an unlinked, floating block in this period with both times set.",
      );
      const after: Item = { ...source, kind: "task", routineKey: o.id };
      summary = "Link existing block to " + o.title;
      data = updateRecord(
        {
          ...data,
          items: data.items.map((i) => (i.id === source.id ? after : i)),
        },
        { ...record, completed: source.completed },
      );
      changes.push({ before: source, after, description: summary });
    } else {
      check(
        c.action === "reopen"
          ? !!o.completed || o.status === "skipped"
          : !o.completed && o.status !== "skipped",
        "Reopen a closed session before changing it.",
      );
      let after = before;
      switch (c.action) {
        case "complete":
          check(
            (o.nested?.date ?? o.first) <= clock.today,
            "This session hasn’t started yet.",
          );
          record.completed = stamp;
          if (o.nested && o.nested.start !== null && o.nested.end !== null) {
            const { date, start, end, parentStart, parentEnd } = o.nested;
            record.nested = { date, start, end, parentStart, parentEnd };
          }
          summary = "Complete " + o.title;
          break;
        case "reopen":
          delete record.completed;
          delete record.nested;
          delete record.skipped;
          summary = "Reopen " + o.title;
          break;
        case "skip":
          record.skipped = true;
          summary = "Skip " + o.title;
          after = null;
          break;
        case "miss":
          summary = "Mark " + o.title + " missed";
          after = null;
          break;
        case "unschedule":
          check(before, "This session has no block.");
          summary = "Remove block for " + o.title;
          if (o.routine.placement) {
            record.moves = (record.moves ?? 0) + 1;
            if (record.misses?.length) record.returnedToParent = true;
            summary = "Return " + o.title + " to its parent";
          }
          after = null;
          break;
        default:
          throw new Error("Unknown routine action.");
      }
      if (before && !after) remove(before);
      if (after) {
        const block = {
          ...after,
          completed: record.completed,
          inProgress: undefined,
        };
        data = {
          ...data,
          items: data.items.map((i) => (i.id === block.id ? block : i)),
        };
        after = block;
      }
      data = updateRecord(data, record);
      if (c.action === "miss" && c.rebalance) {
        const catchingUp = o.routine.carry && o.last < clock.today;
        summary += " and rebalance";
        plan({
          action: "plan",
          routineId: o.routine.id,
          date: catchingUp ? clock.today : o.first,
          occurrenceId: catchingUp ? o.id : undefined,
          rebalance: true,
        });
      }
      if (!changes.some((change) => change.after?.routineKey === o.id))
        changes.push({ before, after, description: summary });
    }
  }
  check(
    validRoutines(data),
    "A routine needs a valid definition and a single time block per session.",
  );
  // Include previously automatic ends pinned by a lost anchor in review and undo.
  const previous = new Map(original.items.map((i) => [i.id, i]));
  const changed = new Set(changes.map((c) => c.after?.id));
  for (const after of data.items) {
    const before = previous.get(after.id);
    if (
      !changed.has(after.id) &&
      before !== after &&
      !after.routineKey &&
      after.end !== null &&
      (!before || before.end === null)
    )
      changes.push({
        before: before ?? null,
        after,
        description: "Keep the previous end time",
      });
  }
  return { data, summary, changes, unplaced };
}
