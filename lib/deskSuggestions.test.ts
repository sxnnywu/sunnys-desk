import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_CLOCK } from "./clock.ts";
import {
  suggestDay,
  type DaySuggestion,
  type Intent,
} from "./deskSuggestions.ts";
import {
  addDays,
  capacity,
  conflicts,
  effectiveEnd,
  routines,
  seed,
  type Item,
} from "./planner.ts";
import { itemsOn } from "./recurrence.ts";

const { today: date } = DEMO_CLOCK;
const block = (
  id: string,
  start: number | null,
  end: number | null,
  other: Partial<Item> = {},
): Item => ({
  id,
  title: id,
  date,
  start,
  end,
  kind: "task",
  category: "General",
  ...other,
});
const reserve = (minutes: number) =>
  block("flex", null, null, { kind: "flex", minutes });

function suggest(rows: Item[], intent: Intent, minutes = 25, now = 600) {
  return suggestDay(
    [...routines(date), ...rows],
    date,
    { today: date, now },
    { intent, minutes },
  );
}
function proposed(items: Item[], result: DaySuggestion) {
  const after = items.map((item) => {
    const move = result.moves.find((m) => m.id === item.id);
    return move ? { ...item, start: move.start, end: move.end } : item;
  });
  for (const item of after) {
    if (result.moves.some((m) => m.id === item.id))
      assert.deepEqual(conflicts(after, item), []);
    else assert.equal(effectiveEnd(item, after), effectiveEnd(item, items));
  }
  return after;
}
const times = (r: DaySuggestion) => r.moves.map((m) => [m.id, m.start, m.end]);

test("sample day places both reservations exactly once without changing unclaimed minutes", () => {
  const before = structuredClone(seed);
  const plan = suggestDay(seed, date, DEMO_CLOCK, {
    intent: "plan",
    minutes: 25,
  });
  assert.deepEqual(times(plan), [
    ["reading", 990, 1010],
    ["x", 1080, 1105],
  ]);
  assert.deepEqual(seed, before);
  const after = proposed(seed, plan);
  assert.equal(capacity(after, date, DEMO_CLOCK).free, 165);
  assert.equal(capacity(after, date, DEMO_CLOCK).reserved, 0);
  assert.equal(
    suggestDay(after, date, DEMO_CLOCK, { intent: "plan", minutes: 25 }).moves
      .length,
    0,
  );
});

test("a delay moves the full current slot around a call and preserves the order of future work", () => {
  const shift = suggestDay(seed, date, DEMO_CLOCK, {
    intent: "late",
    minutes: 30,
  });
  assert.deepEqual(times(shift), [
    ["draft", 1080, 1140],
    ["demo", 1320, 1350],
  ]);
  assert.deepEqual(shift.fixed, ["oro", "dinner", "wind-" + date]);
  assert.equal(capacity(proposed(seed, shift), date, DEMO_CLOCK).reserved, 45);
});

test("focus finds a contiguous window and protects even an unplaced long reservation", () => {
  assert.deepEqual(
    suggestDay(seed, date, DEMO_CLOCK, { intent: "focus", minutes: 60 }).focus,
    { start: 1080, end: 1140 },
  );
  const rows = [
    reserve(50),
    block("call", 660, 700, { kind: "event" }),
    block("busy", 730, 1380, { kind: "event" }),
  ];
  const focus = suggest(rows, "focus", 30);
  assert.deepEqual(focus.focus, { start: 700, end: 730 });
  assert.deepEqual(focus.moves, []);
  assert.equal(suggest(rows, "focus", 35).focus, undefined);
  assert.equal(suggest(rows.slice(1), "focus", 70).focus, undefined);
});

test("a short reservation won't take the only gap that fits a longer one", () => {
  const rows = [
    reserve(20),
    { ...reserve(50), id: "long" },
    block("call", 660, 700, { kind: "event" }),
    block("busy", 730, 1380, { kind: "event" }),
  ];
  const plan = suggest(rows, "plan");
  assert.deepEqual(times(plan), [
    ["flex", 700, 720],
    ["long", 600, 650],
  ]);
  proposed(rows, plan);
});

test("overdue work comes first, missed tasks keep their length, missed flexible slots stay put", () => {
  const rows = [
    block("idea", null, null),
    block("review", 525, 560, { due: date }),
    block("overdue", null, null, { due: addDays(date, -1) }),
    block("missed", 480, 525, { kind: "flex", minutes: 45 }),
  ];
  const plan = suggest(rows, "plan");
  assert.deepEqual(times(plan), [
    ["overdue", 600, 625],
    ["review", 625, 660],
    ["idea", 660, 685],
  ]);
  assert.match(plan.moves[0].reason, /25m/);
  proposed(rows, plan);
});

test("partly placed and unknown flexible durations are never quietly spent", () => {
  const rows = [
    block("part", 600, 620, { kind: "flex", minutes: 50 }),
    block("call", 665, 1380, { kind: "event" }),
    block("untimed", null, null),
  ];
  assert.deepEqual(suggest(rows, "plan").moves, []);
  const shifted = suggest(rows, "late", 10);
  assert.deepEqual(times(shifted), [["part", 610, 630]]);
  assert.equal(
    capacity(proposed(rows, shifted), date, { today: date, now: 600 }).reserved,
    30,
  );
  assert.deepEqual(suggest(rows, "late", 20).moves, []);
  assert.deepEqual(suggest(rows, "focus", 15).focus, { start: 620, end: 635 });
  const unknown = block("other", null, null, { kind: "flex" });
  assert.equal(suggest([unknown], "focus", 15).focus, undefined);
  assert.deepEqual(
    suggest([unknown, reserve(15)], "plan").moves.map((m) => m.id),
    ["flex"],
  );
});

test("a final open start truncates every candidate slot without manufacturing an end", () => {
  const rows = [
    block("unknown", 640, null),
    block("before", 600, 630),
    reserve(15),
  ];
  assert.equal(suggest(rows, "focus", 15).focus, undefined);
  assert.deepEqual(suggest(rows, "focus", 5, 580).focus, {
    start: 580,
    end: 585,
  });
  assert.deepEqual(suggest(rows, "plan").moves, []);
  assert.deepEqual(suggest(rows, "late", 15).moves, []);
  assert.deepEqual(suggest(rows, "focus", 10, 650).focus, undefined);
});

test("a delay can't move the start which determines a neighbouring automatic end", () => {
  const rows = [
    block("fixed", 610, null, { kind: "event" }),
    block("anchor", 670, 700),
    block("move", 700, 720),
  ];
  const late = suggest(rows, "late", 15);
  assert.deepEqual(times(late), [["move", 715, 735]]);
  assert.deepEqual(
    late.held.map((r) => r.id),
    ["anchor"],
  );
  proposed(rows, late);
  const inferred = suggest(
    [block("auto", 620, null), block("call", 650, 680, { kind: "event" })],
    "late",
    10,
  );
  assert.deepEqual(times(inferred), [["auto", 680, 710]]);
  assert.match(inferred.notes.join(" "), /automatic/);
});

test("a chain can use vacated slots without jumping ahead of a task that has to stay", () => {
  const rows = [
    block("a", 600, 635),
    block("b", 635, 655),
    block("c", 655, 680),
    block("fixed", 680, 1380, { kind: "event" }),
  ];
  assert.deepEqual(suggest(rows, "late", 15).moves, []);
  const shifted = suggest(rows.slice(0, 3), "late", 15);
  assert.deepEqual(times(shifted), [
    ["a", 615, 650],
    ["b", 650, 670],
    ["c", 670, 695],
  ]);
  proposed(rows.slice(0, 3), shifted);
});

test("done, in-progress, recurring, overlapping, and imported rows are never changed", () => {
  const rows = [
    block("done", 600, 610, { completed: date + "T10:01" }),
    block("working", 610, 620, { inProgress: true }),
    block("repeat", 620, 630, { seriesId: "every" }),
    block("double", 630, 670),
    block("google", 650, 710, {
      kind: "event",
      google: { source: "import", eventId: "event", calendarId: "primary" },
    }),
    block("ready", 710, 730),
  ];
  const shift = suggest(rows, "late", 10);
  assert.deepEqual(times(shift), [["ready", 720, 740]]);
  assert.ok(shift.fixed.includes("google"));
  proposed(rows, shift);
});

test("future plans use projected personal boundaries and skip other days", () => {
  const tomorrow = addDays(date, 1);
  const rows = itemsOn(
    {
      items: [
        block("today", null, null),
        block("tomorrow", null, null, { date: tomorrow }),
      ],
      series: [],
      boundaries: [{ date: tomorrow, wake: 600, wind: 720 }],
    },
    tomorrow,
  );
  assert.deepEqual(
    times(
      suggestDay(rows, tomorrow, DEMO_CLOCK, { intent: "plan", minutes: 25 }),
    ),
    [["tomorrow", 660, 685]],
  );
  assert.equal(
    suggestDay(rows, tomorrow, DEMO_CLOCK, { intent: "focus", minutes: 61 })
      .focus,
    undefined,
  );
  assert.deepEqual(
    suggestDay(rows, addDays(date, -1), DEMO_CLOCK, {
      intent: "plan",
      minutes: 25,
    }).moves,
    [],
  );
});

test("suggestions have a small review limit and reject invalid durations", () => {
  const rows = Array.from({ length: 14 }, (_, i) =>
    block("task" + i, null, null),
  );
  assert.equal(suggest(rows, "plan").moves.length, 10);
  assert.equal(suggest(rows, "focus", 0).focus, undefined);
  assert.deepEqual(suggest(rows, "plan", NaN).moves, []);
});
