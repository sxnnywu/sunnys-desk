import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_CLOCK } from "./clock.ts";
import { validDesk } from "./deskFormat.ts";
import {
  occurrences,
  periodFor,
  summarize,
  validRoutine,
  type Routine,
  type RoutineData,
} from "./flexible.ts";
import { addDays, capacity, dayItems, type Item } from "./planner.ts";
import { getDay, plannerSummary } from "./plannerRead.ts";
import { itemsOn } from "./recurrence.ts";
import {
  prepareRoutine,
  updateRoutineBlock,
  type RoutineAction,
} from "./routineChanges.ts";
import { suggestAroundRoutines } from "./routinePlan.ts";

const date = DEMO_CLOCK.today;
const next = addDays(date, 1);
const clock = { today: date, now: 480 };
const reading: Routine = {
  id: "reading",
  title: "Reading",
  since: date,
  category: "Learning",
  period: "daily",
  minutes: 30,
  time: 480,
  count: 1,
  carry: false,
  priority: "normal",
  strategy: "flexible",
};
const data = (...routines: Routine[]): RoutineData => ({
  items: [],
  boundaries: [],
  series: [],
  routines,
});
const desk = (d: RoutineData) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { categories: [], favorites: [], look: { theme: "timeline" } },
  data: { ...d, logs: [] },
});
const rows = (d: RoutineData, at = clock) => occurrences(d, date, date, at);
const apply = (d: RoutineData, c: RoutineAction, at = clock) =>
  prepareRoutine(d, c, at, "action").data;
const id = rows(data(reading))[0].id;
const place = (d: RoutineData) =>
  apply(d, { action: "move", id, date, start: 480, end: 510 });

test("old desks stay empty and definitions validate subtype quotas and local calendar dates", () => {
  assert.equal(validDesk(desk(data())), true);
  assert.deepEqual(rows(data()), []);
  assert.equal(validRoutine({ ...reading, since: "2027-02-29" }), false);
  assert.equal(
    validRoutine({ ...reading, count: 3, subtypes: [{ name: "A", count: 2 }] }),
    false,
  );
  assert.equal(
    validRoutine({
      ...reading,
      sequence: ["B"],
      subtypes: [{ name: "A", count: 1 }],
    }),
    false,
  );
  assert.equal(
    validRoutine({
      ...reading,
      days: [0, 6],
      time: 0,
      minimum: 5,
      preferred: 40,
    }),
    true,
  );
  assert.equal(validRoutine({ ...reading, minimum: 40 }), false);
  assert.equal(validRoutine({ ...reading, preferred: 20 }), false);
  assert.equal(validRoutine({ ...reading, days: [0, 7] }), false);
  assert.equal(
    validDesk(desk({ ...data(reading), routineRecords: [{ id: "unknown" }] })),
    false,
  );
  const planned = place(data(reading));
  assert.equal(
    validDesk(
      desk({
        ...planned,
        items: [...planned.items, { ...planned.items[0], id: "copy" }],
      }),
    ),
    false,
  );
  assert.equal(
    validDesk(
      desk({ ...planned, items: [{ ...planned.items[0], date: next }] }),
    ),
    false,
  );
  assert.equal(
    validDesk(
      desk({
        ...planned,
        routineRecords: [{ id, completed: date + "T10:00" }],
      }),
    ),
    false,
  );
});

test("weekly and monthly obligations stay stable inside partial periods and reset on calendar boundaries", () => {
  const plan = data({
    ...reading,
    since: "2028-02-28",
    period: "monthly",
    count: 2,
  });
  const month = occurrences(plan, "2028-02-01", "2028-03-03", clock);
  assert.equal(month.length, 4);
  assert.deepEqual(
    [month[0].first, month[0].last],
    ["2028-02-28", "2028-02-29"],
  );
  assert.deepEqual(
    [month[2].first, month[2].last],
    ["2028-03-01", "2028-03-31"],
  );
  assert.equal(
    month[0].id,
    occurrences(plan, "2028-02-29", "2028-02-29", clock)[0].id,
  );
  assert.deepEqual(periodFor("weekly", "2028-01-01"), {
    first: "2027-12-27",
    last: "2028-01-02",
  });
  const week = data({ ...reading, period: "weekly", count: 5 });
  const done = apply(week, { action: "complete", id });
  const later = { today: addDays(date, 7), now: 480 };
  assert.equal(summarize(rows(done, later)).expired, 4);
  assert.equal(summarize(rows(done, later)).completed, 1);
  assert.equal(
    summarize(occurrences(done, later.today, later.today, later)).outstanding,
    5,
  );
});

test("a retroactive entry retains the journal date, actual date and a separate obligation today", () => {
  const journal = data({ ...reading, carry: true });
  const tomorrow = { today: next, now: 570 };
  assert.equal(rows(journal, tomorrow)[0].status, "missed");
  const catchup = apply(
    journal,
    { action: "plan", date: next, occurrenceId: id },
    tomorrow,
  );
  assert.equal(rows(catchup, tomorrow)[0].block?.date, next);
  const done = apply(catchup, { action: "complete", id }, tomorrow);
  const all = occurrences(done, date, next, tomorrow);
  assert.equal(all[0].first, date);
  assert.equal(all[0].completed, next + "T09:30");
  assert.equal(all[0].block?.completed, all[0].completed);
  assert.equal(all[1].status, "unscheduled");
  assert.equal(summarize(all).unallocatedMinutes, 30);
  assert.equal(rows(data(reading), tomorrow)[0].status, "expired");
  assert.equal(validDesk(desk(done)), true);
});

test("elapsed sessions need explicit completion, and reopening, missing, skipping and removing stay distinct", () => {
  const later = { today: date, now: 511 };
  const planned = place(data(reading));
  assert.equal(rows(planned)[0].status, "in_progress");
  assert.equal(rows(planned, later)[0].status, "missed");
  const done = apply(planned, { action: "complete", id }, later);
  assert.equal(summarize(rows(done, later)).missed, 0);
  assert.throws(
    () =>
      apply(done, { action: "move", id, date, start: 570, end: 600 }, later),
    /Reopen/,
  );
  assert.throws(
    () => updateRoutineBlock(done, { ...done.items[0], start: 490 }, later),
    /Reopen/,
  );
  assert.throws(
    () => apply(done, { action: "unschedule", id }, later),
    /Reopen/,
  );
  const reopened = apply(done, { action: "reopen", id }, later);
  const missed = apply(reopened, { action: "miss", id }, later);
  assert.equal(missed.items.length, 0);
  const moved = apply(
    missed,
    { action: "move", id, date, start: 600, end: 630 },
    later,
  );
  const summary = summarize(rows(moved, later));
  assert.equal(summary.missed, 1);
  assert.equal(summary.rescheduled, 1);
  assert.equal(summary.outstanding, 0);
  assert.equal(summary.scheduledMinutes, 30);
  const removed = apply(moved, { action: "unschedule", id }, later);
  assert.equal(rows(removed, later)[0].id, id);
  assert.equal(summarize(rows(removed, later)).outstanding, 1);
  const skipped = apply(removed, { action: "skip", id }, later);
  assert.equal(summarize(rows(skipped, later)).remainingMinutes, 0);
  assert.equal(rows(skipped, later)[0].status, "skipped");
});

test("daily reservations, planned blocks and routine-aware focus suggestions never debit twice", () => {
  const base = data(reading);
  const project = (d: RoutineData) => dayItems(itemsOn(d, date, clock), date);
  const free = (d: RoutineData) => capacity(project(d), date, clock);
  const placed = place(base);
  assert.equal(free(base).reserved, 30);
  assert.equal(free(placed).reserved, 0);
  assert.equal(free(placed).committed, 30);
  assert.equal(free(base).free, free(placed).free);
  const result = suggestAroundRoutines(base, project(base), date, clock, {
    intent: "focus",
    minutes: 60,
  });
  assert.equal(result.plan.focus?.start, 510);
  assert.equal(base.items.length, 0);
  assert.equal(result.draft.moves.length, 7);
  const instant = new Date("2027-03-01T13:00:00Z");
  assert.equal(getDay(desk(base), date, instant).reservedMinutes, 30);
  assert.equal(getDay(desk(placed), date, instant).reservedMinutes, 0);
  const linked = getDay(desk(placed), date, instant).items.find(
    (i) => i.routineOccurrenceId,
  );
  assert.equal(linked?.status, "in_progress");
  assert.notEqual(linked?.routineOccurrenceId, id);
});

test("two complete, two scheduled and one unplaced report six hours left, including four on the calendar", () => {
  const week = data({ ...reading, count: 5, period: "weekly", minutes: 120 });
  const keys = rows(week).map((o) => o.id);
  let d = apply(week, { action: "complete", id: keys[0] });
  d = apply(d, { action: "complete", id: keys[1] });
  for (const i of [2, 3])
    d = apply(d, {
      action: "move",
      id: keys[i],
      date: addDays(date, i),
      start: 600,
      end: 720,
    });
  const stats = summarize(rows(d));
  assert.equal(stats.completed, 2);
  assert.equal(stats.scheduled, 2);
  assert.equal(stats.unallocatedMinutes, 120);
  assert.equal(stats.scheduledMinutes, 240);
  assert.equal(stats.remainingMinutes, 360);
  assert.equal(
    plannerSummary(desk(d), date, new Date("2027-03-01T14:00:00Z"))
      .routineCommitments?.remainingMinutes,
    360,
  );
  assert.equal(summarize(rows(week)).unallocatedMinutes, 600);
});

test("moving or removing a routine preserves another block’s inferred end, and manual placement respects fixed time", () => {
  const earlier: Item = {
    id: "earlier",
    kind: "task",
    date,
    category: "General",
    start: 480,
    end: null,
    title: "Earlier",
  };
  const fixed: Item = {
    ...earlier,
    id: "fixed",
    kind: "event",
    start: 700,
    end: 785,
  };
  const existing: Item = { ...earlier, id: "link", start: 540, end: 600 };
  const d = { ...data(reading), items: [earlier, existing, fixed] };
  const linked = apply(d, { action: "adopt", id, itemId: existing.id });
  assert.equal(linked.items.length, d.items.length);
  assert.throws(
    () => apply(linked, { action: "move", id, date, start: 690, end: 720 }),
    /occupied/,
  );
  assert.throws(
    () =>
      apply(linked, { action: "move", id, date: next, start: 500, end: 560 }),
    /period/,
  );
  const moved = apply(linked, {
    action: "move",
    id,
    date,
    start: 610,
    end: 670,
  });
  assert.equal(moved.items.find((i) => i.id === earlier.id)?.end, 540);
  const removed = apply(linked, { action: "unschedule", id });
  assert.equal(removed.items.find((i) => i.id === earlier.id)?.end, 540);
  assert.equal(
    removed.items.find((i) => i.id === fixed.id),
    fixed,
  );
  assert.equal(earlier.end, null);
});
