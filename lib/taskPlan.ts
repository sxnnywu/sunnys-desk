import { addDays, monday, type Item } from "./planner.ts";
import { afterRemoval, type Series } from "./recurrence.ts";
import type { Routine, RoutineRecord } from "./flexible.ts";

// Standalone dated items stay in place. An inbox task never needs a fake date.
export type InboxTask = Omit<Item, "date" | "start" | "end"> & { kind: "task" };
export type WeeklyTarget = {
  id: string;
  title: string;
  category: string;
  count: number;
  since: string;
  paused?: boolean;
};
export type RemovedPlan = {
  id: string;
  place: "archive" | "trash";
  tasks: Item[];
  inbox?: InboxTask;
  removedAt: string;
};
export type Collections = {
  routines?: Routine[];
  routineRecords?: RoutineRecord[];
  inbox?: InboxTask[];
  removed?: RemovedPlan[];
  weekly?: WeeklyTarget[];
};
type Plan = Collections & { items: Item[]; series?: Series[] };

export function toInbox(item: Item): InboxTask {
  const {
    date,
    start,
    end,
    timing,
    originalTime,
    reviewZone,
    taskId,
    google,
    seriesId,
    occurrence,
    exception,
    missed,
    targetId,
    ...rest
  } = item;
  return { ...rest, kind: "task" };
}

export function onDay(row: InboxTask, date: string): Item {
  return { ...row, date, start: null, end: null };
}
export const siblings = (items: Item[], row: Item) =>
  items.filter(
    (i) => i.id === row.id || (!!row.taskId && row.taskId === i.taskId),
  );

// Title, deadline and outcome belong to the task. Dragging a session must
// never move its siblings or clone that session's source/Google metadata.
export function sharedFields(item: Item, updated: Item): Item {
  return {
    ...item,
    title: updated.title,
    category: updated.category,
    short: updated.short,
    due: updated.due,
    completed: updated.completed,
    inProgress: updated.inProgress,
  };
}

export function updateSessions(items: Item[], row: Item, extra: Item[] = []) {
  const taskId = row.taskId ?? (extra.length ? row.id : undefined);
  if (!taskId) return items;
  const copy = items.map((i) =>
    i.id === row.id
      ? { ...i, taskId }
      : i.taskId === taskId
        ? sharedFields(i, row)
        : i,
  );
  return copy.concat(extra.map((i) => sharedFields({ ...i, taskId }, row)));
}

export function storeAway<T extends Plan>(
  data: T,
  id: string,
  place: RemovedPlan["place"],
  when: string,
  group = true,
): T {
  const row = data.items.find((i) => i.id === id);
  const entry = data.inbox?.find((i) => i.id === id);
  if (!entry && !row) return data;
  const tasks = row ? (group ? siblings(data.items, row) : [row]) : [];
  if (
    tasks.some(
      (t) =>
        t.kind === "routine" ||
        t.google?.source === "import" ||
        t.seriesId ||
        t.routineKey,
    )
  )
    return data;
  const remove = new Set(tasks.map((t) => t.id));
  return {
    ...data,
    items: afterRemoval(
      data.items,
      data.items.filter((i) => !remove.has(i.id)),
      data.series,
    ),
    ...(entry ? { inbox: data.inbox!.filter((i) => i.id !== id) } : {}),
    removed: [
      { id, place, tasks, inbox: entry, removedAt: when },
      ...(data.removed ?? []),
    ],
  };
}
export function recover<T extends Plan>(data: T, id: string): T {
  const entry = data.removed?.find((r) => r.id === id);
  if (!entry) return data;
  const ids = new Set([...data.items, ...(data.inbox ?? [])].map((i) => i.id));
  if (
    entry.tasks.some((t) => ids.has(t.id)) ||
    (entry.inbox && ids.has(entry.inbox.id))
  )
    return data;
  const restored = entry.tasks.map((item) => {
    const current =
      item.taskId && data.items.find((i) => i.taskId === item.taskId);
    return current ? sharedFields(item, current) : item;
  });
  return {
    ...data,
    items: data.items.concat(restored),
    ...(entry.inbox ? { inbox: [entry.inbox, ...(data.inbox ?? [])] } : {}),
    removed: data.removed!.filter((r) => r.id !== id),
  };
}

export function deadlines(data: Plan) {
  const dates = new Map<string, (Item | InboxTask)[]>();
  const seen = new Set<string>();
  for (const row of [...(data.inbox ?? []), ...data.items]) {
    if (!row.due || row.completed || row.kind !== "task") continue;
    const key = ("taskId" in row && row.taskId) || row.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = dates.get(row.due) ?? [];
    list.push(row);
    dates.set(row.due, list);
  }
  return dates;
}

export function targetProgress(
  goal: WeeklyTarget,
  items: Item[],
  date: string,
) {
  const start = monday(date),
    end = addDays(start, 7);
  const weekItems = items.filter(
    (i) => i.targetId === goal.id && i.date >= start && i.date < end,
  );
  const done = weekItems.filter((i) => i.completed).length;
  return {
    done,
    planned: weekItems.length - done,
    left: Math.max(0, goal.count - weekItems.length),
    weekItems,
  };
}
