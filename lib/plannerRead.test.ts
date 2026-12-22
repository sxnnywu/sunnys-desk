import assert from "node:assert/strict";
import test from "node:test";
import { dayPlan, weekBrief } from "../server/planningTools.ts";
import { DEMO_CLOCK } from "./clock.ts";
import { validDesk } from "./deskFormat.ts";
import { NOW, seed, TODAY, type Item } from "./planner.ts";
import {
  findOpenWindows,
  getDay,
  isPlannerDate,
  plannerSummary,
  readDay,
} from "./plannerRead.ts";
import { saveRepeat } from "./recurrence.ts";

const monday = new Date("2027-03-01T21:20:00Z");
const workspace = (items: Item[] = []) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { favorites: [], categories: [], look: { theme: "timeline" } },
  data: { items, logs: [], series: [], boundaries: [] },
});
const block: Item = {
  id: "notion-private-reference",
  title: "Plan presentation",
  category: "Design",
  date: TODAY,
  kind: "task",
  start: 960,
  end: null,
};
const flight: Item = {
  ...block,
  title: "Flight",
  kind: "event",
  start: 1380,
  end: 1560,
};

test("only fixed events shorter than a day may extend beyond midnight", () => {
  for (const item of [
    block,
    { ...flight, end: 1440 },
    { ...flight, start: 0, end: 1440 },
    flight,
    { ...flight, end: 1380 + 1439 },
  ])
    assert.ok(validDesk(JSON.parse(JSON.stringify(workspace([item])))));
  for (const invalid of [
    { kind: "task" },
    { kind: "flex" },
    { kind: "routine" },
    { start: null },
    { start: 1440 },
    { end: 1440.5 },
    { end: 1380 + 1440 },
    { end: 2880 },
  ])
    assert.equal(
      validDesk(workspace([{ ...flight, ...invalid } as Item])),
      false,
    );
});

test("a flight reads as one dated event on both days with day-local conflicts and status", () => {
  const desk = workspace([flight]);
  const arrival = "2027-03-02";
  const before = new Date("2027-03-02T04:30:00Z");
  const after = new Date("2027-03-02T06:30:00Z");
  const first = getDay(desk, TODAY, before);
  const second = getDay(desk, arrival, after);
  const id = first.items.find((item) => item.kind === "event")!.id;
  for (const day of [first, second]) {
    const event = day.items.find((item) => item.id === id)!;
    assert.equal(event.startDate, TODAY);
    assert.equal(event.endDate, arrival);
    assert.equal(event.start, "23:00");
    assert.equal(event.end, "02:00");
    assert.ok(day.currentIds.includes(id));
    assert.ok(
      event.conflictIds?.some((other) =>
        day.items.some((i) => i.id === other && i.kind === "routine"),
      ),
    );
  }
  assert.ok(!getDay(desk, TODAY, after).currentIds.includes(id));
  assert.ok(!getDay(desk, arrival, before).nextIds.includes(id));
  const record = { document: desk, version: "1" };
  const plan = dayPlan(record, { date: TODAY }, monday);
  assert.equal(plan.fixed.find((item) => item.id === id)?.end, "02:00");
  const week = weekBrief(record, TODAY, monday);
  assert.equal(
    week.days[1].conflicts.find((c) => c.titles.includes("Flight"))?.start,
    "00:00",
  );
  const carry = readDay(desk, arrival, after).items.find(
    (item) => item.id === flight.id,
  )!;
  assert.equal(validDesk(workspace([carry])), false);
  assert.deepEqual(desk.data.items, [flight]);
});

test("weekly MCP totals compare the previous week without revealing item titles", () => {
  const desk = workspace([
    { ...block, date: "2027-02-28", end: 990 },
    { ...block, id: "today", date: "2027-03-01", end: 1020 },
    { ...block, id: "sunday", date: "2027-03-07", end: 1005 },
    { ...block, id: "later", date: "2027-03-08", end: 1040 },
  ]);
  const summary = plannerSummary(desk, "2027-03-04", monday);
  assert.equal(summary.previousWeekMinutes, 30);
  assert.equal(summary.plannedMinutes, 105);
  assert.deepEqual(
    summary.days.map((d) => d.minutes),
    [60, 0, 0, 0, 0, 0, 45],
  );
  assert.deepEqual(summary.categories, [{ category: "Design", minutes: 105 }]);
  assert.equal(JSON.stringify(summary).includes(block.title), false);
});

test("the example day has 2h 45m unclaimed, but no 61-minute opening", () => {
  const desk = workspace(seed.filter((item) => item.kind !== "routine"));
  const { items, currentIds, nextIds, ...summary } = getDay(
    desk,
    undefined,
    monday,
  );
  assert.equal(summary.asOf, "2027-03-01T16:20");
  assert.equal(summary.date, TODAY);
  assert.equal(summary.openMinutes, 210);
  assert.equal(summary.committedMinutes, 190);
  assert.equal(summary.reservedMinutes, 45);
  assert.equal(summary.unclaimedMinutes, 165);
  assert.equal(summary.largestGapMinutes, 60);
  assert.equal(summary.uncertain, false);
  assert.deepEqual(
    summary.windows.map((gap) => gap.minutes),
    [30, 60, 60, 60],
  );
  assert.deepEqual(currentIds, [
    items.find((item) => item.title === "Draft LinkedIn post")?.id,
  ]);
  assert.deepEqual(nextIds, [
    items.find((item) => item.title === "Oro call")?.id,
  ]);
  assert.deepEqual(findOpenWindows(desk, TODAY, 60, monday), {
    ...summary,
    windows: summary.windows.slice(1),
  });
  assert.deepEqual(findOpenWindows(desk, TODAY, 61, monday).windows, []);
});

test("reservations release the placed portion and flag standalone reading inside wind-down", () => {
  function place(start: number, end: number) {
    const desk = workspace(
      seed.map((item) =>
        item.id === "reading" ? { ...item, start, end } : item,
      ),
    );
    return getDay(desk, TODAY, monday);
  }
  const partial = place(990, 1000);
  assert.equal(
    partial.items.find((i) => i.title === "Reading")?.reservedMinutes,
    10,
  );
  assert.equal(partial.reservedMinutes, 35);
  assert.equal(partial.unclaimedMinutes, 165);
  const full = place(990, 1010);
  assert.equal(full.reservedMinutes, 25);
  assert.equal(full.unclaimedMinutes, 165);
  const wind = place(1380, 1400);
  assert.equal(wind.unclaimedMinutes, 185);
  const overlapping = wind.items.filter((i) => i.conflictIds);
  assert.equal(overlapping.length, 2);
  assert.deepEqual(overlapping[0].conflictIds, [overlapping[1].id]);
  assert.deepEqual(overlapping[1].conflictIds, [overlapping[0].id]);
});

test("overlaps, auto ends, ties and unknown duration match the day's plan", () => {
  const desk = workspace([
    block,
    { ...block, id: "overlap", start: 965, end: 1000, kind: "event" },
    { ...block, id: "parallel", start: 965 },
    { ...block, id: "later", start: 1110 },
    { ...block, id: "same-time", start: 1110 },
  ]);
  const result = getDay(desk, TODAY, monday);
  const [first, second, third, fourth, fifth] = result.items.filter(
    (item) => item.kind !== "routine",
  );
  assert.equal(first.end, "16:05");
  assert.equal(first.endInferred, true);
  assert.equal(second.end, "16:40");
  assert.equal(second.endInferred, false);
  assert.equal(third.end, "18:30");
  assert.deepEqual(second.conflictIds, [third.id]);
  assert.deepEqual(result.currentIds, [second.id, third.id]);
  assert.deepEqual(result.nextIds, [fourth.id, fifth.id]);
  assert.equal(result.committedMinutes, 130);
  assert.equal(fourth.end, null);
  assert.equal(result.uncertain, true);
  assert.ok(result.openEndedStarts.includes("18:30"));
});

test("only requested planner fields leave the workspace, and availability has no names", () => {
  const imported = {
    ...block,
    inProgress: true,
    due: "2027-03-04",
    companion: "private-companion",
    source: {
      id: "private-reference",
      url: "https://www.notion.so/private-link",
      category: "private-label",
      start: "private-date",
      end: null,
      notes: "private-note",
      status: "private-status",
    },
  };
  const desk = {
    ...workspace(),
    data: {
      ...workspace([
        imported,
        {
          ...block,
          date: "2027-03-02",
          title: "private-other-day",
          id: "other",
        },
      ]).data,
      logs: [{ title: "private-meal" }],
    },
    extras: {
      money: { entries: [{ label: "private-expense" }] },
      shelf: [
        {
          id: "private-id",
          title: "private-book",
          kind: "Book",
          status: "Saved",
        },
      ],
    },
  };
  const original = structuredClone(desk);
  const day = getDay(desk, TODAY, monday);
  const row = day.items.find((item) => item.kind === "task")!;
  assert.equal(row.title, block.title);
  assert.equal(row.category, block.category);
  assert.equal(row.due, "2027-03-04");
  assert.equal(row.status, "in_progress");
  assert.doesNotMatch(
    JSON.stringify(day),
    /private-|notion|companion|logs|extras|source/i,
  );
  assert.doesNotMatch(
    JSON.stringify(findOpenWindows(desk, TODAY, 1, monday)),
    /Plan presentation|Design|private-|title|category|routine/,
  );
  assert.deepEqual(desk, original);
  imported.title = "Revised presentation";
  assert.equal(
    getDay(desk, TODAY, monday).items.find((item) => item.kind === "task")?.id,
    row.id,
  );
});

test("unvisited repeats, skips and routine exceptions are evaluated without saving them", () => {
  const date = "2027-04-05";
  const repeat = saveRepeat(
    [],
    [],
    { ...block, due: "2027-03-03", start: 600, end: 645 },
    {
      frequency: "weekly",
      interval: 1,
      days: [0],
      missed: "expire",
    },
  );
  const desk = {
    ...workspace(),
    data: {
      ...workspace().data,
      ...repeat,
      boundaries: [{ date, wake: 480, wind: 1320 }],
    },
  };
  const original = structuredClone(desk);
  const future = getDay(desk, date, monday);
  assert.deepEqual(future.windows, [
    { start: "09:00", end: "10:00", minutes: 60 },
    { start: "10:45", end: "22:00", minutes: 675 },
  ]);
  assert.equal(
    future.items.find((item) => item.kind === "task")?.due,
    "2027-04-07",
  );
  assert.equal(future.items.at(-1)?.end, "24:00");
  assert.deepEqual(desk, original);
  repeat.series[0].skipped.push(date);
  assert.deepEqual(findOpenWindows(desk, date, 1, monday).windows, [
    { start: "09:00", end: "22:00", minutes: 780 },
  ]);
});

test("Toronto time per call, independent of the global demo clock", () => {
  const summer = new Date("2028-06-30T23:45:00Z");
  const first = getDay(workspace(), undefined, summer);
  assert.equal(first.timeZone, "America/Toronto");
  assert.equal(first.asOf, "2028-06-30T19:45");
  assert.equal(first.unclaimedMinutes, 195);
  const late = new Date("2028-07-01T03:10:00Z");
  assert.equal(getDay(workspace(), undefined, late).date, "2028-06-30");
  assert.deepEqual(findOpenWindows(workspace(), TODAY, 1, late).windows, []);
  assert.deepEqual({ today: TODAY, now: NOW }, DEMO_CLOCK);
});

test("invalid dates, bad durations and broken workspace records fail closed", () => {
  assert.equal(isPlannerDate("2028-02-29"), true);
  for (const date of [
    "2027-02-29",
    "2027-04-31",
    "2027-1-15",
    "",
    "2101-01-01",
  ]) {
    assert.equal(isPlannerDate(date), false);
    assert.throws(() => getDay(workspace(), date), RangeError);
  }
  for (const n of [0, -1, 1.5, 1441, NaN]) {
    assert.throws(() => findOpenWindows(workspace(), TODAY, n), RangeError);
  }
  assert.throws(() => getDay(null), /Planner unavailable/);
  const desk = workspace([block]);
  const data = {
    ...desk.data,
    boundaries: [{ date: TODAY, wake: 450, wind: { note: "private" } }],
  };
  assert.throws(() => getDay({ ...desk, data }, TODAY), /Planner unavailable/);
});
