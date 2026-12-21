import assert from "node:assert/strict";
import test from "node:test";
import { calendarBlocks, displayEnd } from "./calendarBlocks.ts";
import { conflicts, type Item } from "./planner.ts";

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
