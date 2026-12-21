import { clockAt, DEFAULT_TIME_ZONE } from "./clock.ts";
import { addDays, effectiveEnd, monday, type Item } from "./planner.ts";
import { afterRemoval, type Series } from "./recurrence.ts";

export type Block = {
  title: string;
  date: string;
  start: number;
  end: number;
  freeMarker?: true;
};
export type Link = { itemId: string; eventId: string; base: Block };
export type CalendarState = {
  syncAll?: boolean;
  openAsFree?: boolean;
  lastPush?: string;
  excluded?: string[];
  selected?: string[];
  lastImport?: string;
  first?: string;
  until?: string;
  destination?: string;
  links?: Link[];
  // Generate a fresh ID when someone explicitly unlinks, then republishes.
  generation?: Record<string, number>;
};

type EventTime = { date?: string; dateTime?: string; timeZone?: string };
export type GoogleEvent = {
  id: string;
  etag?: string;
  iCalUID?: string;
  summary?: string;
  status?: string;
  start?: EventTime;
  end?: EventTime;
  transparency?: string;
  recurrence?: string[];
  recurringEventId?: string;
  attendees?: { self?: boolean; responseStatus?: string }[];
  attendeesOmitted?: boolean;
  extendedProperties?: { private?: { deskBlock?: string } };
};
export type CalendarEntry = {
  id: string;
  summary: string;
  primary?: boolean;
  description?: string;
  accessRole: string;
};

export const marker = "Published blocks from Sunny’s Desk · desk-calendar-v1";
export function isDestination(entry: CalendarEntry) {
  return (
    !entry.primary &&
    entry.accessRole === "owner" &&
    entry.description === marker
  );
}
export function windowFor(date: string) {
  const first = addDays(monday(date), -7);
  return { first, until: addDays(first, 56) };
}

// Convert Toronto wall time to an instant independently of the browser’s time
// zone. Reject skipped or repeated local hours when sending an event to Google.
export function instantAt(date: string, minutes: number) {
  const wall = Date.parse(date + "T00:00:00Z") + minutes * 60_000;
  const match = (epoch: number) => {
    const { today, now } = clockAt(new Date(epoch));
    return Date.parse(today + "T00:00:00Z") + now * 60_000 === wall;
  };
  // Toronto has exactly these two possible UTC offsets for modern dates.
  const choices = [4, 5].map((h) => wall + h * 3_600_000).filter(match);
  if (choices.length !== 1)
    throw new RangeError("Choose a time outside the Toronto clock change.");
  return new Date(choices[0]).toISOString();
}
function point(value?: EventTime) {
  if (value?.date) return { today: value.date, now: 0 };
  if (!value?.dateTime) return null;
  // Google normally supplies an offset. Never interpret an unzoned instant
  // in the browser's current travel timezone.
  if (!/(Z|[+-]\d\d:\d\d)$/.test(value.dateTime)) {
    if (value.timeZone !== DEFAULT_TIME_ZONE) return null;
    const match = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(value.dateTime);
    return match
      ? { today: match[1], now: Number(match[2]) * 60 + Number(match[3]) }
      : null;
  }
  const when = new Date(value.dateTime);
  return Number.isFinite(when.getTime()) ? clockAt(when) : null;
}
function title(event: GoogleEvent) {
  return (
    event.summary
      ?.replace(/[\p{Cc}]/gu, " ")
      .trim()
      .slice(0, 240) || "Busy"
  );
}
function ignored(event: GoogleEvent) {
  return (
    event.status === "cancelled" ||
    event.transparency === "transparent" ||
    !!event.attendees?.some((a) => a.self && a.responseStatus === "declined")
  );
}
export function imported(item: Item) {
  return item.google?.source === "import";
}

export function importPreview(
  items: Item[],
  calendars: { calendarId: string; events: GoogleEvent[] }[],
  range: ReturnType<typeof windowFor>,
  series: Series[] = [],
) {
  const old = items.filter(imported);
  const key = (c: string, e: string, d: string) => JSON.stringify([c, e, d]);
  const previous = new Map(
    old.map((i) => [key(i.google!.calendarId, i.google!.eventId, i.date), i]),
  );
  const incoming = new Map<string, Item>();
  const seen = new Set<string>();
  for (const { calendarId, events } of calendars) {
    for (const event of events) {
      if (ignored(event) || event.extendedProperties?.private?.deskBlock)
        continue;
      const start = point(event.start),
        end = point(event.end);
      if (!start || !end || !event.id)
        throw new RangeError(
          "Google returned an incomplete event. The existing calendar is unchanged.",
        );
      // Collapse copies of the same invitation on multiple calendars. Repeated
      // instances share an iCalUID, but have distinct times and Google IDs.
      const uid = event.iCalUID && JSON.stringify([event.iCalUID, start, end]);
      if (uid && seen.has(uid)) continue;
      if (uid) seen.add(uid);
      let date = start.today < range.first ? range.first : start.today;
      for (; date < range.until && date <= end.today; date = addDays(date, 1)) {
        const from = date === start.today ? start.now : 0;
        const to = date === end.today ? end.now : 1440;
        if (from >= to) continue;
        const identity = key(calendarId, event.id, date);
        incoming.set(identity, {
          id: previous.get(identity)?.id ?? crypto.randomUUID(),
          title: title(event),
          date,
          start: from,
          end: to,
          kind: "event",
          category: "Google Calendar",
          google: { source: "import", calendarId, eventId: event.id },
        });
        if (incoming.size > 2500)
          throw new RangeError(
            "Too many events for one refresh. Select fewer calendars.",
          );
      }
    }
  }
  const added: Item[] = [],
    changed: Item[] = [];
  for (const [id, item] of incoming) {
    const before = previous.get(id);
    if (!before) added.push(item);
    else if (
      before.title !== item.title ||
      before.start !== item.start ||
      before.end !== item.end
    )
      changed.push(item);
  }
  const removed = old.filter(
    (i) => !incoming.has(key(i.google!.calendarId, i.google!.eventId, i.date)),
  );
  return {
    added,
    changed,
    removed,
    items: afterRemoval(
      items,
      [...items.filter((i) => !imported(i)), ...incoming.values()],
      series,
    ),
  };
}

export function block(
  item: Item | undefined,
  items: Item[],
  openAsFree = false,
): Block | null {
  if (!item || item.kind === "routine" || imported(item) || item.start === null)
    return null;
  const end = effectiveEnd(item, items);
  // Google requires an end even for a point in time. Only the Google copy
  // gets a one-minute interval. It never reserves time in either calendar.
  if (end === null && openAsFree && item.start < 1440)
    return {
      title: item.title,
      date: item.date,
      start: item.start,
      end: item.start + 1,
      freeMarker: true as const,
    };
  return end !== null && end > item.start
    ? { title: item.title, date: item.date, start: item.start, end }
    : null;
}

export function remoteBlock(event: GoogleEvent): Block | null {
  const start = point(event.start),
    end = point(event.end);
  const marker =
    event.transparency === "transparent" &&
    event.extendedProperties?.private?.deskBlock === event.id;
  if (
    !start ||
    !end ||
    !event.start?.dateTime ||
    !event.end?.dateTime ||
    ignored(marker ? { ...event, transparency: "opaque" } : event)
  )
    return null;
  // Linked blocks keep one identity across midnight. Measure the end on
  // the start date's wall clock, even across a Toronto offset change.
  const until =
    start.today === end.today
      ? end.now
      : addDays(start.today, 1) === end.today &&
          (end.now === 0 || end.now < start.now)
        ? 1440 + end.now
        : 0;
  if (marker)
    return until === start.now + 1
      ? {
          title: title(event),
          date: start.today,
          start: start.now,
          end: until,
          freeMarker: true,
        }
      : null;
  return until > start.now
    ? { title: title(event), date: start.today, start: start.now, end: until }
    : null;
}

export function calendarPayload(data: Block) {
  const when = (n: number) => ({
    dateTime: instantAt(data.date, n),
    timeZone: DEFAULT_TIME_ZONE,
  });
  return {
    summary: data.title,
    start: when(data.start),
    end: when(data.end),
    transparency: data.freeMarker ? "transparent" : "opaque",
  };
}

export function sameBlock(a: Block | null, b: Block | null) {
  return (
    !!a &&
    !!b &&
    a.title === b.title &&
    a.start === b.start &&
    a.end === b.end &&
    a.freeMarker === b.freeMarker &&
    a.date === b.date
  );
}

export function compareLink(
  link: Link,
  items: Item[],
  events: GoogleEvent[],
  openAsFree = false,
) {
  const item = items.find((i) => i.id === link.itemId);
  const found = events.find((e) => e.id === link.eventId);
  const event = found?.status === "cancelled" ? undefined : found;
  const desk = block(item, items, openAsFree),
    google = event ? remoteBlock(event) : null;
  const unsafe =
    event &&
    (!event.etag ||
      event.recurrence ||
      event.recurringEventId ||
      event.attendees?.length ||
      event.attendeesOmitted ||
      event.extendedProperties?.private?.deskBlock !== link.eventId);
  const status = unsafe
    ? "Protected in Google"
    : !item
      ? "Removed from Desk"
      : !event
        ? "Removed from Google"
        : !desk || !google
          ? "Unsupported time"
          : sameBlock(desk, google)
            ? sameBlock(link.base, desk)
              ? "In sync"
              : "Same edit on both"
            : sameBlock(link.base, desk)
              ? "Changed in Google"
              : sameBlock(link.base, google)
                ? "Changed in Desk"
                : "Both changed";
  return { item, event, desk, google, status, link };
}

// Deterministic, opaque, base32hex-safe event IDs allow a retry after a lost
// response to recover the original Google event without exporting private IDs.
export async function publishId(calendar: CalendarState, itemId: string) {
  const id = JSON.stringify([
    calendar.destination,
    itemId,
    calendar.generation?.[itemId] ?? 0,
  ]);
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(id),
  );
  return (
    "desk" +
    Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("")
  );
}

export function setLink(
  items: Item[],
  state: CalendarState,
  itemId: string,
  link?: Link,
  apply?: Block,
) {
  const links = (state.links ?? []).filter((l) => l.itemId !== itemId);
  if (link) links.push(link);
  const generation = { ...state.generation };
  if (!link) generation[itemId] = (generation[itemId] ?? 0) + 1;
  const next = items.map((item) => {
    if (item.id !== itemId) return item;
    const result = { ...item };
    if (apply) {
      const { freeMarker, ...edit } = apply;
      Object.assign(result, edit);
      if (freeMarker) result.end = null;
      if (result.seriesId) result.exception = true;
      delete result.short;
    }
    if (link)
      result.google = {
        source: "published",
        eventId: link.eventId,
        calendarId: state.destination!,
      };
    else delete result.google;
    return result;
  });
  const excluded = (state.excluded ?? []).filter((id) => id !== itemId);
  if (!link) excluded.push(itemId);
  return { items: next, calendar: { ...state, links, generation, excluded } };
}
