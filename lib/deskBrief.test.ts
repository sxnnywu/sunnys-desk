import test from "node:test";
import assert from "node:assert/strict";
import {
  briefDay,
  briefWeek,
  moveDay,
  shelfFit,
  type BriefData,
} from "./deskBrief.ts";
import { DEMO_CLOCK as clock } from "./clock.ts";
import { addDays, capacity, seed, type Item } from "./planner.ts";
import { suggestDay } from "./deskSuggestions.ts";
const date = clock.today;
const row: Item = {
  id: "walk",
  title: "Evening walk",
  kind: "task",
  category: "Health",
  date,
  start: 18 * 60,
  end: 19 * 60,
};
const source = (...items: Item[]): BriefData => ({
  items,
  series: [],
  boundaries: [],
});

test("moving other tasks on arrival day preserves the overnight event", () => {
  const flight: Item = {
    ...row,
    id: "flight",
    date: addDays(date, -1),
    kind: "event",
    start: 1380,
    end: 1560,
  };
  const move = (start: number) =>
    moveDay([flight, row], date, [{ id: row.id, start, end: start + 30 }]);
  assert.equal(move(90), undefined);
  assert.equal(move(120)?.[0], flight);
  assert.deepEqual(briefDay(source(flight), flight.date, clock).current, []);
});

test("personal briefing counts planned weekly work and puts inbox deadlines first", () => {
  const desk: BriefData = {
    ...source({ ...row, targetId: "goal" }),
    inbox: [
      {
        id: "early",
        title: "Return form",
        kind: "task",
        category: "General",
        due: date,
      },
      {
        id: "later",
        title: "Send letter",
        kind: "task",
        category: "General",
        due: addDays(date, 1),
      },
    ],
    weekly: [
      { id: "goal", title: "Walk", count: 3, category: "Health", since: date },
    ],
  };
  const day = briefDay(desk, date, clock);
  assert.equal(day.goals[0].left, 2);
  assert.deepEqual(
    day.waiting.map((t) => t.id),
    ["early"],
  );
  assert.deepEqual(
    briefWeek(desk, date, clock).map((d) => d.due),
    [1, 1, 0, 0, 0, 0, 0],
  );
  assert.equal(briefDay(desk, addDays(date, 7), clock).goals[0].left, 3);
});
test("a podcast fits the remaining walk, without making a second block", () => {
  const walk = { ...row, start: 960, end: 1000 };
  const brief = briefDay(source(walk), date, clock);
  const podcast = {
    id: "show",
    title: "An episode",
    category: "Podcasts" as const,
    status: "In progress" as const,
    tags: [],
  };
  assert.equal(shelfFit([podcast], brief)?.walk?.id, walk.id);
  assert.equal(
    shelfFit([{ ...podcast, status: "Archived" }], brief),
    undefined,
  );
  assert.equal(shelfFit([{ ...podcast, status: "Dropped" }], brief), undefined);
  assert.equal(
    shelfFit(
      [podcast],
      briefDay(source({ ...walk, shelfId: podcast.id }), date, clock),
    ),
    undefined,
  );
  assert.equal(brief.day.filter((i) => i.kind !== "routine").length, 1);
});
test("open-ended work caps a suggestion even if the task has been checked off", () => {
  const brief = briefDay(
    source({ ...row, end: null, completed: "done" }),
    date,
    clock,
  );
  assert.equal(brief.longest, 100);
  assert.equal(brief.open, 100);
  assert.equal(
    shelfFit(
      [
        {
          id: "s",
          title: "An article",
          category: "Articles",
          tags: [],
          status: "Saved",
        },
      ],
      brief,
    ),
    undefined,
  );
});
test("manual choices cannot break other moves or change a fixed or automatic block", () => {
  const first = { ...row, id: "1", start: 1000, end: 1020 };
  const second = { ...row, id: "2", start: 1020, end: 1040 };
  const shift = { id: first.id, start: 1020, end: 1040 };
  assert.equal(moveDay([first, second], date, [shift]), undefined);
  assert.equal(
    moveDay([{ ...first, kind: "event" }], date, [shift]),
    undefined,
  );
  assert.equal(moveDay([first], date, [shift, shift]), undefined);
  assert.equal(
    moveDay([{ ...first, end: null }, second], date, [
      { id: "2", start: 1090, end: 1120 },
    ]),
    undefined,
  );
  const plan = suggestDay(seed, date, clock, { intent: "plan", minutes: 25 });
  const changed = moveDay(seed, date, plan.moves.slice(0, 1))!;
  const room = capacity(changed, date, clock);
  assert.equal(room.reserved, 25);
  assert.equal(room.free, 165);
  assert.equal(seed.find((i) => i.id === "reading")!.start, null);
});
