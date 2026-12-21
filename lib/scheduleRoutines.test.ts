import assert from "node:assert/strict";
import test from "node:test";
import {
  boundariesFor,
  routineTimes,
  sleepMinutes,
  withRoutines,
} from "./boundaries.ts";
import {
  nestedGroups,
  occurrences,
  summarize,
  type Routine,
  type RoutineData,
} from "./flexible.ts";
import { capacity, dayItems } from "./planner.ts";
import { itemsOn } from "./recurrence.ts";
import { prepareRoutine } from "./routineChanges.ts";
import { planRoutines } from "./routinePlan.ts";
import { anchorItem, type Schedule } from "./schedule.ts";

const monday = "2027-01-11";
const tuesday = "2027-01-12";
const clock = { today: monday, now: 0 };
const schedule: Schedule = {
  mode: "manual",
  zone: "America/Los_Angeles",
  travel: [],
  vacations: [],
  profiles: [
    {
      id: "sf",
      name: "San Francisco",
      start: monday,
      nightOnly: true,
      wake: 300,
      morningMinutes: 60,
      wind: 1320,
      bed: 1380,
      weekdays: [{ days: [5, 6], wake: 420, morningMinutes: 90 }],
    },
  ],
};
const empty: RoutineData = { schedule, boundaries: [], items: [], series: [] };

test("a profile starting at night changes the evening first and restores the right morning on each day", () => {
  const old = withRoutines([], monday, []);
  const refreshed = withRoutines(old, monday, [], schedule);
  const spans = (date: string) =>
    dayItems(refreshed, date).map((i) => [i.start, i.end]);
  assert.deepEqual(spans(monday), [
    [0, 420],
    [420, 480],
    [1320, 1380],
    [1380, 1440],
  ]);
  assert.deepEqual(spans(tuesday), [
    [0, 300],
    [300, 360],
    [1320, 1380],
    [1380, 1440],
  ]);
  assert.deepEqual(spans("2027-01-16")[1], [420, 510]);
  assert.equal(withRoutines(refreshed, tuesday, [], schedule), refreshed);
  assert.equal(
    capacity(itemsOn(empty, tuesday), tuesday, clock).gaps[0].start,
    360,
  );
  const recurring = {
    date: "2027-01-05",
    weekdays: [1],
    wake: 390,
    wind: 1290,
    bed: 1350,
  };
  assert.equal(routineTimes([recurring], "2027-01-05", schedule).wake, 390);
  assert.equal(routineTimes([recurring], tuesday, schedule).wake, 300);
  const exception = { date: tuesday, wake: 345, wind: 1305, bed: 1365 };
  const rows = boundariesFor([exception, recurring], tuesday, schedule);
  assert.deepEqual(
    rows.map((i) => [i.start, i.end]),
    [
      [0, 345],
      [345, 405],
      [1305, 1365],
      [1365, 1440],
    ],
  );
});

test("a linked sleep duration uses the local DST rules", () => {
  const spring = "2027-03-13";
  const linked = [{ date: spring, bed: 1500, wind: 1440, sleep: 420 }];
  const hawaii = { ...schedule, zone: "Pacific/Honolulu" };
  assert.equal(sleepMinutes(spring, 1500, 480, hawaii), 420);
  assert.equal(sleepMinutes(spring, 1500, 480, schedule), 360);
  assert.equal(routineTimes(linked, "2027-03-14", hawaii).wake, 480);
  assert.equal(routineTimes(linked, "2027-03-14", schedule).wake, 540);
});

test("nested wind-down shares one protected hour under the profile while tracking both sessions", () => {
  const data = prepareRoutine(
    empty,
    { action: "windDownPair", date: monday },
    clock,
    "pair",
  ).data;
  const [group] = nestedGroups(data, monday, clock);
  assert.deepEqual(
    group.children.map((c) => [c.start, c.end]),
    [
      [1320, 1350],
      [1350, 1380],
    ],
  );
  const updated = prepareRoutine(
    data,
    { action: "complete", id: group.children[0].id },
    clock,
    "done",
  ).data;
  const rows = occurrences(updated, monday, monday, clock);
  assert.deepEqual(
    rows.map((o) => o.status),
    ["completed", "scheduled"],
  );
  assert.deepEqual(
    capacity(itemsOn(updated, monday, clock), monday, clock),
    capacity(itemsOn(empty, monday, clock), monday, clock),
  );
  assert.equal(updated.items.length, 0);
});

const practice: Routine = {
  id: "practice",
  title: "Practice",
  since: monday,
  period: "daily",
  count: 1,
  minutes: 30,
  category: "Personal",
  priority: "normal",
  strategy: "front",
  carry: true,
};
const trip = {
  id: "trip",
  destination: "Hawaii",
  zone: "Pacific/Honolulu",
  start: tuesday,
  end: "2027-01-14",
  paused: [practice.id],
};
const away: RoutineData = {
  ...empty,
  routines: [practice],
  schedule: { ...schedule, vacations: [trip] },
};

test("manual and automatic routine placement use the same projected meeting and morning", () => {
  const meeting = anchorItem({
    id: "meeting",
    title: "Breakfast call",
    category: "Work",
    kind: "event",
    date: tuesday,
    start: 540,
    end: 600,
    timing: { zone: "America/Toronto" },
  });
  const data = {
    ...empty,
    items: [meeting],
    routines: [{ ...practice, since: tuesday, time: 360 }],
  };
  const slot = planRoutines(data, tuesday, clock).moves.find(
    (m) => m.date === tuesday,
  )!;
  assert.ok(slot.start >= 420);
  assert.throws(
    () =>
      prepareRoutine(
        data,
        { action: "move", id: slot.id, date: tuesday, start: 360, end: 390 },
        clock,
        "move",
      ),
    /occupied/,
  );
  assert.equal(data.items[0].start, 540);
});

test("paused daily sessions create no catch-up or reservations, and resume on the next day", () => {
  const after = { today: "2027-01-15", now: 0 };
  const rows = occurrences(away, trip.start, after.today, after);
  assert.deepEqual(
    rows.map((o) => o.first),
    [after.today],
  );
  assert.equal(summarize(rows).missed, 0);
  assert.deepEqual(
    capacity(itemsOn(away, tuesday, clock), tuesday, clock),
    capacity(itemsOn(empty, tuesday, clock), tuesday, clock),
  );
  const changed = prepareRoutine(
    away,
    {
      action: "edit",
      routineId: practice.id,
      routine: { ...practice, minutes: 45 },
    },
    clock,
    "updated",
  ).data;
  assert.deepEqual(
    occurrences(changed, trip.start, after.today, after).map(
      (o) => o.routine.minutes,
    ),
    [45],
  );
});

test("a partial week preserves explicit bookings and the original identities without moving sessions onto vacation", () => {
  const data: RoutineData = {
    ...away,
    routines: [{ ...practice, period: "weekly", count: 5, spacing: 1 }],
    items: [
      {
        id: "booked",
        kind: "task",
        routineKey: "practice:" + monday + ":1",
        title: "Already booked",
        category: "Personal",
        date: tuesday,
        start: 600,
        end: 630,
      },
    ],
  };
  const rows = occurrences(data, monday, monday, clock);
  assert.deepEqual(
    rows.map((o) => o.id.at(-1)),
    ["0", "1", "4"],
  );
  const result = planRoutines(data, monday, clock, { rebalance: true });
  assert.equal(result.moves.length, 2);
  assert.ok(
    result.moves.every(
      (move) =>
        (move.date < trip.start || move.date > trip.end) &&
        move.id !== rows[1].id,
    ),
  );
});
