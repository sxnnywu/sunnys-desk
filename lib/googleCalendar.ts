import { DEFAULT_TIME_ZONE } from "./clock.ts";
import { addDays, effectiveEnd, monday, type Item } from "./planner.ts";
import { afterRemoval, type Series } from "./recurrence.ts";
import {
  defaultSchedule,
  localAt,
  localSpanAt,
  projectItem,
  toInstant,
  validZone,
  zoneAt,
  zoneOn,
  type Schedule,
} from "./schedule.ts";

export type Block = {
  title: string;
  date: string;
  start: number;
  end: number;
  freeMarker?: true;
  timing?: Item["timing"];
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

// Ambiguous or skipped local times need a decision before publishing.
export function instantAt(
  date: string,
  minutes: number,
  zone = DEFAULT_TIME_ZONE,
) {
  try {
    return toInstant(date, minutes, zone, true);
  } catch {
    throw new RangeError(
      "Choose a time outside the clock change in " + zone + ".",
    );
  }
}
function point(value?: EventTime, schedule?: Schedule) {
  if (value?.date) return { today: value.date, now: 0, instant: undefined };
  if (!value?.dateTime) return null;
  let instant: string;
  if (!/(Z|[+-]\d\d:\d\d)$/.test(value.dateTime)) {
    if (!value.timeZone || !validZone(value.timeZone)) return null;
    const match = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(value.dateTime);
    if (!match) return null;
    instant = instantAt(
      match[1],
      Number(match[2]) * 60 + Number(match[3]),
      value.timeZone,
    );
  } else {
    const when = new Date(value.dateTime);
    if (!Number.isFinite(when.getTime())) return null;
    instant = when.toISOString();
  }
  const { date, minute } = localAt(
    instant,
    zoneAt(schedule, new Date(instant)),
  );
  return { today: date, now: minute, instant };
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
  schedule?: Schedule,
) {
  const old = items.filter(imported);
  const key = (c: string, e: string, d: string, t?: Item["timing"]) =>
    JSON.stringify([c, e, schedule && t?.instant ? t.instant.slice(0, 10) : d]);
  const previous = new Map(
    old.map((i) => [
      key(i.google!.calendarId, i.google!.eventId, i.date, i.timing),
      i,
    ]),
  );
  const incoming = new Map<string, Item>();
  const seen = new Set<string>();
  for (const { calendarId, events } of calendars) {
    for (const event of events) {
      if (ignored(event) || event.extendedProperties?.private?.deskBlock)
        continue;
      const start = point(event.start, schedule),
        end = point(event.end, schedule);
      if (!start || !end || !event.id || !!start.instant !== !!end.instant)
        throw new RangeError(
          "Google returned an incomplete event. The existing calendar is unchanged.",
        );
      // Collapse copies of the same invitation on multiple calendars. Repeated
      // instances share an iCalUID, but have distinct times and Google IDs.
      const uid = event.iCalUID && JSON.stringify([event.iCalUID, start, end]);
      if (uid && seen.has(uid)) continue;
      if (uid) seen.add(uid);
      const append = ({
        date,
        start,
        end,
        timing,
      }: Pick<Item, "date" | "start" | "end" | "timing">) => {
        const identity = key(calendarId, event.id, date, timing);
        incoming.set(identity, {
          id: previous.get(identity)?.id ?? crypto.randomUUID(),
          title: title(event),
          date,
          start,
          end,
          ...(timing && { timing }),
          kind: "event",
          category: "Google Calendar",
          google: { source: "import", calendarId, eventId: event.id },
        });
        if (incoming.size > 2500)
          throw new RangeError(
            "Too many events for one refresh. Select fewer calendars.",
          );
      };
      if (start.instant && end.instant) {
        const zone =
          event.start?.timeZone && validZone(event.start.timeZone)
            ? event.start.timeZone
            : DEFAULT_TIME_ZONE;
        const endZone =
          event.end?.timeZone && validZone(event.end.timeZone)
            ? event.end.timeZone
            : zone;
        const first = Date.parse(start.instant),
          last = Date.parse(end.instant);
        if (first >= last)
          throw new RangeError("Google returned an invalid event duration.");
        if (end.today < range.first || start.today >= range.until) continue;
        // Keep a single source identity for a normal timed event even if a
        // change in the viewing zone moves it across a date boundary.
        if (schedule) {
          const timing = {
            zone,
            instant: start.instant,
            endInstant: end.instant,
            ...(endZone !== zone && { endZone }),
          };
          if (last - first <= 86400000) {
            append({ ...localSpanAt(timing), timing });
            continue;
          }
          // A busy day can last 25 hours. Split long events on UTC date
          // boundaries so every stored piece is at most 24 hours, even
          // across DST or travel. Keep both original IANA zones.
          let cursor = Math.max(
            first,
            Date.parse(
              toInstant(range.first, 0, zoneOn(schedule, range.first, 0)),
            ),
          );
          const stop = Math.min(
            last,
            Date.parse(
              toInstant(range.until, 0, zoneOn(schedule, range.until, 0)),
            ),
          );
          while (cursor < stop) {
            const next = Math.min(
              stop,
              (Math.floor(cursor / 86400000) + 1) * 86400000,
            );
            const part = {
              ...timing,
              instant: new Date(cursor).toISOString(),
              endInstant: new Date(next).toISOString(),
            };
            append({ ...localSpanAt(part), timing: part });
            cursor = next;
          }
          continue;
        }
      }
      // All-day dates have no instant. Legacy imports use daily segments.
      let date = start.today < range.first ? range.first : start.today;
      for (; date < range.until && date <= end.today; date = addDays(date, 1)) {
        const from = date === start.today ? start.now : 0;
        const to = date === end.today ? end.now : 1440;
        if (from >= to) continue;
        if (!start.instant || !end.instant) {
          append({ date, start: from, end: to });
          continue;
        }
        const zone = zoneOn(schedule, date, from);
        const instant =
          date === start.today ? start.instant : toInstant(date, from, zone);
        const endInstant =
          date === end.today ? end.instant : toInstant(date, to, zone);
        append({
          date,
          start: from,
          end: to,
          timing: { zone, instant, endInstant },
        });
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
      before.end !== item.end ||
      before.timing?.instant !== item.timing?.instant ||
      before.timing?.endInstant !== item.timing?.endInstant
    )
      changed.push(item);
  }
  const removed = old.filter(
    (i) =>
      !incoming.has(
        key(i.google!.calendarId, i.google!.eventId, i.date, i.timing),
      ),
  );
  return {
    added: added.map((i) => projectItem(i, schedule)),
    changed: changed.map((i) => projectItem(i, schedule)),
    removed: removed.map((i) => projectItem(i, schedule)),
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
  schedule?: Schedule,
): Block | null {
  if (!item || item.kind === "routine" || imported(item) || item.start === null)
    return null;
  const until = effectiveEnd(item, items);
  // Google requires an end even for a point in time. Only the Google copy
  // gets a one-minute interval. It never reserves time in either calendar.
  if (until === null && (!openAsFree || item.start >= 1440)) return null;
  const end = until ?? item.start + 1;
  if (end <= item.start) return null;
  const data: Block = {
    title: item.title,
    date: item.date,
    start: item.start,
    end,
  };
  if (until === null) data.freeMarker = true;
  // Keep the original instant for anchored events even when the grid is
  // showing a different zone, or a flight changes zones in midair.
  if (item.timing || schedule) {
    const zone = zoneOn(schedule, item.date, item.start);
    data.timing = item.timing ? { ...item.timing } : { zone };
    if (!data.timing.endInstant && data.timing.instant && until === null)
      data.timing.endInstant = new Date(
        Date.parse(data.timing.instant) + 60000,
      ).toISOString();
    if (!data.timing.endInstant) {
      const endZone = zoneOn(
        schedule,
        addDays(item.date, Math.floor(end / 1440)),
        end % 1440,
      );
      if (endZone !== data.timing.zone) data.timing.endZone = endZone;
    }
  }
  return data;
}

export function remoteBlock(
  event: GoogleEvent,
  schedule?: Schedule,
  keepInstants = !!schedule,
): Block | null {
  const start = point(event.start, schedule),
    end = point(event.end, schedule);
  const marker =
    event.transparency === "transparent" &&
    event.extendedProperties?.private?.deskBlock === event.id;
  if (
    !start ||
    !end ||
    !start.instant ||
    !end.instant ||
    ignored(marker ? { ...event, transparency: "opaque" } : event)
  )
    return null;
  const elapsed = (Date.parse(end.instant) - Date.parse(start.instant)) / 60000;
  if (elapsed <= 0 || (marker && elapsed !== 1)) return null;
  let until =
    (Date.parse(end.today) - Date.parse(start.today)) / 60000 + end.now;
  // A repeated clock hour or a westbound flight may end earlier on the grid.
  if (until <= start.now) until = start.now + elapsed;
  if (until >= start.now + 1440 && (!keepInstants || elapsed > 1440))
    return null;
  const data: Block = {
    title: title(event),
    date: start.today,
    start: start.now,
    end: until,
  };
  if (marker) data.freeMarker = true;
  if (keepInstants)
    data.timing = {
      zone: zoneAt(schedule, new Date(start.instant)),
      instant: start.instant,
      endInstant: end.instant,
    };
  return data;
}

export function calendarPayload(data: Block) {
  const t = data.timing;
  const zone = t?.zone ?? DEFAULT_TIME_ZONE;
  const endZone = t?.endZone ?? zone;
  const start = t?.instant ?? instantAt(data.date, data.start, zone);
  const end = t?.endInstant ?? instantAt(data.date, data.end, endZone);
  if (Date.parse(end) <= Date.parse(start))
    throw new RangeError(
      "Choose an end time after the start in the selected zones.",
    );
  return {
    summary: data.title,
    start: { dateTime: start, timeZone: zone },
    end: { dateTime: end, timeZone: endZone },
    transparency: data.freeMarker ? "transparent" : "opaque",
  };
}

export function sameBlock(a: Block | null, b: Block | null) {
  if (!a || !b || a.title !== b.title || a.freeMarker !== b.freeMarker)
    return false;
  if (!a.timing && !b.timing)
    return a.start === b.start && a.end === b.end && a.date === b.date;
  try {
    const left = calendarPayload(a),
      right = calendarPayload(b);
    return (
      Date.parse(left.start.dateTime) === Date.parse(right.start.dateTime) &&
      Date.parse(left.end.dateTime) === Date.parse(right.end.dateTime)
    );
  } catch {
    // A conflicting or ambiguous local time must remain reviewable.
    return false;
  }
}

// A new location affects future floating plans. Keep past bookings in the
// last zone confirmed with Google, including old links saved in Toronto.
export function linkSchedule(
  schedule: Schedule | undefined,
  item: Item | undefined,
  link: Link | undefined,
  today?: string,
) {
  return schedule &&
    today &&
    item &&
    !item.timing &&
    item.date < today &&
    link?.base.date === item.date
    ? defaultSchedule(link.base.timing?.zone)
    : schedule;
}

export function compareLink(
  link: Link,
  items: Item[],
  events: GoogleEvent[],
  openAsFree = false,
  schedule?: Schedule,
  today?: string,
) {
  const item = items.find((i) => i.id === link.itemId);
  const location = linkSchedule(schedule, item, link, today);
  const found = events.find((e) => e.id === link.eventId);
  const event = found?.status === "cancelled" ? undefined : found;
  const desk = block(item, items, openAsFree, location),
    google = event
      ? remoteBlock(
          event,
          location,
          !!(schedule || desk?.timing || link.base.timing),
        )
      : null;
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
      delete result.originalTime;
      result.title = apply.title;
      if (item.timing && apply.timing?.instant) {
        const timing = {
          ...item.timing,
          instant: apply.timing.instant,
          endInstant: apply.freeMarker ? undefined : apply.timing.endInstant,
        };
        Object.assign(result, localSpanAt(timing), { timing });
      } else {
        result.date = apply.date;
        result.start = apply.start;
        result.end = apply.freeMarker ? null : apply.end;
      }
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
