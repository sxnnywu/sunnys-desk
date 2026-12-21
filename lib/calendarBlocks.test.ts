import assert from "node:assert/strict";
import test from "node:test";
import { calendarBlocks, displayEnd } from "./calendarBlocks.ts";
import {
  addDays,
  conflicts,
  dayItems,
  timeRange,
  type Item,
} from "./planner.ts";
import { plannerWeek } from "./weeklyInsights.ts";

function event(id: string, start: number, end: number | null = null): Item {
  return {
    id,
    title: id,
    kind: "task",
    category: "Work",
    date: "2027-01-15",
    start,
    end,
  };
}

test("one Sunday flight occupies both days without leaking into the next week twice", () => {
  const flight: Item = {
    ...event("flight", 1380, 1560),
    kind: "event",
    date: "2027-01-31",
  };
  const monday = addDays(flight.date, 1);
  const [departure] = calendarBlocks(dayItems([flight], flight.date), 0);
  const [arrival] = calendarBlocks(dayItems([flight], monday), 0);
  assert.equal(departure.item, flight);
  assert.equal(departure.end, 1440);
  assert.equal(arrival.item.continuationOf, flight);
  assert.deepEqual([arrival.start, arrival.end], [0, 120]);
  assert.equal(timeRange(flight, []), "11:00 PM – 2:00 AM (+1 day)");
  assert.equal(plannerWeek([flight], flight.date).minutes, 60);
  assert.equal(plannerWeek([flight], monday).minutes, 120);
  assert.deepEqual(dayItems([{ ...flight, end: 1440 }], monday), []);
  assert.deepEqual(dayItems([flight], addDays(monday, 1)), []);

  const pickup = { ...event("pickup", 90, 135), date: monday };
  const later = { ...event("later", 120, 135), date: monday };
  const early = { ...event("early", 1360, 1390), date: flight.date };
  const items = [flight, early, pickup, later];
  assert.deepEqual(conflicts(items, flight), [early, pickup]);
  assert.deepEqual(
    conflicts(items, pickup)
      .map((i) => i.id)
      .sort(),
    ["flight", "later"],
  );
  assert.deepEqual(conflicts([flight, arrival.item], flight), []);
  assert.equal(plannerWeek([flight, pickup], monday).minutes, 135);
});

test("inferred spans fill the entire gap to the next start", () => {
  const day = [event("a", 547), event("b", 590), event("c", 660, 760)];
  const blocks = calendarBlocks(day, 480);
  assert.deepEqual(
    blocks.map(({ start, end, width }) => [start, end, width]),
    [
      [547, 590, 100],
      [590, 660, 100],
      [660, 760, 100],
    ],
  );
  assert.equal(day[0].end, null);
  assert.equal(day[1].end, null);
  assert.equal(
    blocks.some((b) => b.open),
    false,
  );
  assert.equal(conflicts(day, event("other", 555, 570)).length, 0);
});

test("short inferred spans end exactly on time and only overlaps share columns", () => {
  const day = [
    event("a", 480, 590),
    event("b", 500),
    event("c", 510),
    event("d", 600),
  ];
  const blocks = calendarBlocks(day, 480);
  assert.deepEqual(
    blocks.map(({ end, left, width, open }) => [end, left, width, open]),
    [
      [590, 0, 50, false],
      [510, 50, 50, false],
      [600, 50, 50, false],
      [615, 0, 100, true],
    ],
  );
});

test("calendar filtering and clipping do not change the next start", () => {
  const day = [event("before", 400), event("hidden", 500), event("last", 800)];
  const [block] = calendarBlocks([day[0]], 480, day);
  assert.equal(block.start, 480);
  assert.equal(block.end, 500);
  assert.equal(block.open, false);
});

test("drag previews skip their previous position and stop at midnight", () => {
  const old = event("drag", 650);
  const otherDay = { ...event("b", 635), date: "2027-01-16" };
  const moved = { ...old, start: 600 };
  assert.equal(displayEnd(moved, [old, otherDay, event("next", 760)]), 760);
  assert.equal(displayEnd(moved, [old, otherDay]), 615);
  assert.equal(displayEnd(event("late", 1435), []), 1440);
  assert.equal(
    displayEnd({ ...event("estimated", 500), minutes: 45 }, []),
    515,
  );
});
