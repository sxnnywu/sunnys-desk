import assert from "node:assert/strict";
import test from "node:test";
import { addDays, dayItems, TODAY, type Item } from "./planner.ts";
import {
  changeRepeat,
  fillCatchUp,
  isExpired,
  isPaused,
  materialize,
  nextDates,
  pausedItems,
  repeatFor,
  repeatProblem,
  saveRepeat,
  seriesProblem,
  type RepeatRule,
} from "./recurrence.ts";

const monday: Item = {
  id: "journal",
  title: "Journal",
  kind: "task",
  category: "Personal",
  date: TODAY,
  start: null,
  end: null,
};
const daily: RepeatRule = {
  frequency: "daily",
  interval: 1,
  missed: "catch-up",
};
const day = (offset: number) => addDays(TODAY, offset);
const create = (rule = daily) => saveRepeat([], [], monday, rule);

test("a repeat continues into Monday even when the previous week was never opened", () => {
  const event: Item = { ...monday, kind: "event", start: 1380, end: 1560 };
  const plan = saveRepeat([], [], event, { ...daily, missed: "expire" });
  const week = materialize(plan.items, plan.series, day(21));
  const [arrival, departure] = dayItems(week, day(21));
  assert.equal(arrival.continuationOf?.occurrence, day(20));
  assert.equal(departure.occurrence, day(21));
  assert.equal(materialize(week, plan.series, day(21)), week);
  assert.ok(week.every((i) => !i.continuationOf));
});

test("past checklists need no visits to intermediate weeks, and exceptions stay unique", () => {
  const start = { ...monday, date: day(-25) };
  const plan = saveRepeat([], [], start, daily);
  const skipped = changeRepeat(plan.items, plan.series, plan.items[1], "skip");
  const moved = saveRepeat(skipped.items, skipped.series, {
    ...skipped.items[0],
    date: day(4),
  });
  const all = fillCatchUp(moved.items, moved.series);
  assert.equal(all.filter((i) => i.date < TODAY).length, 23);
  assert.equal(all.find((i) => i.date === day(-11))?.title, "Journal");
  assert.equal(all.filter((i) => i.occurrence === start.date).length, 1);
  assert.equal(fillCatchUp(all, moved.series), all);
  const expire = saveRepeat([], [], start, { ...daily, missed: "expire" });
  assert.equal(fillCatchUp(expire.items, expire.series), expire.items);
});
type Plan = ReturnType<typeof create>;
function row(plan: Plan, offset: number) {
  const matches = plan.items.filter((i) => i.occurrence === day(offset));
  assert.equal(matches.length, 1, "Expected one item for " + day(offset));
  return matches[0];
}
function dates(plan: Plan, date = TODAY) {
  const items = materialize(plan.items, plan.series, date);
  assert.equal(
    new Set(items.map((i) => i.id)).size,
    items.length,
    "Unique IDs",
  );
  return items.map((i) => i.date).sort();
}

test("fresh checklists keep independent deadline offsets and never inherit completion", () => {
  const draft = { ...monday, completed: TODAY + "T13:00", due: day(2) };
  const plan = saveRepeat([], [], draft, daily);
  assert.equal(row(plan, 0).completed, draft.completed);
  assert.equal(row(plan, 1).completed, undefined);
  assert.equal(row(plan, 1).due, day(3));
  assert.equal(row(plan, 1).start, null);
  assert.equal(row(plan, 1).missed, "catch-up");
  assert.equal(repeatFor(plan.series, row(plan, 4)), daily);
  assert.equal(materialize(plan.items, plan.series, day(6)), plan.items);
  assert.equal(dates(plan, day(11)).length, 14);
  assert.equal(plan.items.length, 7);
});

test("repeating an imported start-only task keeps source and progress only on the original", () => {
  const source = {
    id: "fixture",
    url: "https://www.notion.so/fixture",
    start: TODAY + "T17:23:00",
    end: null,
    category: "Personal",
    status: "In progress",
    notes: "Sample note",
  };
  const original = { ...monday, source, start: 1043, inProgress: true };
  const plan = saveRepeat([], [], original, daily);
  assert.deepEqual(row(plan, 0).source, source);
  assert.equal(row(plan, 0).inProgress, true);
  const later = materialize(plan.items, plan.series, day(8));
  for (const item of later.filter((i) => i.id !== original.id)) {
    assert.equal(item.source, undefined);
    assert.equal(item.inProgress, undefined);
    assert.equal(item.start, 1043);
    assert.equal(item.end, null);
  }
});

test("calendar recurrence uses weekdays, multi-day weekly intervals and inclusive endings", () => {
  assert.deepEqual(
    dates(create({ ...daily, frequency: "weekdays" })),
    [0, 1, 2, 3, 4].map(day),
  );
  const rule: RepeatRule = {
    ...daily,
    frequency: "weekly",
    interval: 2,
    days: [0, 2, 4],
    until: day(16),
  };
  assert.deepEqual(nextDates(rule, TODAY, 10), [2, 4, 14, 16].map(day));
  const plan = create(rule);
  assert.deepEqual(dates(plan, day(7)), [0, 2, 4].map(day));
  assert.deepEqual(dates(plan, day(16)), [0, 2, 4, 14, 16].map(day));
  assert.deepEqual(
    dates(create({ ...daily, interval: 3, until: day(3) })),
    [0, 3].map(day),
  );
});

test("month-end clamps to February without drifting, including after editing February", () => {
  const rule: RepeatRule = { ...daily, frequency: "monthly" };
  const jan = "2028-01-31";
  const feb = "2028-02-29";
  assert.deepEqual(nextDates(rule, jan), [feb, "2028-03-31", "2028-04-30"]);
  assert.deepEqual(nextDates({ ...rule, interval: 2 }, jan), [
    "2028-03-31",
    "2028-05-31",
    "2028-07-31",
  ]);
  const plan = saveRepeat([], [], { ...monday, date: jan }, rule);
  const items = materialize(plan.items, plan.series, feb);
  const entry = items.find((i) => i.date === feb)!;
  const split = saveRepeat(
    items,
    plan.series,
    { ...entry, title: "Review" },
    rule,
    "following",
  );
  assert.deepEqual(dates(split, "2028-03-31"), [jan, feb, "2028-03-31"]);
  assert.equal(nextDates(rule, feb, 1, split.series[1], feb)[0], "2028-03-31");
});

test("invalid intervals, weekly days and end dates fail before creating a series", () => {
  for (const rule of [
    { ...daily, interval: 0 },
    { ...daily, interval: 1.5 },
    { ...daily, interval: 100 },
    { ...daily, frequency: "weekly" as const, days: [] },
    { ...daily, until: day(-1) },
    { ...daily, until: "2027-02-29" },
  ]) {
    assert.ok(repeatProblem(rule, TODAY));
    assert.deepEqual(create(rule), { items: [], series: [] });
  }
  assert.deepEqual(nextDates(daily, ""), []);
});

test("expire applies only to incomplete past checklists, catch-up retains the original day", () => {
  const task = row(create({ ...daily, missed: "expire" }), 0);
  assert.equal(isExpired(task), false);
  assert.equal(isExpired(task, day(1)), true);
  assert.equal(isExpired({ ...task, completed: TODAY }, day(1)), false);
  assert.equal(isExpired({ ...task, kind: "event" }, day(1)), false);
  assert.equal(isExpired(row(create(), 0), day(1)), false);
  assert.equal(isExpired(monday, day(1)), false);
});

test("moving the first occurrence and revisiting its week never recreates the old slot", () => {
  const plan = create();
  const move = { ...row(plan, 0), date: day(9), title: "Later", due: day(10) };
  const edited = saveRepeat(plan.items, plan.series, move, daily, "one");
  assert.equal(row(edited, 0).title, "Later");
  assert.equal(row(edited, 1).title, "Journal");
  assert.equal(dates(edited).includes(TODAY), false);
  const skipped = changeRepeat(
    edited.items,
    edited.series,
    row(edited, 0),
    "skip",
  );
  assert.deepEqual(
    dates(skipped).filter((d) => d < day(7)),
    [1, 2, 3, 4, 5, 6].map(day),
  );
  assert.equal(dates(skipped, day(7)).length, 13);
});

test("explicit removal can skip a completed item, even the first occurrence", () => {
  const plan = saveRepeat([], [], { ...monday, completed: TODAY }, daily);
  const removed = changeRepeat(plan.items, plan.series, row(plan, 0), "skip");
  assert.deepEqual(dates(removed), [1, 2, 3, 4, 5, 6].map(day));
});

test("editing following occurrences preserves history, skip, completion, direct edits and exceptions", () => {
  let p = create();
  p = changeRepeat(p.items, p.series, row(p, 2), "skip");
  p = saveRepeat(
    p.items,
    p.series,
    { ...row(p, 3), title: "Guest diary", due: day(4) },
    daily,
    "one",
  );
  const items = p.items.map((i) =>
    i.date === day(4)
      ? { ...i, completed: day(4) }
      : i.date === day(5)
        ? { ...i, start: 600, end: 620 }
        : i,
  );
  const next = saveRepeat(
    items,
    p.series,
    { ...row(p, 1), title: "Write", due: day(3) },
    daily,
    "following",
  );
  assert.equal(row(next, 0).title, "Journal");
  assert.equal(row(next, 1).title, "Write");
  assert.equal(dates(next).includes(day(2)), false);
  assert.equal(row(next, 3).title, "Guest diary");
  assert.equal(row(next, 3).due, day(4));
  assert.equal(row(next, 4).completed, day(4));
  assert.equal(row(next, 4).title, "Journal");
  assert.equal(row(next, 5).start, 600);
  assert.equal(row(next, 6).title, "Write");
  assert.equal(row(next, 6).due, day(8));
  assert.equal(nextDates(daily, day(1), 1, next.series[1], day(1))[0], day(3));
});

test("editing an older segment cannot cross the later split or resurrect its slots", () => {
  const p = create();
  const split = saveRepeat(
    p.items,
    p.series,
    { ...row(p, 4), title: "New" },
    daily,
    "following",
  );
  const changed = saveRepeat(
    split.items,
    split.series,
    { ...row(split, 1), title: "Middle" },
    daily,
    "following",
  );
  assert.equal(dates(changed).length, 7);
  assert.equal(row(changed, 0).title, "Journal");
  assert.equal(row(changed, 3).title, "Middle");
  assert.equal(row(changed, 4).title, "New");
  for (const [source, target] of [
    [1, 4],
    [4, 1],
  ]) {
    const move = { ...row(changed, source), date: day(target) };
    assert.ok(seriesProblem(changed.series, move, "following", changed.items));
    assert.deepEqual(
      saveRepeat(changed.items, changed.series, move, daily, "following"),
      changed,
    );
  }
});

test("a moved series cannot land on a completed or individually changed occurrence", () => {
  let p = create();
  p = saveRepeat(
    p.items,
    p.series,
    { ...row(p, 3), date: day(4), title: "Exception" },
    daily,
  );
  const items = p.items.map((i) =>
    i.date === day(5) ? { ...i, completed: day(5) } : i,
  );
  for (const target of [3, 4, 5]) {
    const moved = { ...row(p, 0), date: day(target) };
    assert.ok(seriesProblem(p.series, moved, "following", items));
    assert.equal(
      saveRepeat(items, p.series, moved, daily, "following").items,
      items,
    );
  }
});

test("pause and resume preserve exceptions and leave missed dates skipped, even after reload", () => {
  let p = create();
  p = saveRepeat(
    p.items,
    p.series,
    { ...row(p, 4), title: "Exception" },
    daily,
  );
  p = changeRepeat(p.items, p.series, row(p, 1), "pause");
  assert.deepEqual(dates(p, day(8)), [0, 1, 4].map(day));
  assert.ok(isPaused(p.series, row(p, 0)));
  assert.equal(pausedItems(p.series).length, 1);
  assert.deepEqual(
    saveRepeat(p.items, p.series, row(p, 4), daily, "following"),
    p,
  );
  p = changeRepeat(p.items, p.series, row(p, 0), "skip");
  const stored: Plan = JSON.parse(JSON.stringify(p));
  const resumed = changeRepeat(
    stored.items,
    stored.series,
    pausedItems(stored.series)[0],
    "resume",
    day(5),
  );
  assert.deepEqual(dates(resumed), [1, 4, 5, 6].map(day));
  assert.equal(pausedItems(resumed.series).length, 0);
  assert.equal(row(resumed, 4).title, "Exception");
  assert.equal(dates(resumed, day(8)).length, 11);
});

test("stopping or deleting following repeats leaves the past and protected history intact", () => {
  const p = create();
  const items = p.items.map((i) =>
    i.date === day(5) ? { ...i, completed: day(5) } : i,
  );
  const stopped = saveRepeat(
    items,
    p.series,
    row(p, 2),
    undefined,
    "following",
  );
  assert.deepEqual(dates(stopped, day(8)), [0, 1, 2, 5].map(day));
  assert.equal(
    stopped.items.find((i) => i.date === day(2))?.seriesId,
    undefined,
  );
  const deleted = changeRepeat(items, p.series, row(p, 2), "delete");
  assert.deepEqual(dates(deleted, day(8)), [0, 1, 5].map(day));
  assert.equal(deleted.items.find((i) => i.date === day(5))?.completed, day(5));
});
