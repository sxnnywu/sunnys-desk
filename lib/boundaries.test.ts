import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyBoundary,
  boundariesFor,
  routineTimes,
  sleepMinutes,
  withRoutines,
  existingBoundaries,
} from "./boundaries.ts";
import {
  capacity,
  conflicts,
  dayItems,
  effectiveEnd,
  seed,
  TODAY,
} from "./planner.ts";
import { getDay } from "./plannerRead.ts";

test("a routine can conflict with an inferred span without setting its end", () => {
  const open = { ...seed.find((i) => i.id === "demo")!, end: null };
  const later = { ...open, id: "later", start: 1380 };
  const { items } = applyBoundary([open, later], [], {
    date: TODAY,
    wake: 420,
    wind: 1320,
  });
  const wind = items.find((i) => i.id === "wind-" + TODAY)!;
  assert.equal(effectiveEnd(open, items), 1380);
  assert.equal(effectiveEnd(later, items), null);
  assert.deepEqual(conflicts(items, open), [wind]);
  assert.deepEqual(conflicts(items, wind), [open]);
  assert.equal(capacity(items, TODAY).gaps.at(-1)?.end, 1290);
  assert.equal(open.end, null);
});

test("routine changes extend to unseen Mondays, retain exceptions, and leave appointments alone", () => {
  const special = { date: "2027-03-08", wake: 365, wind: 1380 };
  const mon = { date: TODAY, wake: 480, wind: 1300, weekdays: [0] };
  const a = applyBoundary(seed, [], special);
  assert.deepEqual(existingBoundaries(a.items), [special]);
  const b = applyBoundary(a.items, a.boundaries, mon);
  const future = withRoutines(b.items, "2027-03-15", b.boundaries);
  const wake = (date: string) =>
    future.find((i) => i.id === "morning-" + date)!.start;
  assert.equal(wake(TODAY), 480);
  assert.equal(wake("2027-03-02"), 420);
  assert.equal(wake(special.date), 365);
  assert.equal(wake("2027-03-15"), 480);
  assert.equal(capacity(future, "2027-03-15").until, 1300);
  assert.equal(capacity(future, "2027-03-15").gaps[0].start, 540);
  const workout = seed.find((i) => i.title === "Morning workout")!;
  assert.equal(
    future.find((i) => i.id === workout.id),
    workout,
  );
  assert.ok(conflicts(future, workout).some((i) => i.kind === "routine"));
});

test("a later bedtime carries wind-down across midnight and protects the following hour after waking", () => {
  const wed = "2027-03-03",
    thu = "2027-03-04";
  const dentist = seed.find((i) => i.id === "dentist")!;
  const { items, boundaries } = applyBoundary(seed, [], {
    date: wed,
    wind: 1440,
    bed: 1500,
    sleep: 420,
  });
  assert.equal(capacity(items, wed).until, 1440);
  assert.deepEqual(
    dayItems(items, thu)
      .filter((i) => i.kind === "routine")
      .map((i) => [i.title, i.start, i.end]),
    [
      ["Wind down", 0, 60],
      ["Sleep", 60, 480],
      ["Screen-free morning", 480, 540],
      ["Wind down", 1380, 1440],
    ],
  );
  assert.deepEqual(
    conflicts(items, dentist).map((i) => i.id),
    ["morning-" + thu],
  );
  assert.equal(
    items.find((i) => i.id === dentist.id),
    dentist,
  );
  assert.equal(capacity(items, thu).gaps[0].start, 570);
  assert.equal(routineTimes(boundaries, wed).wake, 420);
  assert.equal(routineTimes(boundaries, "2027-03-05").wake, 420);
  const response = getDay(
    {
      schema: 1,
      timeZone: "America/Toronto",
      prefs: { categories: [], favorites: [], look: { theme: "timeline" } },
      data: { items: [dentist], series: [], boundaries, logs: [] },
    },
    thu,
    new Date("2027-03-01T18:00:00Z"),
  );
  assert.equal(response.windows[0].start, "09:30");
  assert.equal(response.items.find((i) => i.title === "Sleep")?.start, "01:00");
  assert.deepEqual(
    response.items.find((i) => i.title === dentist.title)?.conflictIds?.length,
    1,
  );
});

test("before-midnight sleep and a split wind-down replace stale overnight blocks", () => {
  const next = "2027-03-02";
  const a = applyBoundary(seed, [], {
    date: TODAY,
    wind: 1410,
    bed: 1470,
    sleep: 420,
  });
  const b = applyBoundary(a.items, a.boundaries, {
    date: TODAY,
    wind: 1320,
    bed: 1380,
    nextWake: 420,
  });
  const protectedBlocks = (items: typeof seed, date: string) =>
    dayItems(items, date)
      .filter((i) => i.kind === "routine")
      .map((i) => [i.start, i.end]);
  assert.deepEqual(protectedBlocks(a.items, TODAY), [
    [0, 420],
    [420, 480],
    [1410, 1440],
  ]);
  assert.deepEqual(protectedBlocks(a.items, next), [
    [0, 30],
    [30, 450],
    [450, 510],
    [1380, 1440],
  ]);
  assert.deepEqual(protectedBlocks(b.items, TODAY), [
    [0, 420],
    [420, 480],
    [1320, 1380],
    [1380, 1440],
  ]);
  assert.deepEqual(protectedBlocks(b.items, next), [
    [0, 420],
    [420, 480],
    [1380, 1440],
  ]);
  assert.equal(capacity(b.items, TODAY).until, 1320);
  assert.equal(sleepMinutes(TODAY, 1380, 420), 480);
  assert.ok(
    b.items.every((i) => i.start === null || i.end === null || i.start < i.end),
  );
});

test("a post-midnight open gap belongs only to the next date", () => {
  const next = "2027-03-02";
  const a = applyBoundary(seed, [], {
    date: TODAY,
    wind: 1500,
    bed: 1560,
    nextWake: 420,
  });
  assert.equal(capacity(a.items, TODAY).until, 1440);
  assert.deepEqual(capacity(a.items, next).gaps[0], { start: 0, end: 60 });
  const reading = {
    ...seed.find((i) => i.id === "reading")!,
    date: next,
    start: 60,
    end: 80,
  };
  assert.deepEqual(
    conflicts(a.items, reading).map((i) => i.id),
    ["wind-carry-" + next],
  );
  assert.deepEqual(
    conflicts(a.items, { ...reading, category: "Work" }).map((i) => i.id),
    ["wind-carry-" + next],
  );
});

test("one-off wake time beats a repeating Sunday night and survives later wind-down edits", () => {
  const sun = "2027-03-07",
    mon = "2027-03-08";
  const a = applyBoundary(seed, [], { date: mon, wake: 465, wind: 1320 });
  const b = applyBoundary(a.items, a.boundaries, {
    date: sun,
    weekdays: [6],
    bed: 1500,
    wind: 1440,
    sleep: 420,
  });
  assert.equal(routineTimes(b.boundaries, mon).wake, 465);
  assert.equal(routineTimes(b.boundaries, "2027-03-15").wake, 480);
  assert.equal(routineTimes(b.boundaries, "2027-03-16").wake, 420);
  const c = applyBoundary(b.items, b.boundaries, {
    date: "2027-03-14",
    wind: 1425,
    bed: 1500,
  });
  assert.equal(routineTimes(c.boundaries, "2027-03-15").wake, 480);
  assert.deepEqual(
    boundariesFor(c.boundaries, "2027-03-15").map((i) => [i.start, i.end]),
    [
      [0, 60],
      [60, 480],
      [480, 540],
      [1380, 1440],
    ],
  );
});

test("preserving an overnight duration spans the Toronto spring and autumn clock changes", () => {
  const spring = "2027-03-13",
    fall = "2027-11-06";
  const rules = [
    { date: spring, weekdays: [5], bed: 1500, wind: 1440, sleep: 420 },
  ];
  assert.equal(routineTimes(rules, "2027-03-14").wake, 540);
  assert.equal(routineTimes(rules, "2027-11-07").wake, 420);
  assert.equal(sleepMinutes(spring, 1500, 540), 420);
  assert.equal(sleepMinutes(fall, 1500, 420), 420);
});

test("independent weekday and weekend wake times return when a nightly sleep duration is unlinked", () => {
  const weekdays = [0, 1, 2, 3, 4];
  const all = [...weekdays, 5, 6];
  const settings = [
    { date: TODAY, weekdays, wake: 390 },
    { date: TODAY, weekdays: [5, 6], wake: 540 },
    { date: TODAY, weekdays: all, wind: 1440, bed: 1500, sleep: 420 },
  ];
  assert.equal(routineTimes(settings, "2027-03-06").wake, 480);
  const { boundaries } = applyBoundary(seed, settings, {
    date: "2027-03-03",
    weekdays: all,
    wind: 1380,
    bed: 1440,
    sleep: null,
  });
  assert.equal(routineTimes(boundaries, "2027-03-03").wake, 480);
  assert.equal(routineTimes(boundaries, "2027-03-04").wake, 390);
  assert.equal(routineTimes(boundaries, "2027-03-06").wake, 540);
});

test("editing an individual morning after saving a late night does not shift bedtime again", () => {
  const a = applyBoundary(seed, [], {
    date: TODAY,
    wind: 1440,
    bed: 1500,
    sleep: 420,
  });
  const b = applyBoundary(a.items, a.boundaries, {
    date: "2027-03-02",
    wake: 445,
  });
  assert.equal(routineTimes(b.boundaries, TODAY).bed, 1500);
  assert.equal(routineTimes(b.boundaries, "2027-03-02").wake, 445);
  assert.equal(routineTimes(b.boundaries, "2027-03-03").wake, 420);
});
