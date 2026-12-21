import { addDays, monday, type Item } from "./planner.ts";
import { materialize, resolveItems, type Series } from "./recurrence.ts";
import type { Schedule } from "./schedule.ts";
import {
  block,
  compareLink,
  imported,
  linkSchedule,
  sameBlock,
  type Block,
  type CalendarState,
  type GoogleEvent,
  type Link,
} from "./googleCalendar.ts";
import type { CalendarClient } from "./googleCalendarClient.ts";

type Candidate = { itemId: string; data: Block };
type Outbound = Candidate & { previous?: { link: Link; event: GoogleEvent } };

// Generate an eight-week rolling horizon even for unopened weeks. Explicit
// dates are included regardless of how far into the future they are. A linked
// occurrence must resolve even when the horizon has moved on to a later date.
export function calendarItems(
  items: Item[],
  series: Series[],
  today: string,
  state: CalendarState,
  schedule?: Schedule,
) {
  if (!series.length) return resolveItems(items, series, schedule);
  const weeks = new Set(
    Array.from({ length: 9 }, (_, i) => monday(addDays(today, 7 * i))),
  );
  for (const item of items) {
    if (item.kind !== "routine" && !imported(item) && item.date >= today)
      weeks.add(monday(item.date));
  }
  const present = new Set(items.map((item) => item.id));
  for (const link of state.links ?? []) {
    if (!present.has(link.itemId)) weeks.add(monday(link.base.date));
  }
  let result = items;
  for (const week of weeks) result = materialize(result, series, week);
  return resolveItems(result, series, schedule);
}
export function candidates(
  items: Item[],
  state: CalendarState,
  today: string,
  explicit: Item[],
  schedule?: Schedule,
) {
  const linked = new Map(state.links?.map((l) => [l.itemId, l]));
  const excluded = new Set(state.excluded);
  const saved = new Set(explicit.map((item) => item.id));
  const horizon = addDays(today, 56);
  const missing: Item[] = [],
    fresh: Candidate[] = [],
    edits: Candidate[] = [];
  for (const item of items) {
    if (
      item.kind === "routine" ||
      imported(item) ||
      item.start === null ||
      excluded.has(item.id)
    )
      continue;
    const link = linked.get(item.id);
    if (
      !link &&
      (item.date < today || (item.date >= horizon && !saved.has(item.id)))
    )
      continue;
    const data = block(
      item,
      items,
      state.openAsFree,
      linkSchedule(schedule, item, link, today),
    );
    if (!data) missing.push(item);
    else if (!link) fresh.push({ itemId: item.id, data });
    else if (!sameBlock(data, link.base)) edits.push({ itemId: item.id, data });
  }
  fresh.sort(
    (a, b) =>
      a.data.date.localeCompare(b.data.date) || a.data.start - b.data.start,
  );
  return { fresh, edits, missing };
}

export function mirrorPlan(
  items: Item[],
  state: CalendarState,
  today: string,
  explicit: Item[],
  events: GoogleEvent[],
  schedule?: Schedule,
) {
  const { fresh, missing } = candidates(
    items,
    state,
    today,
    explicit,
    schedule,
  );
  const outgoing: Outbound[] = [...fresh];
  const matched: Link[] = [];
  const review: ReturnType<typeof compareLink>[] = [];
  for (const link of state.links ?? []) {
    const row = compareLink(
      link,
      items,
      events,
      state.openAsFree,
      schedule,
      today,
    );
    if (row.status === "Changed in Desk" && row.event && row.desk) {
      outgoing.push({
        itemId: link.itemId,
        data: row.desk,
        previous: { link, event: row.event },
      });
    } else if (row.status === "Same edit on both" && row.desk) {
      matched.push({ ...link, base: row.desk });
    } else if (row.status !== "In sync") review.push(row);
  }
  return { outgoing, review, matched, missing };
}

// Persist the last confirmed pair after each batch, including partial
// success. A stopped browser can resume with the same event IDs. Google-side
// edits, deletions, invited guests and overlapping changes always wait.
export async function publishChanges(
  api: CalendarClient,
  state: CalendarState,
  items: Item[],
  plan: ReturnType<typeof mirrorPlan>,
  active: () => boolean,
  progress?: (done: number, total: number) => void,
) {
  if (!api.publish)
    throw new RangeError("Reconnect with publishing enabled to sync changes.");
  const destination = await api.destination(state);
  const links = new Map(state.links?.map((l) => [l.itemId, l]));
  for (const link of plan.matched) links.set(link.itemId, link);
  let failure: unknown;
  let written = 0;
  for (const { itemId, data, previous } of plan.outgoing) {
    if (!active()) break;
    try {
      progress?.(written, plan.outgoing.length);
      if (previous) {
        await api.revise(
          { ...state, destination },
          previous.link,
          previous.event,
          data,
        );
        links.set(itemId, { ...previous.link, base: data });
      } else {
        const result = await api.publishBlock(
          { ...state, destination },
          itemId,
          data,
        );
        links.set(itemId, result.link);
      }
      written++;
    } catch (error) {
      failure = error;
      break;
    }
  }
  const calendar = {
    ...state,
    destination,
    links: [...links.values()],
    syncAll: true,
    lastPush: new Date().toISOString(),
  };
  const next = items.map((item) => {
    const link = links.get(item.id);
    return link
      ? {
          ...item,
          google: {
            source: "published" as const,
            calendarId: destination,
            eventId: link.eventId,
          },
        }
      : item;
  });
  return { calendar, items: next, written, failure };
}
