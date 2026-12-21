import test from "node:test";
import assert from "node:assert/strict";
import {
  occurrences,
  validRoutines,
  type Routine,
  type RoutineData,
} from "./flexible.ts";
import { addDays, conflicts, effectiveEnd, type Item } from "./planner.ts";
import { itemsOn } from "./recurrence.ts";
import { prepareRoutine } from "./routineChanges.ts";
import { planRoutines } from "./routinePlan.ts";

const today = "2027-03-01"; // Monday
const day = (n: number) => addDays(today, n);
const clock = { today, now: 460 };
const routine = (patch: Partial<Routine> = {}): Routine => ({
  id: "practice",
  title: "Practice",
  category: "Personal",
  since: today,
  period: "weekly",
  count: 1,
  minutes: 60,
  strategy: "front",
  priority: "normal",
  carry: false,
  ...patch,
});
const weekly = routine({
  count: 5,
  minutes: 120,
  time: 600,
  recovery: 2,
  subtypes: [
    { name: "A", count: 2 },
    { name: "B", count: 2 },
    { name: "C", count: 1 },
  ],
  sequence: ["A", "B", "C", "A", "B"],
});
const desk = (r: Routine = weekly, items: Item[] = []): RoutineData => ({
  routines: [r],
  items,
  boundaries: [],
  series: [],
});
const event = (
  date: string,
  start: number | null,
  end: number | null,
  extra: Partial<Item> = {},
): Item => ({
  id: date + "-" + start,
  date,
  title: "Busy",
  category: "General",
  kind: "event",
  start,
  end,
  ...extra,
});
const keys = (data: RoutineData) =>
  occurrences(data, today, today, clock).map((o) => o.id);
const booking = (routineKey: string, date: string, extra: Partial<Item> = {}) =>
  event(date, 600, 720, {
    id: "book-" + routineKey,
    routineKey,
    kind: "task",
    ...extra,
  });

function preview(
  data: RoutineData,
  plan: ReturnType<typeof planRoutines>,
  at = clock,
  options: Parameters<typeof planRoutines>[3] = {},
) {
  const { data: result, unplaced } = prepareRoutine(
    data,
    { action: "plan", date: at.today, ...options },
    at,
    "test",
  );
  assert.deepEqual(unplaced, plan.unplaced);
  assert.ok(validRoutines(result));
  for (const move of plan.moves) {
    const row = result.items.find((i) => i.routineKey === move.id)!;
    assert.deepEqual(
      [row.date, row.start, row.end],
      [move.date, move.start, move.end],
    );
    assert.deepEqual(conflicts(itemsOn(result, row.date), row), []);
  }
  return result;
}

test("front-loads a subtype quota once, keeping IDs, times and the source immutable", () => {
  const data = desk();
  const copy = structuredClone(data);
  const plan = planRoutines(data, today, clock);
  assert.deepEqual(data, copy);
  assert.deepEqual(planRoutines(data, today, clock), plan);
  assert.deepEqual(
    plan.moves.map((m) => m.id),
    keys(data),
  );
  assert.deepEqual(
    plan.moves.map((m) => m.date),
    [0, 1, 2, 3, 4].map(day),
  );
  assert.ok(
    plan.moves.every(
      (m) => m.start === 600 && m.end === 720 && m.reason.length,
    ),
  );
  const after = preview(data, plan);
  assert.deepEqual(planRoutines(after, today, clock, { rebalance: true }), {
    moves: [],
    unplaced: [],
  });
});

test("a missed first session can reorder the whole remaining week around the preferred sequence", () => {
  const data = desk();
  const ids = keys(data);
  data.items = [1, 4, 2, 0, 3].map((index, i) => booking(ids[index], day(i)));
  const tuesday = { ...clock, today: day(1) };
  assert.deepEqual(
    planRoutines(data, day(1), tuesday).moves.map((m) => m.id),
    [ids[1]],
  );
  const plan = planRoutines(data, day(1), tuesday, { rebalance: true });
  const after = preview(data, plan, tuesday, { rebalance: true });
  assert.deepEqual(plan.unplaced, []);
  assert.deepEqual(
    ids.map((id) => after.items.find((i) => i.routineKey === id)?.date),
    [1, 2, 3, 4, 5].map(day),
  );
  assert.ok(plan.moves.some((m) => m.reason.includes("missed")));
  assert.ok(!plan.moves.some((m) => m.id === ids[3])); // Friday was already right.
});

test("completed, underway, and skipped occurrences stay put, spacing may leave an explicit shortfall", () => {
  const data = desk({ ...weekly, spacing: 2 });
  const ids = keys(data);
  const completed = today + "T10:45";
  data.items = [booking(ids[0], today, { completed }), booking(ids[1], day(2))];
  data.routineRecords = [
    { id: ids[0], completed },
    { id: ids[2], skipped: true },
  ];
  const plan = planRoutines(
    data,
    day(2),
    { today: day(2), now: 610 },
    { rebalance: true },
  );
  assert.deepEqual(
    plan.moves.map((m) => [m.id, m.date]),
    [
      [ids[3], day(4)],
      [ids[4], day(6)],
    ],
  );
  data.items.push(event(day(6), 480, 1380));
  const tight = planRoutines(
    data,
    day(2),
    { today: day(2), now: 610 },
    { rebalance: true },
  );
  assert.equal(tight.moves.length, 1);
  assert.equal(tight.unplaced[0].id, ids[4]);
  assert.match(tight.unplaced[0].reason, /2h/);
  preview(data, tight, { today: day(2), now: 610 }, { rebalance: true });
});

test("prioritizes recovery over a soft subtype sequence when the recurrence window is tight", () => {
  const data = desk(
    routine({
      count: 3,
      until: day(2),
      subtypes: [
        { name: "A", count: 2 },
        { name: "B", count: 1 },
      ],
      sequence: ["A", "A", "B"],
      recovery: 2,
    }),
  );
  const [a, b, c] = keys(data);
  assert.deepEqual(
    planRoutines(data, today, clock).moves.map((m) => m.id),
    [a, c, b],
  );
  data.routines![0].recovery = 3;
  const plan = planRoutines(data, today, clock);
  assert.equal(plan.moves.length, 3);
  assert.ok(plan.moves.some((m) => m.reason.includes("recovery")));
});

test("even monthly distribution spans the available month and honors since, until and preferred days", () => {
  const data = desk(
    routine({
      period: "monthly",
      since: day(2),
      until: day(28),
      count: 3,
      strategy: "even",
      time: 660,
    }),
  );
  assert.deepEqual(
    planRoutines(data, day(7), clock).moves.map((m) => m.date),
    [2, 15, 28].map(day),
  );
  const preferred = desk(routine({ days: [4], time: 1020, preferred: 90 }));
  const [slot] = planRoutines(preferred, today, clock).moves;
  assert.deepEqual([slot.date, slot.start, slot.end], [day(4), 1020, 1110]);
});

test("daily planning covers the displayed week from now, carries only a requested overdue obligation", () => {
  const data = desk(routine({ period: "daily", carry: true, since: day(-10) }));
  const previous = occurrences(data, day(-3), day(-3), clock)[0];
  const plan = planRoutines(data, today, { today, now: 1325 });
  assert.deepEqual(
    plan.moves.map((m) => m.date),
    [1, 2, 3, 4, 5, 6].map(day),
  );
  assert.equal(plan.unplaced.length, 1);
  const catchUp = planRoutines(data, today, clock, {
    occurrenceId: previous.id,
  });
  assert.deepEqual(
    catchUp.moves.map((m) => [m.id, m.date]),
    [[previous.id, today]],
  );
  preview(data, catchUp, clock, { occurrenceId: previous.id });
  data.routines![0].carry = false;
  assert.deepEqual(
    planRoutines(data, today, clock, { occurrenceId: previous.id }).moves,
    [],
  );
});

test("honors repeating fixed blocks, manual boundaries and Google busy time", () => {
  const data = desk(routine({ count: 2, time: 630 }));
  data.series = [
    {
      id: "class",
      template: event(today, 540, 660),
      rule: { frequency: "daily", interval: 1, missed: "expire" },
      anchor: today,
      skipped: [],
    },
  ];
  data.boundaries = [{ date: today, wake: 480, wind: 730 }];
  data.items = [
    event(today, 660, 710, {
      google: { source: "import", calendarId: "a", eventId: "1" },
    }),
  ];
  const plan = planRoutines(data, today, clock);
  assert.deepEqual(
    plan.moves.map((m) => [m.date, m.start]),
    [
      [day(1), 660],
      [day(2), 660],
    ],
  );
  preview(data, plan);
});

test("leaves contiguous space for ordinary flex reservations and protects open starts", () => {
  const data = desk(routine({ minutes: 30, time: 500, until: today }), [
    event(today, null, null, { kind: "flex", minutes: 60 }),
    event(today, 540, 600),
    event(today, 630, null),
  ]);
  const plan = planRoutines(data, today, clock);
  assert.deepEqual(
    plan.moves.map((m) => [m.start, m.end]),
    [[600, 630]],
  );
  const after = preview(data, plan);
  assert.equal(effectiveEnd(data.items[2], after.items), null);
  data.items[0].minutes = undefined;
  assert.equal(planRoutines(data, today, clock).unplaced.length, 1);
});

test("targeting a single routine reserves other outstanding daily minutes exactly once", () => {
  const data = desk(routine({ minutes: 60 }), [event(today, 570, 1380)]);
  data.routines!.push(
    routine({ id: "notes", period: "daily", count: 2, minutes: 30 }),
  );
  const single = planRoutines(data, today, clock, { routineId: "practice" });
  assert.deepEqual(
    single.moves.map((m) => m.date),
    [day(1)],
  );
  const [, first] = keys(data);
  const one = planRoutines(data, today, clock, { occurrenceId: first });
  assert.equal(one.moves.length, 1);
  data.items[0].start = 540;
  const all = planRoutines(data, today, clock);
  assert.equal(all.moves.filter((m) => m.date === today).length, 2);
  preview(data, all);
});

test("when time is scarce higher priority wins, then the minimum duration becomes a fallback", () => {
  const data = desk(routine({ until: today, priority: "low", minutes: 20 }), [
    event(today, 525, 1380),
  ]);
  data.routines!.push(
    routine({
      id: "study",
      until: today,
      priority: "high",
      minutes: 60,
      minimum: 40,
      preferred: 75,
    }),
  );
  const plan = planRoutines(data, today, clock);
  assert.deepEqual(
    plan.moves.map((m) => [m.id, m.start, m.end]),
    [[keys(data)[1], 480, 520]],
  );
  assert.match(plan.moves[0].reason, /Shortened/);
  assert.deepEqual(
    plan.unplaced.map((m) => m.id),
    [keys(data)[0]],
  );
});

test("rebalancing preserves another item's inferred end even if the anchor moves", () => {
  const data = desk(
    routine({ time: 780, days: [5], minutes: 120, strategy: "flexible" }),
  );
  const [id] = keys(data);
  const open = event(today, 540, null);
  data.items = [open, booking(id, today)];
  const plan = planRoutines(data, today, clock, { rebalance: true });
  assert.equal(plan.moves.length, 1);
  const after = preview(data, plan, clock, { rebalance: true });
  assert.equal(after.items.find((i) => i.id === open.id)?.end, 600);
});

test("two routines can share a tight gap by trading a preferred start or duration for the second quota", () => {
  const data = desk(
    routine({
      until: today,
      priority: "high",
      time: 510,
      minutes: 30,
      preferred: 60,
    }),
    [event(today, 570, 1380)],
  );
  data.routines!.push(routine({ id: "review", until: today, minutes: 60 }));
  const plan = planRoutines(data, today, clock);
  assert.equal(plan.unplaced.length, 0);
  assert.deepEqual(
    plan.moves.map((m) => [m.start, m.end]),
    [
      [480, 510],
      [510, 570],
    ],
  );
  preview(data, plan);
});

test("spacing crosses a period boundary, while a skipped session does not reserve a date", () => {
  const data = desk(routine({ since: day(-7), spacing: 3 }));
  const prior = occurrences(data, day(-1), day(-1), clock)[0];
  data.routineRecords = [{ id: prior.id, completed: day(-1) + "T08:00" }];
  assert.equal(planRoutines(data, today, clock).moves[0].date, day(2));
  data.routineRecords = [{ id: prior.id, skipped: true }];
  assert.equal(planRoutines(data, today, clock).moves[0].date, today);
});

test("same-day sessions require explicit permission and fit minimum lengths when space is tight", () => {
  const data = desk(
    routine({ until: today, count: 2, minutes: 90, minimum: 30, time: 510 }),
    [event(today, 540, 1380)],
  );
  assert.equal(planRoutines(data, today, clock).unplaced.length, 1);
  data.routines![0].spacing = 0;
  const plan = planRoutines(data, today, clock);
  assert.deepEqual(
    plan.moves.map((m) => [m.start, m.end]),
    [
      [480, 510],
      [510, 540],
    ],
  );
  preview(data, plan);
});

test("a final-day fit describes the deadline and a missing minimum never implies arbitrary shortening", () => {
  const data = desk(routine({ minutes: 60 }));
  const last = { today: day(6), now: 1320 };
  const plan = planRoutines(data, day(6), last);
  assert.match(plan.moves[0].reason, /last day/);
  assert.equal(
    planRoutines(data, day(6), { ...last, now: 1321 }).unplaced.length,
    1,
  );
  const [id] = keys(data);
  data.items = [booking(id, today, { end: 630 })];
  assert.deepEqual(
    planRoutines(data, today, clock, { rebalance: true }).moves,
    [],
  );
});

test("old obligations carried into this week still protect recovery and spacing", () => {
  const data = desk(routine({ since: day(-28), spacing: 2, carry: true }));
  const past = occurrences(data, day(-28), day(-28), clock)[0];
  data.items = [booking(past.id, today)];
  assert.equal(planRoutines(data, today, clock).moves[0].date, day(2));
});
