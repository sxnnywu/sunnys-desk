import assert from "node:assert/strict";
import test from "node:test";
import { addDays, routines, type Item } from "./planner.ts";
import { plannerTime } from "./plannerInsights.ts";
import { materialize, saveRepeat } from "./recurrence.ts";

const day = "2026-12-28";
const sunday = addDays(day, 6);
function block(category: string, start: number, end: number | null): Item {
  return {
    id: category + start,
    title: "Plan",
    kind: "task",
    date: day,
    start,
    end,
    category,
  };
}

test("timed plans count even when complete, protected and untimed items do not", () => {
  const items: Item[] = [
    ...routines(day),
    { ...block("Work", 540, 600), completed: day + "T10:00" },
    { ...block("Learning", 600, null), kind: "flex", start: null, minutes: 60 },
    { ...block("Club", 540, 570), date: sunday },
    { ...block("Later", 540, 700), date: addDays(sunday, 1) },
    { ...block("Earlier", 540, 700), date: addDays(day, -1) },
  ];
  assert.equal(plannerTime(items, day, day).minutes, 60);
  assert.deepEqual(plannerTime(items, day, sunday), {
    minutes: 90,
    scheduled: 90,
    inferred: 0,
    categories: [
      { category: "Work", minutes: 60, scheduled: 60, inferred: 0 },
      { category: "Club", minutes: 30, scheduled: 30, inferred: 0 },
    ],
    overlaps: false,
  });
  assert.equal(plannerTime(routines(day), day, day).minutes, 0);
});

test("inferred minutes follow the next start with no cap or fallback for a final item", () => {
  const items = [
    ...routines(day),
    block("Reading", 540, null),
    block("Study", 585, 615),
    { ...block("Reading", 630, null), minutes: 20 },
    block("Reading", 1430, null),
  ];
  const snapshot = structuredClone(items);
  const time = plannerTime(items, day, day);
  assert.equal(time.inferred, 45 + 800);
  assert.equal(time.scheduled, 30);
  assert.equal(time.minutes, 875);
  assert.deepEqual(time.categories[0], {
    category: "Reading",
    minutes: 845,
    scheduled: 0,
    inferred: 845,
  });
  assert.deepEqual(items, snapshot);
});

test("an open final start contributes no time, even with another start tomorrow", () => {
  const items = [
    ...routines(day),
    { ...block("Reading", 540, null), minutes: 30 },
    { ...block("Study", 600, null), date: addDays(day, 1) },
  ];
  const time = plannerTime(items, day, sunday);
  assert.equal(time.minutes, 0);
  assert.deepEqual(time.categories, []);
});

test("overlaps give priority to scheduled time and divide each minute once per category", () => {
  const time = plannerTime(
    [
      block("Work", 540, 600),
      block("Work", 550, 600),
      block("Study", 560, 620),
      block("Reading", 600, null),
      block("Later", 660, null),
    ],
    day,
    day,
  );
  assert.deepEqual(time, {
    minutes: 120,
    scheduled: 80,
    inferred: 40,
    overlaps: true,
    categories: [
      { category: "Reading", minutes: 40, scheduled: 0, inferred: 40 },
      { category: "Study", minutes: 40, scheduled: 40, inferred: 0 },
      { category: "Work", minutes: 40, scheduled: 40, inferred: 0 },
    ],
  });
});

test("rounding keeps category totals aligned with each subtotal", () => {
  const items = ["Work", "Study", "Reading"].flatMap((name) => [
    block(name, 540, 563),
    block(name, 570, null),
    block(name, 610, 630),
  ]);
  const time = plannerTime(items, day, day);
  assert.equal(time.scheduled, 43);
  assert.equal(time.inferred, 40);
  for (const source of ["scheduled", "inferred", "minutes"] as const) {
    assert.equal(
      time.categories.reduce((sum, row) => sum + row[source], 0),
      time[source],
    );
    assert.ok(time.categories.every((row) => Number.isInteger(row[source])));
  }
});

test("each materialized occurrence counts once on its current planner date", () => {
  const plan = saveRepeat([], [], block("Study", 540, 570), {
    frequency: "daily",
    interval: 1,
    missed: "expire",
  });
  const moved = plan.items.map((item) =>
    item.date === day ? { ...item, date: addDays(day, -1) } : item,
  );
  const items = materialize(moved, plan.series, day);
  assert.equal(plannerTime(items, day, day).minutes, 0);
  assert.equal(plannerTime(items, day, sunday).minutes, 6 * 30);
});
