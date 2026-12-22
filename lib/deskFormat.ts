import { migrateShelf } from "./shelf.ts";
import { validRoutines } from "./flexible.ts";
import { validSchedule, validZone } from "./schedule.ts";
import type { Item } from "./planner.ts";

const absolute = (value: unknown): value is string =>
  typeof value === "string" &&
  /(Z|[+-]\d\d:\d\d)$/.test(value) &&
  Number.isFinite(Date.parse(value));
function validTiming(item: Item, template = false) {
  if (
    !item ||
    item.originalTime !== undefined ||
    item.continuationOf !== undefined
  )
    return false;
  if (item.reviewZone !== undefined && typeof item.reviewZone !== "boolean")
    return false;
  if (item.timing === undefined) return true;
  const t = item.timing;
  if (
    !t ||
    !validZone(t.zone) ||
    (item.kind !== "event" && item.kind !== "task") ||
    (t.endZone !== undefined && !validZone(t.endZone)) ||
    item.start === null ||
    !Number.isInteger(item.start)
  )
    return false;
  if (template) return !t.instant && !t.endInstant;
  if (!absolute(t.instant)) return false;
  if (item.end === null) return !t.endInstant;
  if (!absolute(t.endInstant)) return false;
  const minutes = (Date.parse(t.endInstant) - Date.parse(t.instant)) / 60000;
  return minutes > 0 && minutes <= 1440;
}

export function validDesk(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const doc = value as Record<string, any>;
  if (
    doc.schema !== 1 ||
    doc.timeZone !== "America/Toronto" ||
    !doc.data ||
    !doc.prefs?.look?.theme ||
    !Array.isArray(doc.prefs.favorites)
  )
    return false;
  if (doc.extras !== undefined) {
    try {
      migrateShelf(doc.extras);
    } catch {
      return false;
    }
  }
  const { items, logs, series, boundaries } = doc.data;
  if (
    ![items, logs, series, boundaries, doc.prefs.categories].every(
      Array.isArray,
    )
  )
    return false;
  const ids = new Set<string>();
  const day = (d: unknown) =>
    typeof d === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d));
  const task = (t: any) =>
    t?.kind === "task" &&
    typeof t.id === "string" &&
    typeof t.title === "string" &&
    typeof t.category === "string" &&
    (t.due === undefined || day(t.due));
  const { inbox = [], weekly = [], removed = [], calendar } = doc.data;
  if (![inbox, weekly, removed].every(Array.isArray)) return false;
  if (
    (doc.data.schedule !== undefined && !validSchedule(doc.data.schedule)) ||
    series.some((s: any) => !validTiming(s?.template, true))
  )
    return false;
  for (const entry of inbox) {
    if (
      !task(entry) ||
      ids.has(entry.id) ||
      entry.date !== undefined ||
      entry.start !== undefined ||
      entry.end !== undefined ||
      entry.google
    )
      return false;
    ids.add(entry.id);
  }
  for (const goal of weekly) {
    if (
      !goal ||
      typeof goal.id !== "string" ||
      typeof goal.title !== "string" ||
      typeof goal.category !== "string" ||
      !Number.isInteger(goal.count) ||
      goal.count < 1 ||
      goal.count > 99 ||
      !day(goal.since)
    )
      return false;
  }
  for (const r of removed) {
    if (
      !r ||
      !["archive", "trash"].includes(r.place) ||
      typeof r.id !== "string" ||
      !Array.isArray(r.tasks) ||
      (r.inbox ? !task(r.inbox) || r.tasks.length !== 0 : !r.tasks.length) ||
      r.tasks.some(
        (t: any) =>
          !t ||
          !day(t.date) ||
          !validTiming(t) ||
          typeof t.id !== "string" ||
          typeof t.title !== "string" ||
          typeof t.category !== "string" ||
          !["task", "event", "flex"].includes(t.kind),
      )
    )
      return false;
  }
  if (
    calendar !== undefined &&
    (!calendar ||
      typeof calendar !== "object" ||
      Array.isArray(calendar) ||
      ![
        calendar.links ?? [],
        calendar.selected ?? [],
        calendar.excluded ?? [],
      ].every(Array.isArray) ||
      (calendar.links ?? []).some(
        (l: any) =>
          !l ||
          typeof l.itemId !== "string" ||
          typeof l.eventId !== "string" ||
          !day(l.base?.date) ||
          typeof l.base.title !== "string" ||
          !Number.isInteger(l.base.start) ||
          !Number.isInteger(l.base.end),
      ) ||
      (calendar.destination !== undefined &&
        typeof calendar.destination !== "string") ||
      (calendar.openAsFree !== undefined &&
        typeof calendar.openAsFree !== "boolean") ||
      (calendar.syncAll !== undefined && typeof calendar.syncAll !== "boolean"))
  )
    return false;
  for (const item of items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      ids.has(item.id) ||
      !validTiming(item) ||
      typeof item.title !== "string" ||
      typeof item.category !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      !["task", "routine", "event", "flex"].includes(item.kind)
    )
      return false;
    if (
      item.google &&
      (!["import", "published"].includes(item.google.source) ||
        typeof item.google.calendarId !== "string" ||
        typeof item.google.eventId !== "string" ||
        (item.google.source === "import" && item.kind !== "event"))
    )
      return false;
    if (
      (item.taskId !== undefined &&
        (typeof item.taskId !== "string" ||
          item.kind !== "task" ||
          item.seriesId)) ||
      (item.shelfId !== undefined && typeof item.shelfId !== "string") ||
      (item.targetId !== undefined && typeof item.targetId !== "string")
    )
      return false;
    if (
      item.source &&
      (typeof item.source.url !== "string" ||
        !/^https:\/\/(app\.notion\.com|www\.notion\.so)\//.test(
          item.source.url,
        ))
    )
      return false;
    const { start, end } = item;
    if (
      start !== null &&
      (!Number.isInteger(start) || start < 0 || start > 1440)
    )
      return false;
    if (
      end !== null &&
      (!Number.isInteger(end) ||
        (end < 0 &&
          !(item.kind === "event" && item.timing?.endZone && end >= -1440)))
    )
      return false;
    // Midnight still ends a single day. Only an event shorter than a full
    // day can continue into tomorrow, stored once on its departure date.
    if (
      end > 1440 &&
      (item.kind !== "event" ||
        !day(item.date) ||
        start === null ||
        start >= 1440 ||
        (!item.timing && end - start >= 1440))
    )
      return false;
    ids.add(item.id);
  }
  return (
    validRoutines(doc.data) &&
    doc.prefs.categories.every(
      (c: Record<string, unknown>) =>
        c &&
        typeof c.name === "string" &&
        typeof c.color === "string" &&
        /^#[0-9a-f]{6}$/i.test(c.color),
    )
  );
}
