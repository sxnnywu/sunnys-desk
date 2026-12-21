import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import { clockAt, DEFAULT_TIME_ZONE } from "./clock.ts";
import { addDays, type Item } from "./planner.ts";

const zones = new Map<string, boolean>();
export function validZone(zone: string) {
  if (
    typeof zone !== "string" ||
    !/^[a-zA-Z][a-zA-Z0-9_+/.-]{0,79}$/.test(zone)
  )
    return false;
  if (!zones.has(zone)) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: zone });
      zones.set(zone, true);
    } catch {
      return false;
    }
  }
  return true;
}

const name = z.string().trim().min(1).max(180);
const date = z.iso.date();
const zone = z.string().refine(validZone);
const period = { id: name, start: date, end: date.optional() };
const ordered = (p: { start: string; end?: string }) =>
  !p.end || p.end >= p.start;
const minute = z.int().min(0).max(1439);
const days = z.array(z.int().min(0).max(6)).min(1).max(7);
const hours = z.object({
  wake: minute.min(1),
  morningMinutes: z.int().min(1).max(1439),
  wind: z.int().min(0).max(2879),
  bed: z.int().min(1).max(2880),
});
const validHours = (h: z.infer<typeof hours>) =>
  h.wake + h.morningMinutes <= Math.min(h.wind, 1440) &&
  h.wind < h.bed &&
  h.bed < 1440 + h.wake;
const profile = z
  .object({
    ...period,
    ...hours.shape,
    name,
    nightOnly: z.boolean().optional(),
    activities: z
      .array(
        z
          .object({
            seriesId: name,
            start: minute,
            end: z.int().min(1).max(1440),
            days: days.optional(),
          })
          .refine((a) => a.start < a.end),
      )
      .max(500)
      .optional(),
    weekdays: z.array(hours.partial().extend({ days })).max(7).optional(),
  })
  .refine(ordered)
  .refine(
    (p) =>
      validHours(p) &&
      (!p.weekdays || p.weekdays.every((r) => validHours({ ...p, ...r }))),
  );
const travel = z
  .object({ ...period, zone, minute: minute.optional() })
  .refine(ordered);
const vacation = z
  .object({
    ...period,
    end: date,
    destination: name,
    zone,
    paused: z.array(name).max(500),
    notes: z.string().max(4000).optional(),
  })
  .refine(ordered);
const unique = (rows: { id: string }[]) =>
  new Set(rows.map((r) => r.id)).size === rows.length;
const schema = z.object({
  mode: z.enum(["auto", "manual"]),
  zone,
  travel: z.array(travel).max(500).refine(unique),
  vacations: z.array(vacation).max(500).refine(unique),
  profiles: z.array(profile).max(500).refine(unique),
});
export type Profile = z.infer<typeof profile>;
export type Travel = z.infer<typeof travel>;
export type Vacation = z.infer<typeof vacation>;
export type Schedule = z.infer<typeof schema>;
export function validSchedule(s: unknown): s is Schedule {
  return schema.safeParse(s).success;
}
export function defaultSchedule(zone = DEFAULT_TIME_ZONE): Schedule {
  return { mode: "auto", zone, travel: [], vacations: [], profiles: [] };
}
export function defaultProfile(start: string): Profile {
  return {
    id: "default",
    name: "Default",
    start,
    wake: 420,
    morningMinutes: 60,
    wind: 1380,
    bed: 1440,
  };
}

function inRange(row: { start: string; end?: string }, date: string) {
  return row.start <= date && (!row.end || date <= row.end);
}
export function vacationOn(schedule: Schedule | undefined, date: string) {
  return schedule?.vacations.findLast((v) => inRange(v, date));
}
export function isPausedOn(
  schedule: Schedule | undefined,
  date: string,
  id: string,
) {
  return !!schedule?.vacations.some(
    (v) => inRange(v, date) && v.paused.includes(id),
  );
}
export function profileFor(
  schedule: Schedule | undefined,
  date: string,
  night = false,
) {
  let best: Profile | undefined;
  for (const row of schedule?.profiles ?? []) {
    if (!inRange(row, date) || (!night && row.nightOnly && date === row.start))
      continue;
    if (!best || best.start <= row.start) best = row;
  }
  if (!best) return;
  const dow = (new Date(date).getUTCDay() + 6) % 7;
  const rule = best.weekdays?.findLast((w) => w.days.includes(dow));
  return rule ? { ...best, ...rule } : best;
}

// Split an active profile at the change date. Historical segments stay usable
// for past calendars and completed routine records, including after deletion.
export function reviseSchedule(
  previous: Schedule,
  next: Schedule,
  today: string,
): Schedule {
  const profiles = next.profiles.slice();
  for (const old of previous.profiles) {
    if (old.start >= today) continue;
    const index = profiles.findIndex((p) => p.id === old.id);
    const fresh = profiles[index];
    if (JSON.stringify(old) === JSON.stringify(fresh)) continue;
    if (old.end && old.end < today) {
      if (fresh) profiles[index] = old;
      else profiles.push(old);
      continue;
    }
    const cut = fresh && fresh.start > today ? fresh.start : today;
    const end = addDays(cut, -1);
    const id = fresh ? old.id + "~" + end : old.id;
    profiles.push({
      ...old,
      id,
      end: old.end && old.end < end ? old.end : end,
    });
    if (fresh)
      profiles[index] = {
        ...fresh,
        start: cut,
        nightOnly: fresh.start === cut && fresh.nightOnly,
      };
  }
  return { ...next, profiles };
}

// An explicit travel leg wins over the destination for the entire vacation.
// An arrival can take effect partway through a day in its own local time.
export function zoneOn(
  schedule: Schedule | undefined,
  date: string,
  minute = 720,
): string {
  if (!schedule) return DEFAULT_TIME_ZONE;
  let best: Travel | undefined;
  for (const t of schedule.travel) {
    if (!inRange(t, date) || (t.start === date && (t.minute ?? 0) > minute))
      continue;
    if (
      !best ||
      t.start > best.start ||
      (t.start === best.start && (t.minute ?? 0) >= (best.minute ?? 0))
    )
      best = t;
  }
  const vacation = vacationOn(schedule, date);
  return (
    (vacation && (!best || vacation.start > best.start)
      ? vacation.zone
      : best?.zone) ?? schedule.zone
  );
}
export function zoneAt(schedule: Schedule | undefined, instant: Date): string {
  if (!schedule) return DEFAULT_TIME_ZONE;
  // Compare absolute instants at flight arrivals, even when the departure
  // calendar has already rolled over to a different day.
  let best: Travel | undefined,
    latest = -Infinity;
  for (const t of schedule.travel) {
    const at = Date.parse(toInstant(t.start, t.minute ?? 0, t.zone));
    if (
      at > instant.getTime() ||
      at < latest ||
      (t.end && instant.getTime() >= Date.parse(toInstant(t.end, 1440, t.zone)))
    )
      continue;
    best = t;
    latest = at;
  }
  const vacation = schedule.vacations.findLast(
    (v) =>
      (!best || best.start < v.start) &&
      inRange(v, clockAt(instant, v.zone).today),
  );
  if (vacation) return vacation.zone;
  return best?.zone ?? schedule.zone;
}
export function scheduleClock(
  schedule: Schedule | undefined,
  instant = new Date(),
) {
  return clockAt(instant, zoneAt(schedule, instant));
}
const conversionCache = new Map<string, string>();
export function toInstant(
  date: string,
  minute: number,
  zone: string,
  strict = false,
) {
  const key = [date, minute, zone, strict].join("|");
  const cached = conversionCache.get(key);
  if (cached) return cached;
  const value = Temporal.PlainDate.from(date)
    .toPlainDateTime()
    .add({ minutes: minute })
    .toZonedDateTime(zone, { disambiguation: strict ? "reject" : "compatible" })
    .toInstant()
    .toString({ smallestUnit: "millisecond" });
  if (conversionCache.size > 4096) conversionCache.clear();
  conversionCache.set(key, value);
  return value;
}
export function localAt(iso: string, zone: string) {
  const { today: date, now: minute } = clockAt(new Date(iso), zone);
  return { date, minute };
}
export function sourceItem(item: Item): Item {
  if (!item.originalTime) return item;
  const { originalTime, ...rest } = item;
  return { ...rest, ...originalTime };
}
export function canonicalItems(items: Item[]) {
  return items.some((i) => i.originalTime) ? items.map(sourceItem) : items;
}
export function anchorItem(item: Item): Item {
  const { timing: t, start, end, date } = item;
  if (!t || start === null) return item;
  return {
    ...item,
    timing: {
      ...t,
      instant: toInstant(date, start, t.zone),
      endInstant:
        end === null ? undefined : toInstant(date, end, t.endZone ?? t.zone),
    },
  };
}
const relative = (date: string, point: { date: string; minute: number }) =>
  (Date.parse(point.date) - Date.parse(date)) / 60000 + point.minute;

export function projectItem(item: Item, schedule?: Schedule): Item {
  const t = item.timing;
  if (!t || item.start === null) return item;
  const raw = sourceItem(item);
  const anchored = t.instant ? raw : anchorItem(raw);
  const { instant, endInstant } = anchored.timing!;
  const display = (iso: string) =>
    localAt(iso, zoneAt(schedule, new Date(iso)));
  const start = display(instant!);
  let end = endInstant ? relative(start.date, display(endInstant)) : null;
  // Westward flights or a repeated DST hour can run backwards on the grid.
  if (end !== null && end <= start.minute)
    end =
      start.minute +
      Math.round((Date.parse(endInstant!) - Date.parse(instant!)) / 60000);
  if (
    raw.date === start.date &&
    raw.start === start.minute &&
    raw.end === end &&
    !item.originalTime
  )
    return anchored;
  return {
    ...anchored,
    date: start.date,
    start: start.minute,
    end,
    originalTime: item.originalTime ?? {
      date: raw.date,
      start: raw.start,
      end: raw.end,
    },
  };
}

// Convert a deliberate calendar gesture back to the original source clocks.
// A move keeps elapsed duration across transitions. A resize keeps departure.
export function moveItem(
  origin: Item,
  target: Item,
  schedule?: Schedule,
): Item {
  const t = origin.timing;
  if (!t || target.start === null)
    return { ...target, originalTime: undefined };
  const moved = target.date !== origin.date || target.start !== origin.start;
  const convert = (minute: number) =>
    toInstant(
      target.date,
      minute,
      zoneOn(
        schedule,
        addDays(target.date, Math.floor(minute / 1440)),
        minute % 1440,
      ),
    );
  const instant = moved ? convert(target.start) : t.instant!;
  const endInstant =
    target.end === null
      ? undefined
      : moved && t.endInstant && t.instant
        ? new Date(
            Date.parse(instant) +
              Date.parse(t.endInstant) -
              Date.parse(t.instant),
          ).toISOString()
        : convert(target.end);
  const timing = { ...t, instant, endInstant };
  return { ...sourceItem(target), ...localSpanAt(timing), timing };
}

export function localSpanAt(t: {
  zone: string;
  endZone?: string;
  instant: string;
  endInstant?: string;
}) {
  const start = localAt(t.instant, t.zone);
  const end = t.endInstant
    ? relative(start.date, localAt(t.endInstant, t.endZone ?? t.zone))
    : null;
  return { date: start.date, start: start.minute, end };
}
