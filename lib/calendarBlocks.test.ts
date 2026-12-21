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

test("a preview yields to the next start without reserving time", () => {
  const day = [event("a", 547), event("b", 590), event("c", 660, 760)];
  const blocks = calendarBlocks(day, 480);
  assert.deepEqual(
    blocks.map(({ start, end, width }) => [start, end, width]),
    [
      [547, 590, 100],
      [590, 650, 100],
      [660, 760, 100],
    ],
  );
  assert.equal(day[0].end, null);
  assert.equal(day[1].end, null);
  assert.equal(conflicts(day, event("other", 555, 570)).length, 0);
});

test("very close starts use parallel columns and leave explicit ends alone", () => {
  const day = [
    event("a", 480, 590),
    event("b", 500),
    event("c", 510),
    event("d", 600),
  ];
  const blocks = calendarBlocks(day, 480);
  assert.equal(blocks[0].end, 590);
  for (const [index, block] of blocks.slice(0, 3).entries()) {
    assert.equal(block.left, (100 / 3) * index);
    assert.equal(block.width, 100 / 3);
  }
  assert.equal(blocks[3].width, 100);
  assert.equal(blocks[3].left, 0);
});

test("drag previews skip their previous position and stop at midnight", () => {
  const old = event("drag", 650);
  const otherDay = { ...event("b", 635), date: "2027-01-16" };
  assert.equal(displayEnd({ ...old, start: 600 }, [old, otherDay]), 660);
  assert.equal(displayEnd(event("late", 1435), []), 1440);
  assert.equal(
    displayEnd({ ...event("estimated", 500), minutes: 45 }, []),
    545,
  );
});
