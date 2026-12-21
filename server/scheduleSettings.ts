import { z } from "zod";
import type { ChangePreview, ChangeSnapshot } from "../lib/changeTypes.ts";
import { validDesk } from "../lib/deskFormat.ts";
import type { RoutineData } from "../lib/flexible.ts";
import {
  hhmm,
  isPlannerDate,
  plannerContext,
  plannerId,
} from "../lib/plannerRead.ts";
import {
  defaultSchedule,
  profileFor,
  reviseSchedule,
  validSchedule,
  validZone,
  vacationOn,
  zoneOn,
  type Profile,
  type Schedule,
} from "../lib/schedule.ts";
import type { Stored } from "./storage.ts";

export const timeZone = z
  .string()
  .max(100)
  .refine(validZone, "Use an IANA time zone.");
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isPlannerDate);
const id = z.string().regex(/^[a-zA-Z0-9_-]{22}$/);
const activityId = z.union([id, z.literal("workouts")]);
const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((s) => !/\p{Cc}/u.test(s));
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const endTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/);
const days = z
  .array(z.int().min(0).max(6))
  .min(1)
  .max(7)
  .describe("Monday = 0.");
const hours = {
  wake: time,
  morningMinutes: z.int().min(0).max(720),
  wind: endTime.describe("Wind-down start, HH:mm."),
  bed: endTime.describe(
    "Bedtime. 24:00 means midnight. Times before noon belong to the following morning.",
  ),
};
const profile = z.strictObject({
  name,
  start: date,
  end: date.optional(),
  nightOnly: z
    .boolean()
    .describe("On the first day, change the evening only.")
    .optional(),
  ...hours,
  activities: z
    .array(
      z.strictObject({
        seriesId: activityId.describe(
          "A series ID from get_schedule_settings or workouts.",
        ),
        start: time,
        end: endTime,
        days: days.optional(),
      }),
    )
    .max(100)
    .optional(),
  weekdays: z
    .array(
      z
        .strictObject({ ...hours })
        .partial()
        .extend({ days }),
    )
    .max(7)
    .optional(),
});
const vacation = z.strictObject({
  destination: name,
  start: date,
  end: date.describe("Inclusive."),
  timeZone,
  paused: z
    .array(activityId)
    .max(100)
    .describe(
      "Activity IDs from get_schedule_settings or workouts. Use [] to keep all active.",
    ),
});
const travel = z.strictObject({
  start: date,
  end: date.optional(),
  timeZone,
  time: time
    .describe(
      "Local time of the change on the first day. Omit for the whole day.",
    )
    .optional(),
});
export const scheduleCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("set_timezone"),
    mode: z.enum(["auto", "manual"]),
    timeZone: timeZone.optional(),
  }),
  z.strictObject({ action: z.literal("create_travel"), travel }),
  z.strictObject({ action: z.literal("edit_travel"), id, travel }),
  z.strictObject({ action: z.literal("create_profile"), profile }),
  z.strictObject({ action: z.literal("edit_profile"), id, profile }),
  z.strictObject({ action: z.literal("create_vacation"), vacation }),
  z.strictObject({ action: z.literal("edit_vacation"), id, vacation }),
  z.strictObject({
    action: z.enum(["delete_profile", "delete_vacation", "delete_travel"]),
    id,
  }),
]);
export type ScheduleCommand = z.infer<typeof scheduleCommand>;

const asMinutes = (value: string) =>
  Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
const night = (value: string) => {
  const minute = asMinutes(value);
  return minute < 720 ? minute + 1440 : minute;
};
const wall = (minute: number) => hhmm(minute > 1440 ? minute - 1440 : minute);
const publicId = (key: string) =>
  key === "workouts" ? key : plannerId({ id: key });

function activities(data: RoutineData) {
  return [
    { id: "workouts", title: "Workouts", kind: "group" },
    ...data.series
      .filter(
        (s) =>
          !s.before &&
          !s.template.timing &&
          s.template.google?.source !== "import",
      )
      .map((s) => ({
        id: s.id,
        title: s.template.title,
        kind: "series",
      })),
    ...(data.routines ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      kind: "routine",
    })),
  ];
}

// Rebuild the projection field by field. Private notes and internal source
// identifiers are excluded from reads, change receipts and review history.
function publicProfile(p: Profile) {
  return {
    id: plannerId(p),
    name: p.name,
    start: p.start,
    end: p.end,
    nightOnly: p.nightOnly,
    wake: wall(p.wake),
    morningMinutes: p.morningMinutes,
    wind: wall(p.wind),
    bed: wall(p.bed),
    activities: p.activities?.map((a) => ({
      seriesId: publicId(a.seriesId),
      start: wall(a.start),
      end: wall(a.end),
      days: a.days,
    })),
    weekdays: p.weekdays?.map((w) => ({
      days: w.days,
      wake: w.wake === undefined ? undefined : wall(w.wake),
      morningMinutes: w.morningMinutes,
      wind: w.wind === undefined ? undefined : wall(w.wind),
      bed: w.bed === undefined ? undefined : wall(w.bed),
    })),
  };
}
function project(schedule: Schedule) {
  return {
    preferences: { mode: schedule.mode, timeZone: schedule.zone },
    profiles: schedule.profiles.map(publicProfile),
    vacations: schedule.vacations.map((v) => ({
      id: plannerId(v),
      destination: v.destination,
      start: v.start,
      end: v.end,
      timeZone: v.zone,
      paused: v.paused.map(publicId),
    })),
    travel: schedule.travel.map((t) => ({
      id: plannerId(t),
      start: t.start,
      end: t.end,
      timeZone: t.zone,
      time: t.minute === undefined ? undefined : wall(t.minute),
    })),
  };
}

export function readScheduleSettings(
  { document, version }: Stored,
  requested?: string,
  instant = new Date(),
  time?: string,
) {
  const { date, currentTimeZone, timeZone } = plannerContext(
    document,
    requested,
    instant,
  );
  const { data } = document as { data: RoutineData };
  const schedule = data.schedule ?? defaultSchedule();
  const day = profileFor(schedule, date);
  const evening = profileFor(schedule, date, true);
  const vacation = vacationOn(schedule, date);
  return {
    date,
    version,
    currentTimeZone,
    timeZone: time ? zoneOn(schedule, date, asMinutes(time)) : timeZone,
    profileId: day ? plannerId(day) : null,
    nightProfileId: evening ? plannerId(evening) : null,
    vacationId: vacation ? plannerId(vacation) : null,
    ...project(schedule),
    activities: activities(data).map((a) => ({ ...a, id: publicId(a.id) })),
  };
}

function snapshots(
  schedule: Schedule,
  today: string,
  titles: Map<string, string>,
) {
  const view = project(schedule);
  const result = new Map<string, ChangeSnapshot>();
  const add = (
    id: string,
    kind: string,
    title: string,
    date: string,
    details: string[],
  ) => {
    result.set(kind + "/" + id, {
      id,
      kind,
      title,
      date,
      details,
      category: "Schedule",
      start: null,
      end: null,
      completed: false,
      automaticEnd: false,
    });
  };
  const through = (end?: string) => (end ? "Through " + end : "Ongoing");
  const weekdays = (days: number[]) =>
    days
      .map((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d])
      .join(", ");
  const rules = (row: Partial<ReturnType<typeof publicProfile>>) =>
    [
      row.wake && "Wake " + row.wake,
      row.morningMinutes !== undefined &&
        "Morning " + row.morningMinutes + " min",
      row.wind && "Wind-down " + row.wind,
      row.bed && "Bed " + row.bed,
    ]
      .filter(Boolean)
      .join(" · ");
  const title = (id: string) => titles.get(id) ?? "Unavailable activity";
  add(
    plannerId({ id: "schedule-time-zone" }),
    "time zone",
    "Time zone",
    today,
    [
      (schedule.mode === "auto" ? "Automatic" : "Manual") +
        " · " +
        schedule.zone,
    ],
  );
  for (const t of view.travel)
    add(t.id, "time zone", t.timeZone, t.start, [
      t.time ? "From " + t.time : "All day",
      through(t.end),
    ]);
  for (const p of view.profiles)
    add(p.id, "schedule profile", p.name, p.start, [
      through(p.end) + (p.nightOnly ? " · Starts in the evening" : ""),
      rules(p),
      ...(p.weekdays ?? []).map((w) => weekdays(w.days) + " · " + rules(w)),
      ...(p.activities ?? []).map(
        (a) =>
          title(a.seriesId) +
          " · " +
          a.start +
          " – " +
          a.end +
          (a.days ? " · " + weekdays(a.days) : ""),
      ),
    ]);
  for (const v of view.vacations)
    add(v.id, "vacation", v.destination, v.start, [
      through(v.end) + " · " + v.timeZone,
      v.paused.length
        ? "Pause " + v.paused.map(title).join(", ")
        : "Keep all activities active",
    ]);
  return result;
}

export function prepareScheduleSettings(
  document: unknown,
  command: ScheduleCommand,
  now: Date,
  seed: string,
) {
  const { clock } = plannerContext(document, undefined, now);
  const desk = document as { data: RoutineData };
  const previous = desk.data.schedule ?? defaultSchedule();
  const next = { ...previous };
  const options = activities(desk.data);
  const byId = new Map(options.map((a) => [publicId(a.id), a]));
  const activity = (id: string, seriesOnly = false) => {
    const row = byId.get(id);
    if (!row || (seriesOnly && row.kind === "routine"))
      throw new RangeError("Choose an activity from get_schedule_settings.");
    return row.id;
  };
  const replace = <T extends { id: string }>(
    rows: T[],
    value?: Omit<T, "id">,
  ) => {
    if (!("id" in command))
      return [...rows, { ...value, id: "schedule-" + seed } as T];
    const original = rows.find((r) => plannerId(r) === command.id);
    if (!original)
      throw new RangeError("Use a current ID from get_schedule_settings.");
    return value
      ? rows.map((r) => (r === original ? { ...r, ...value } : r))
      : rows.filter((r) => r !== original);
  };
  if (command.action === "set_timezone") {
    if (command.mode === "manual" && !command.timeZone)
      throw new RangeError("Choose an IANA time zone for manual mode.");
    if (command.mode === "auto" && command.timeZone)
      throw new RangeError(
        "Automatic mode uses the last detected device time zone.",
      );
    next.mode = command.mode;
    next.zone = command.timeZone ?? previous.zone;
  } else if ("travel" in command) {
    const { start, end, timeZone, time } = command.travel;
    next.travel = replace(previous.travel, {
      start,
      end,
      zone: timeZone,
      minute: time === undefined ? undefined : asMinutes(time),
    });
  } else if ("vacation" in command) {
    const { destination, start, end, timeZone, paused } = command.vacation;
    next.vacations = replace(previous.vacations, {
      destination,
      start,
      end,
      zone: timeZone,
      paused: paused.map((id) => activity(id)),
    });
  } else if ("profile" in command) {
    const p = command.profile;
    next.profiles = replace(previous.profiles, {
      ...p,
      end: p.end,
      nightOnly: p.nightOnly,
      wake: asMinutes(p.wake),
      wind: night(p.wind),
      bed: night(p.bed),
      activities: p.activities?.map((a) => ({
        ...a,
        seriesId: activity(a.seriesId, true),
        start: asMinutes(a.start),
        end: asMinutes(a.end),
      })),
      weekdays: p.weekdays?.map((w) => ({
        days: w.days,
        ...(w.morningMinutes !== undefined && {
          morningMinutes: w.morningMinutes,
        }),
        ...(w.wake !== undefined && { wake: asMinutes(w.wake) }),
        ...(w.wind !== undefined && { wind: night(w.wind) }),
        ...(w.bed !== undefined && { bed: night(w.bed) }),
      })),
    });
  } else if (command.action === "delete_travel")
    next.travel = replace(previous.travel);
  else if (command.action === "delete_profile")
    next.profiles = replace(previous.profiles);
  else next.vacations = replace(previous.vacations);
  if (!validSchedule(next))
    throw new RangeError(
      "Check the dates, time zones, time ranges and weekday rules.",
    );
  const schedule = reviseSchedule(previous, next, clock.today);
  const updated = { ...desk, data: { ...desk.data, schedule } };
  if (!validDesk(updated))
    throw new RangeError("This would leave an invalid schedule.");
  const titles = new Map(options.map((a) => [publicId(a.id), a.title]));
  const before = snapshots(previous, clock.today, titles);
  const after = snapshots(schedule, clock.today, titles);
  const preview: ChangePreview[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(key) ?? null,
      b = after.get(key) ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b))
      preview.push({ before: a, after: b });
  }
  if (!preview.length)
    throw new RangeError("No schedule settings would change.");
  return {
    document: updated,
    preview,
    reasons: [
      "Schedule settings can affect multiple dates and require approval.",
    ],
  };
}
