import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_CLOCK as clock } from "./clock.ts";
import {
  nestedGroups,
  occurrences,
  summarize,
  validRoutines,
  type RoutineData,
} from "./flexible.ts";
import { capacity, conflicts, addDays, type Item } from "./planner.ts";
import { findOpenWindows, getDay, plannerSummary } from "./plannerRead.ts";
import { itemsOn } from "./recurrence.ts";
import { prepareRoutine } from "./routineChanges.ts";
import { planRoutines, suggestAroundRoutines } from "./routinePlan.ts";
import { plannerWeek } from "./weeklyInsights.ts";
import { prepareChanges } from "./plannerChanges.ts";

const date = clock.today;
const next = addDays(date, 1);
const instant = new Date("2027-03-01T21:20:00Z");
const doc = (data: RoutineData) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { look: { theme: "timeline" }, favorites: [], categories: [] },
  data: { ...data, logs: [] },
});
const empty: RoutineData = { items: [], series: [], boundaries: [] };
const pair = prepareRoutine(
  empty,
  { action: "windDownPair", date },
  clock,
  "fixture",
).data;
const night = (wind: number, bed = 1440, day = date): RoutineData => ({
  ...pair,
  boundaries: [{ date: day, wind, bed }],
});
const group = (data: RoutineData, day = date) =>
  nestedGroups(data, day, clock)[0];
const [journal, reading] = group(pair).children;
const slots = (data: RoutineData) =>
  group(data).children.map((c) => [c.start, c.end]);

test("the same protected hour, gaps and commitments in planner, suggestions and MCP", () => {
  const blocks = itemsOn(pair, date, clock);
  const base = itemsOn(empty, date, clock);
  assert.deepEqual(pair.items, []);
  assert.equal(blocks.length, base.length);
  assert.deepEqual(capacity(blocks, date, clock), capacity(base, date, clock));
  assert.deepEqual(
    findOpenWindows(doc(pair), date, 1, instant),
    findOpenWindows(doc(empty), date, 1, instant),
  );
  const read = getDay(doc(pair), date, instant);
  assert.equal(read.unclaimedMinutes, capacity(blocks, date, clock).free);
  assert.equal(read.reservedMinutes, 0);
  const parent = read.items.find((i) => i.nesting)!.nesting!;
  assert.equal(parent.remainingMinutes, 0);
  assert.deepEqual(
    parent.children.map((c) => [c.title, c.start, c.end]),
    [
      ["Journalling", "23:00", "23:30"],
      ["Reading", "23:30", "24:00"],
    ],
  );
  assert.ok(!JSON.stringify(read).includes("fixture"));
  assert.deepEqual(planRoutines(pair, date, clock, { rebalance: true }), {
    moves: [],
    unplaced: [],
  });
  const options = { intent: "focus" as const, minutes: 30 };
  assert.deepEqual(
    suggestAroundRoutines(pair, blocks, date, clock, options),
    suggestAroundRoutines(empty, base, date, clock, options),
  );
  const totals = summarize(occurrences(pair, date, date, clock));
  assert.equal(totals.nestedMinutes, 60);
  assert.equal(totals.unallocatedMinutes, 0);
  assert.throws(
    () =>
      prepareRoutine(pair, { action: "windDownPair", date }, clock, "second"),
    /already/,
  );
});

test("shift, shorten, preserve minima or surface insufficient capacity without spilling", () => {
  assert.deepEqual(slots(pair), [
    [1380, 1410],
    [1410, 1440],
  ]);
  assert.deepEqual(slots(night(1320, 1380)), [
    [1320, 1350],
    [1350, 1380],
  ]);
  assert.deepEqual(slots(night(1395)), [
    [1395, 1415],
    [1415, 1440],
  ]);
  assert.deepEqual(slots(night(1415)), [
    [1415, 1425],
    [1425, 1440],
  ]);
  assert.equal(group(night(1350)).remaining, 30);
  const tooShort = night(1420);
  assert.match(group(tooShort).issue!, /25 min.*20 min/);
  assert.deepEqual(slots(tooShort), [
    [null, null],
    [null, null],
  ]);
  const plan = planRoutines(tooShort, date, clock);
  assert.equal(plan.unplaced.length, 1);
  assert.equal(plan.moves.length, 0);
  assert.equal(
    capacity(itemsOn(tooShort, date, clock), date, clock).reserved,
    0,
  );
  assert.equal(
    summarize(occurrences(tooShort, date, date, clock)).nestedUnplaced,
    2,
  );
  assert.deepEqual(tooShort.boundaries, [{ date, wind: 1420, bed: 1440 }]);
});

test("independent completions, explicit misses, reopening, versioned edits and expiry", () => {
  const done = prepareRoutine(
    pair,
    { action: "complete", id: journal.id },
    clock,
    "done",
  ).data;
  assert.deepEqual(
    group(done).children.map((c) => c.status),
    ["completed", "scheduled"],
  );
  assert.deepEqual(slots(done), slots(pair));
  const missed = prepareRoutine(
    done,
    { action: "miss", id: reading.id },
    clock,
    "miss",
  ).data;
  assert.deepEqual(
    group(missed).children.map((c) => c.status),
    ["completed", "missed"],
  );
  assert.deepEqual(slots(missed), slots(pair));
  const short = night(1395);
  assert.deepEqual(
    slots(
      prepareRoutine(short, { action: "miss", id: journal.id }, clock, "miss")
        .data,
    ),
    slots(short),
  );
  assert.equal(group(missed).end, 1440);
  const tomorrow = { today: next, now: 300 };
  const history = occurrences(missed, date, date, tomorrow);
  assert.deepEqual(
    history.map((c) => c.status),
    ["completed", "expired"],
  );
  assert.equal(summarize(history).remainingMinutes, 0);
  assert.equal(occurrences(missed, next, next, tomorrow).length, 2);
  assert.deepEqual(
    occurrences(pair, date, date, tomorrow).map((o) => o.status),
    ["expired", "expired"],
  );
  assert.equal(planRoutines(missed, next, tomorrow).moves.length, 0);
  const revised = prepareRoutine(
    done,
    {
      action: "edit",
      routineId: done.routines![0].id,
      routine: { ...done.routines![0], minutes: 20, preferred: 20 },
    },
    clock,
    "revised",
  ).data;
  assert.deepEqual(group(revised).children[0], group(done).children[0]);
  assert.equal(group(revised, next).children[0].end, 1400);
  assert.deepEqual(
    slots({ ...done, boundaries: night(1320, 1380).boundaries }),
    [
      [1380, 1410],
      [1320, 1350],
    ],
  );
  const reopened = prepareRoutine(
    done,
    { action: "reopen", id: journal.id },
    clock,
    "redo",
  ).data;
  assert.equal(reopened.routineRecords![0].nested, undefined);
  assert.deepEqual(group(reopened).children, group(pair).children);
});

test("a separate session must use free calendar time and can return without duplication", () => {
  const move = {
    action: "move" as const,
    id: reading.id,
    date,
    start: 1300,
    end: 1330,
  };
  const unrelated: Item = {
    id: "external",
    kind: "task",
    title: "Other",
    start: 1380,
    end: 1410,
    date,
    category: "Learning",
  };
  assert.deepEqual(
    conflicts(itemsOn(pair, date, clock), unrelated).map((i) => i.id),
    ["wind-" + date],
  );
  assert.throws(
    () =>
      prepareChanges(
        doc(pair),
        [
          {
            action: "add",
            date,
            title: "Outside",
            start: "23:10",
            end: "23:30",
          },
        ],
        instant,
      ),
    /protected/,
  );
  assert.throws(
    () =>
      prepareChanges(
        doc(pair),
        [{ action: "add", date, title: "Outside", start: "23:10" }],
        instant,
      ),
    /protected/,
  );
  assert.throws(
    () =>
      prepareRoutine(
        pair,
        { ...move, start: 1380, end: 1410 },
        clock,
        "inside",
      ),
    /occupied/,
  );
  const full = {
    ...pair,
    items: [
      {
        ...unrelated,
        start: null,
        end: null,
        kind: "flex" as const,
        minutes: 395,
      },
    ],
  };
  assert.throws(() => prepareRoutine(full, move, clock, "full"), /reserved/);
  const split = { ...full, items: [{ ...full.items[0], minutes: 320 }] };
  assert.throws(
    () =>
      prepareRoutine(
        split,
        { ...move, start: 1200, end: 1230 },
        clock,
        "split",
      ),
    /reserved/,
  );
  const out = prepareRoutine(pair, move, clock, "out").data;
  assert.equal(group(out).children.length, 1);
  assert.equal(out.items.length, 1);
  assert.equal(
    capacity(itemsOn(out, date, clock), date, clock).free,
    capacity(itemsOn(pair, date, clock), date, clock).free - 30,
  );
  assert.equal(
    planRoutines(out, date, clock, { rebalance: true }).moves.length,
    0,
  );
  const back = prepareRoutine(
    out,
    { action: "unschedule", id: reading.id },
    clock,
    "return",
  ).data;
  assert.deepEqual(slots(back), slots(pair));
  assert.equal(back.items.length, 0);
});

test("a detached only child leaves the full protected parent and keeps miss history on return", () => {
  const solo = { ...pair, routines: [pair.routines![0]] };
  const missed = prepareRoutine(
    solo,
    { action: "miss", id: journal.id },
    clock,
    "miss",
  ).data;
  const out = prepareRoutine(
    missed,
    { action: "move", id: journal.id, date, start: 1250, end: 1280 },
    clock,
    "move",
  ).data;
  assert.equal(group(out).remaining, 60);
  assert.equal(group(out).children.length, 0);
  assert.equal(
    plannerWeek(itemsOn(out, date, clock), date).days[0].minutes,
    90,
  );
  const back = prepareRoutine(
    out,
    { action: "unschedule", id: journal.id },
    clock,
    "return",
  ).data;
  assert.equal(group(back).children[0].status, "scheduled");
  assert.deepEqual(
    back.routineRecords![0].misses,
    missed.routineRecords![0].misses,
  );
});

test("weekly sessions cannot be completed before their assigned day", () => {
  const weekly = {
    ...pair,
    routines: [{ ...pair.routines![0], period: "weekly" as const, count: 2 }],
  };
  const rows = occurrences(weekly, date, date, clock);
  assert.equal(rows[1].nested?.date, addDays(date, 6));
  assert.throws(
    () =>
      prepareRoutine(
        weekly,
        { action: "complete", id: rows[1].id },
        clock,
        "future",
      ),
    /started/,
  );
});

test("weekly totals include the parent exactly once even with spare or unavailable minutes", () => {
  for (const [data, expected] of [
    [pair, 420],
    [night(1350), 450],
    [night(1420), 380],
  ] as const) {
    const week = plannerWeek(itemsOn(data, date, clock), date);
    assert.equal(week.minutes, expected);
    assert.equal(
      week.categories.reduce((n, c) => n + c.minutes, 0),
      expected,
    );
    assert.equal(week.overlaps, false);
    assert.equal(
      plannerSummary(doc(data), date, instant).plannedMinutes,
      expected,
    );
  }
});

test("midnight carries share IDs and split analytics across Sunday and Monday", () => {
  const sunday = addDays(date, 6),
    monday = addDays(date, 7);
  const cross = night(1425, 1485, sunday);
  const a = getDay(doc(cross), sunday, instant).items.find(
    (i) => i.nesting,
  )!.nesting!;
  const b = getDay(doc(cross), monday, instant).items.find(
    (i) => i.nesting,
  )!.nesting!;
  assert.deepEqual(a, b);
  assert.equal(a.children[0].startDate, sunday);
  assert.equal(a.children[0].endDate, monday);
  assert.equal(a.children[0].end, "00:15");
  assert.equal(a.children[1].start, "00:15");
  assert.equal(plannerSummary(doc(cross), sunday, instant).plannedMinutes, 375);
  assert.equal(plannerSummary(doc(cross), monday, instant).plannedMinutes, 465);
  assert.deepEqual(
    occurrences(cross, sunday, sunday, { today: monday, now: 10 }).map(
      (o) => o.status,
    ),
    ["in_progress", "scheduled"],
  );
  assert.deepEqual(
    occurrences(cross, sunday, sunday, { today: monday, now: 45 }).map(
      (o) => o.status,
    ),
    ["expired", "expired"],
  );
  const late = getDay(doc(night(1500, 1560)), next, instant).items.find(
    (i) => i.nesting,
  )!.nesting!;
  assert.equal(late.date, date);
  assert.equal(late.children[0].startDate, next);
  assert.equal(late.children[0].start, "01:00");
});

test("morning and evening allocations are independent and standalone workouts still schedule", () => {
  const morning = {
    ...pair.routines![0],
    id: "morning",
    title: "Walk",
    placement: {
      mode: "nested" as const,
      parent: "screen-free-morning" as const,
      order: 1,
    },
  };
  const workout = {
    ...morning,
    id: "gym",
    title: "Gym",
    period: "weekly" as const,
    count: 2,
    placement: undefined,
  };
  const data = { ...pair, routines: [...pair.routines!, morning, workout] };
  const am = nestedGroups(data, date, clock).find(
    (g) => g.parent === "screen-free-morning",
  )!;
  assert.equal(am.children[0].start, 420);
  assert.equal(am.remaining, 30);
  const plan = planRoutines(data, date, clock);
  assert.equal(plan.moves.length, 2);
  assert.ok(
    plan.moves.every(
      (m) => m.id.startsWith("gym:") && m.start >= 480 && m.end <= 1380,
    ),
  );
  assert.ok(
    !validRoutines({
      ...pair,
      routines: [{ ...morning, placement: { ...morning.placement, order: 0 } }],
    }),
  );
});
