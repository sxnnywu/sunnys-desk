import assert from "node:assert/strict";
import test from "node:test";
import {
  anchorItem,
  canonicalItems,
  defaultProfile,
  defaultSchedule,
  localSpanAt,
  moveItem,
  profileFor,
  projectItem,
  reviseSchedule,
  scheduleClock,
  toInstant,
  validSchedule,
  zoneAt,
  zoneOn,
} from "./schedule.ts";
import { dayItems, canMove, type Item } from "./planner.ts";
import {
  fillCatchUp,
  itemsOn,
  saveRepeat,
  type RepeatRule,
} from "./recurrence.ts";
import { validDesk } from "./deskFormat.ts";
import { getDay, findOpenWindows } from "./plannerRead.ts";

const pacific = "America/Los_Angeles",
  east = "America/Toronto",
  island = "Pacific/Honolulu";
const date = "2027-03-01";
const item: Item = {
  id: "c",
  date,
  title: "Call",
  category: "Work",
  kind: "event",
  start: 600,
  end: 630,
};
const daily: RepeatRule = { frequency: "daily", interval: 1, missed: "expire" };
const anchored = anchorItem({ ...item, timing: { zone: pacific } });
const eastCoast = defaultSchedule(east);
const westCoast = defaultSchedule(pacific);

test("projection is reversible, leaves floating clocks alone and manual edits retime only their source", () => {
  const workout = { ...item, title: "Workout", id: "w", start: 480, end: 600 };
  const raw = JSON.stringify(anchored);
  for (const zone of [east, pacific, island])
    assert.equal(projectItem(workout, defaultSchedule(zone)), workout);
  const projected = projectItem(anchored, eastCoast);
  assert.equal(projected.start, 780);
  assert.equal(projectItem(projected, westCoast).start, 600);
  assert.deepEqual(canonicalItems([projected]), [anchored]);
  assert.equal(raw, JSON.stringify(anchored));
  assert.ok(canMove(projected));
  assert.ok(
    !canMove({
      ...projected,
      google: { source: "import", calendarId: "test", eventId: "i" },
    }),
  );
  const moved = moveItem(
    projected,
    { ...projected, start: 840, end: 870 },
    eastCoast,
  );
  assert.equal(moved.start, 660);
  assert.equal(projectItem(moved, eastCoast).start, 840);
  const resized = moveItem(projected, { ...projected, end: 840 }, eastCoast);
  assert.equal(resized.end, 660);
  assert.equal(resized.timing?.instant, anchored.timing?.instant);
});

test("repeats anchor in the original IANA zone on each side of DST, including a cross-week date shift", () => {
  const recurring = saveRepeat([], [], anchored, daily);
  assert.equal(recurring.series[0].template.timing?.instant, undefined);
  const data = {
    ...recurring,
    boundaries: [],
    schedule: defaultSchedule(island),
  };
  const lookup = (d: string) =>
    dayItems(itemsOn(data, d), d).find((i) => i.title === "Call")!;
  assert.equal(lookup("2027-03-13").start, 480);
  assert.equal(lookup("2027-03-14").start, 420);
  assert.equal(lookup("2027-03-15").start, 420);
  const late = saveRepeat(
    [],
    [],
    anchorItem({ ...anchored, start: 1350, end: 1410 }),
    daily,
  );
  const monday = "2027-03-22";
  const next = dayItems(
    itemsOn({ ...late, boundaries: [], schedule: eastCoast }, monday),
    monday,
  ).filter((i) => i.title === "Call");
  assert.equal(next.length, 1);
  assert.equal(next[0].occurrence, "2027-03-21");
  assert.equal(next[0].start, 90);
  assert.equal(toInstant("2027-03-14", 150, east), "2027-03-14T07:30:00.000Z");
  assert.throws(() => toInstant("2027-11-07", 90, east, true));
});

test("itinerary takes precedence over vacation through a midnight connection and arrival day", () => {
  const connection = "America/Vancouver";
  const schedule = {
    ...eastCoast,
    vacations: [
      {
        id: "trip",
        destination: "Islands",
        start: "2027-01-03",
        end: "2027-01-08",
        zone: island,
        paused: ["workouts"],
      },
    ],
    travel: [
      { id: "plane", start: "2027-01-07", minute: 1374, zone: connection },
      { id: "home", start: "2027-01-08", minute: 412, zone: east },
    ],
  };
  assert.ok(validSchedule(schedule));
  assert.ok(!validSchedule({ ...schedule, zone: "PST+23:00" }));
  assert.ok(
    !validSchedule({
      ...schedule,
      profiles: [{ ...defaultProfile(date), end: "2025-01-01" }],
    }),
  );
  assert.equal(zoneOn(schedule, "2027-01-07", 840), island);
  assert.equal(zoneOn(schedule, "2027-01-08", 15), connection);
  assert.equal(zoneOn(schedule, "2027-01-08", 413), east);
  const arrival = new Date(toInstant("2027-01-08", 412, east));
  assert.equal(zoneAt(schedule, new Date(arrival.getTime() - 1)), connection);
  assert.deepEqual(scheduleClock(schedule, arrival), {
    today: "2027-01-08",
    now: 412,
  });
  const flight = anchorItem({
    ...item,
    date: "2027-01-08",
    start: 25,
    end: 412,
    timing: { zone: connection, endZone: east },
  });
  assert.equal(projectItem(flight, schedule).start, 25);
  assert.equal(projectItem(flight, eastCoast).start, 145);
  assert.equal(projectItem(flight, schedule).end, 412);
  const timing = {
    zone: "Asia/Tokyo",
    endZone: island,
    instant: "2027-03-01T15:00:00Z",
    endInstant: "2027-03-01T22:00:00Z",
  };
  const dateline = { ...item, ...localSpanAt(timing), timing };
  assert.equal(dateline.end, -720);
  assert.equal(projectItem(dateline, eastCoast).end, 1020);
  assert.ok(
    validDesk({
      schema: 1,
      timeZone: east,
      prefs: { look: { theme: "timeline" }, favorites: [], categories: [] },
      data: { items: [dateline], logs: [], series: [], boundaries: [] },
    }),
  );
});

test("explicit, completed and moved occurrences outrank vacation and profiles without workout backlog", () => {
  const monday = "2027-01-11",
    tuesday = "2027-01-12";
  const schedule = {
    ...westCoast,
    profiles: [
      {
        ...defaultProfile(monday),
        nightOnly: true,
        wake: 300,
        wind: 1320,
        bed: 1380,
        activities: [{ seriesId: "workouts", start: 360, end: 480 }],
      },
    ],
    vacations: [
      {
        id: "v",
        start: "2027-01-03",
        end: "2027-01-08",
        destination: "Trip",
        zone: island,
        paused: ["workouts"],
      },
    ],
  };
  const base = {
    ...item,
    id: "workout",
    date: "2027-01-01",
    title: "Workout",
    start: 480,
    end: 600,
  };
  const r = saveRepeat([], [], base, { ...daily, frequency: "weekdays" });
  const one = saveRepeat(r.items, r.series, {
    ...r.items[0],
    id: "override",
    date: monday,
    occurrence: monday,
    start: 1230,
    end: 1350,
  });
  const completed = {
    ...r.items[0],
    id: "done",
    occurrence: "2027-01-05",
    date: "2027-01-05",
    completed: "2027-01-05T10:00",
  };
  const call = anchorItem({ ...anchored, date: "2027-01-06" });
  const data = {
    ...one,
    items: [...one.items, completed, call],
    schedule,
    boundaries: [],
    logs: [],
  };
  const original = JSON.stringify(data);
  const lookup = (day: string) =>
    dayItems(itemsOn(data, day), day).filter((i) => i.kind !== "routine");
  assert.deepEqual(lookup("2027-01-04"), []);
  assert.deepEqual(lookup(completed.date), [completed]);
  assert.equal(lookup(call.date)[0].id, call.id);
  assert.equal(lookup(monday)[0].start, 1230);
  assert.equal(lookup(tuesday)[0].start, 360);
  assert.equal(lookup("2027-05-05")[0].end, 480);
  const changed = moveItem(
    lookup(tuesday)[0],
    { ...lookup(tuesday)[0], start: 550, end: 670 },
    schedule,
  );
  assert.equal(changed.start, 550);
  const updated = saveRepeat(data.items, data.series, changed);
  assert.equal(
    itemsOn({ ...data, ...updated }, tuesday).find((i) => i.id === changed.id)
      ?.start,
    550,
  );
  const task = saveRepeat(
    [],
    [],
    { ...base, kind: "task" },
    { ...daily, missed: "catch-up" },
  );
  assert.ok(
    !fillCatchUp([], task.series, tuesday, schedule).some(
      (i) => i.date >= "2027-01-03" && i.date <= "2027-01-08",
    ),
  );
  assert.equal(JSON.stringify(data), original);
  const doc = {
    schema: 1,
    timeZone: east,
    prefs: { look: { theme: "timeline" }, favorites: [], categories: [] },
    data,
  };
  const instant = new Date("2026-12-15T12:00:00Z");
  assert.equal(
    getDay(doc, tuesday, instant).items.find((i) => i.title === "Workout")
      ?.start,
    "06:00",
  );
  assert.equal(
    findOpenWindows(doc, tuesday, 1, instant).windows[0].start,
    "08:00",
  );
});

test("edits to an active profile preserve the prior schedule without rewriting a historic week", () => {
  const old = { ...eastCoast, profiles: [defaultProfile("2027-02-01")] };
  const next = reviseSchedule(
    old,
    { ...old, profiles: [{ ...old.profiles[0], wake: 360 }] },
    date,
  );
  assert.ok(validSchedule(next));
  assert.equal(profileFor(next, "2027-02-28")?.wake, 420);
  assert.equal(profileFor(next, date)?.wake, 360);
  assert.deepEqual(reviseSchedule(next, next, date), next);
});

test("Vancouver arrivals and departures use the same post-2026 rules even on an older host", () => {
  const zone = "America/Vancouver";
  assert.equal(toInstant("2027-01-07", 1374, zone), "2027-01-08T05:54:00.000Z");
  assert.equal(toInstant("2027-01-08", 25, zone), "2027-01-08T07:25:00.000Z");
  assert.deepEqual(
    scheduleClock(defaultSchedule(zone), new Date("2027-01-08T07:25:00Z")),
    { today: "2027-01-08", now: 25 },
  );
});
