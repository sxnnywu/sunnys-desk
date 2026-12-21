import assert from "node:assert/strict";
import test from "node:test";
import type { PlannerChange } from "./changeTypes.ts";
import { type Item } from "./planner.ts";
import { prepareChanges } from "./plannerChanges.ts";
import { getDay, plannerId } from "./plannerRead.ts";
import { saveRepeat } from "./recurrence.ts";
import { defaultSchedule } from "./schedule.ts";
import { dayPlan } from "../server/planningTools.ts";

const date = "2028-06-30";
const tomorrow = "2028-07-01";
const now = new Date("2028-07-01T03:10:00Z");
const task: Item = {
  id: "notion-private-reference",
  title: "Practice",
  category: "Study",
  kind: "task",
  date,
  start: 600,
  end: 660,
  due: tomorrow,
  source: {
    id: "private-page",
    url: "https://www.notion.so/private-url",
    start: "private-start",
    end: null,
    category: "private-category",
    status: "private-status",
    notes: "private-notes",
  },
};
const id = plannerId(task);
const edit = { action: "edit", date, id } as const;
const add = { action: "add", date, title: "Draft" } as const;
const workspace = (items: Item[] = [task]) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: {
    favorites: [],
    categories: [{ name: "Study", color: "#0055aa" }],
    look: { theme: "timeline" },
  },
  data: { items, logs: [{ title: "private-log" }], series: [], boundaries: [] },
  extras: { money: [{ label: "private-expense" }] },
});

test("adding a task has a stable preview and never writes to the input", () => {
  const desk = workspace();
  const original = structuredClone(desk);
  const changes = [{ ...add, start: "09:15", category: "study" }];
  const result = prepareChanges(desk, changes, now, "first");
  assert.deepEqual(desk, original);
  assert.deepEqual(result.reasons, []);
  const [row] = result.preview;
  assert.equal(row.before, null);
  const added = result.document.data.items[1];
  assert.equal(added.end, null);
  assert.deepEqual(row.after, {
    id: plannerId(added),
    title: "Draft",
    date,
    start: "09:15",
    end: "10:00",
    category: "Study",
    kind: "task",
    automaticEnd: true,
    completed: false,
  });
  assert.deepEqual(
    prepareChanges(desk, changes, new Date(0), "first").preview,
    result.preview,
  );
  assert.notEqual(
    prepareChanges(desk, changes, now, "second").preview[0].after?.id,
    row.after!.id,
  );
  assert.equal(
    prepareChanges(desk, [add]).preview[0].after?.category,
    "General",
  );
});

test("moving keeps explicit duration and deadline separate and omits private fields", () => {
  const desk = workspace();
  const next = prepareChanges(desk, [
    { ...edit, toDate: tomorrow, start: "14:30", title: "Rehearse" },
  ]);
  assert.deepEqual(next.reasons, []);
  assert.deepEqual(next.document, {
    ...desk,
    data: {
      ...desk.data,
      items: [
        { ...task, title: "Rehearse", date: tomorrow, start: 870, end: 930 },
      ],
    },
  });
  const [row] = next.preview;
  assert.equal(row.before?.id, id);
  assert.equal(row.after?.id, id);
  assert.equal(row.after?.end, "15:30");
  assert.equal(row.after?.due, tomorrow);
  assert.doesNotMatch(
    JSON.stringify(next.preview),
    /notion|private|source|logs|extras/i,
  );
  const clear = prepareChanges(next.document, [
    { ...edit, date: tomorrow, start: null, due: null },
  ]);
  assert.equal(clear.preview[0].after!.due, undefined);
  assert.equal(clear.preview[0].after!.end, null);
  assert.equal(clear.preview[0].after!.automaticEnd, false);
});

test("an automatic end remains dynamic and both days’ affected neighbors require review", () => {
  const early = { ...task, id: "early", start: 540, end: null };
  const later = { ...task, id: "later", date: tomorrow, start: 540, end: null };
  const final = { ...task, id: "final", date: tomorrow, start: 780, end: 840 };
  const desk = workspace([early, { ...task, end: null }, later, final]);
  const { preview, reasons, document } = prepareChanges(desk, [
    { ...edit, toDate: tomorrow, start: "11:30" },
  ]);
  assert.match(reasons.join(" "), /automatic end/);
  assert.deepEqual(
    preview.map((p) => [p.before!.end, p.after!.end, !!p.indirect]),
    [
      [null, "13:00", false],
      ["10:00", null, true],
      ["13:00", "11:30", true],
    ],
  );
  assert.equal(document.data.items[1].end, null);
  assert.equal(
    prepareChanges(document, [{ ...edit, date: tomorrow, end: "13:00" }])
      .preview[0].after!.automaticEnd,
    false,
  );
});

test("completion uses Toronto time at application and reopening requires review", () => {
  const desk = workspace([{ ...task, inProgress: true }]);
  const complete = { action: "complete", date, id } as const;
  const result = prepareChanges(desk, [complete], now);
  assert.equal(result.document.data.items[0].completed, date + "T23:10");
  assert.equal(result.document.data.items[0].inProgress, undefined);
  assert.equal(result.preview[0].after?.completed, true);
  assert.deepEqual(result.reasons, []);
  const later = prepareChanges(
    desk,
    [complete],
    new Date("2028-07-01T04:03:00Z"),
  );
  assert.deepEqual(later.preview, result.preview);
  assert.equal(later.document.data.items[0].completed, tomorrow + "T00:03");
  assert.throws(() => prepareChanges(result.document, [complete]), RangeError);
  const reopen = prepareChanges(result.document, [
    { action: "reopen", date, id },
  ]);
  assert.equal(reopen.preview[0].after?.completed, false);
  assert.match(reopen.reasons.join(" "), /reopens/);
});

test("deletion requires review even for one unscheduled task with no conflicts", () => {
  const desk = workspace([{ ...task, start: null, end: null }]);
  const result = prepareChanges(desk, [{ action: "delete", date, id }]);
  assert.deepEqual(result.document.data.items, []);
  assert.match(result.reasons.join(" "), /removes/);
  assert.equal(result.preview[0].before?.id, id);
  assert.equal(result.preview[0].after, null);
  assert.equal(desk.data.items.length, 1);
});

test("an overnight event cannot be overwritten through its next-day projection", () => {
  const flight: Item = { ...task, kind: "event", start: 1380, end: 1560 };
  const desk = workspace([flight]);
  assert.throws(
    () =>
      prepareChanges(
        desk,
        [{ ...edit, date: tomorrow, title: "Changed" }],
        now,
      ),
    /start date/,
  );
  const rename = prepareChanges(desk, [{ ...edit, title: "Flight" }], now);
  assert.equal(rename.document.data.items[0].end, 1560);
  assert.equal(rename.preview[0].after?.end, "02:00");
  const change = prepareChanges(desk, [{ action: "delete", date, id }], now);
  assert.match(change.reasons.join(" "), /fixed event/);
  assert.equal(change.preview[0].before?.end, "02:00");
  assert.deepEqual(change.preview[0].before?.details, ["Ends on " + tomorrow]);
  assert.deepEqual(desk.data.items, [flight]);
});

test("anchored changes review the displayed date but store the original clock exactly once", () => {
  const desk = workspace([]);
  const zone = "America/Los_Angeles";
  const event = prepareChanges(
    desk,
    [
      {
        ...add,
        kind: "event",
        start: "23:30",
        end: "00:30",
        endDate: tomorrow,
        timeMode: "anchored",
        timeZone: zone,
      },
    ],
    now,
  );
  const stored = event.document.data.items[0];
  assert.equal(stored.date, date);
  assert.equal(stored.start, 1410);
  assert.equal(stored.end, 1470);
  assert.equal(stored.timing?.instant, "2028-07-01T06:30:00.000Z");
  assert.equal(event.preview[0].after?.date, tomorrow);
  assert.equal(event.preview[0].after?.start, "02:30");
  const target = { ...edit, date: tomorrow, id: plannerId(stored) };
  const renamed = prepareChanges(
    event.document,
    [{ ...target, title: "Night flight" }],
    now,
  );
  assert.deepEqual(renamed.document.data.items, [
    { ...stored, title: "Night flight" },
  ]);
  const floating = prepareChanges(
    renamed.document,
    [{ ...target, timeMode: "floating" }],
    now,
  );
  const local = floating.document.data.items[0];
  assert.equal(local.date, tomorrow);
  assert.equal(local.start, 150);
  assert.equal(local.end, 210);
  assert.equal(local.timing, undefined);
  const flight = prepareChanges(
    desk,
    [
      {
        ...add,
        kind: "event",
        timeMode: "anchored",
        timeZone: "America/Toronto",
        start: "23:00",
        end: "00:30",
        endDate: tomorrow,
        endTimeZone: zone,
      },
    ],
    now,
  );
  const shown = getDay(flight.document, tomorrow, now).items.find(
    (i) => i.kind === "event",
  )!;
  assert.equal(shown.end, "03:30");
  assert.equal(shown.original?.end, "00:30");
  assert.equal(shown.endTimeZone, zone);
});

test("anchored task times stay fixed during either kind of automatic planning", () => {
  const added = prepareChanges(
    workspace([]),
    [
      {
        ...add,
        date: tomorrow,
        start: "10:00",
        end: "11:00",
        timeZone: "America/Los_Angeles",
        timeMode: "anchored",
      },
    ],
    now,
  );
  const { document } = added;
  const record = { document, version: "1" };
  const [row] = document.data.items;
  const visible = getDay(document, tomorrow, now).items.find(
    (i) => i.id === plannerId(row),
  )!;
  assert.equal(visible.start, "13:00");
  assert.equal(visible.timeMode, "anchored");
  const late = dayPlan(record, { date: tomorrow, intent: "late" }, now);
  assert.deepEqual(late.changes, []);
  assert.ok(late.fixed.some((i) => i.id === visible.id));
  const missed = dayPlan(
    record,
    { date: tomorrow, intent: "plan" },
    new Date("2028-07-01T19:00:00Z"),
  );
  assert.deepEqual(missed.changes, []);
  const west = {
    ...document,
    data: {
      ...document.data,
      schedule: defaultSchedule("America/Los_Angeles"),
    },
  };
  assert.equal(
    getDay(west, tomorrow, now).items.find((i) => i.id === visible.id)?.start,
    "10:00",
  );
  assert.deepEqual(
    prepareChanges(
      document,
      [{ action: "complete", date: tomorrow, id: visible.id }],
      now,
    ).document.data.items[0].timing,
    row.timing,
  );
});

test("start-only moves retain elapsed duration through the fall-back hour", () => {
  const zone = "America/Toronto";
  const added = prepareChanges(
    workspace([]),
    [
      {
        ...add,
        kind: "event",
        timeZone: zone,
        start: "00:30",
        end: "02:30",
      },
    ],
    now,
  );
  const old = added.document.data.items[0];
  const moved = prepareChanges(
    added.document,
    [
      {
        ...edit,
        id: plannerId(old),
        toDate: "2028-11-05",
      },
    ],
    now,
  );
  const target = moved.document.data.items[0];
  assert.equal(target.end, 90);
  assert.equal(target.timing?.endInstant, "2028-11-05T06:30:00.000Z");
});

test("an ambiguous time needs a confirmed interpretation before an agent can move it", () => {
  const flagged = workspace([{ ...task, reviewZone: true }]);
  assert.throws(
    () => prepareChanges(flagged, [{ ...edit, start: "09:00" }], now),
    /Confirm/,
  );
  const confirmed = prepareChanges(
    flagged,
    [{ ...edit, start: "09:00", timeMode: "floating" }],
    now,
  );
  assert.equal(confirmed.document.data.items[0].reviewZone, undefined);
  assert.ok(confirmed.reasons.length > 0);
});

test("conflicts include tied open starts, fixed blocks and custom protected time", () => {
  const desk = workspace([{ ...task, kind: "event" }]);
  const check = (change: PlannerChange) =>
    prepareChanges(desk, [change]).reasons.join(" ");
  assert.match(check({ ...edit, start: "11:30" }), /fixed event/);
  assert.match(check({ ...add, kind: "event" }), /fixed event/);
  assert.match(check({ ...add, start: "10:20" }), /overlaps Practice/);
  assert.match(
    check({ ...add, start: "09:00", end: "10:01" }),
    /overlaps Practice/,
  );
  assert.equal(check({ ...add, start: "11:00", end: "11:30" }), "");
  assert.match(check({ ...add, start: "23:30", end: "24:00" }), /Wind down/);
  const tied = workspace([{ ...task, end: null }]);
  assert.match(
    prepareChanges(tied, [{ ...add, start: "10:00" }]).reasons.join(" "),
    /overlaps Practice/,
  );
  const data = { ...desk.data, boundaries: [{ date, wake: 510, wind: 1330 }] };
  const custom = prepareChanges({ ...desk, data }, [
    { ...add, start: "08:30" },
  ]);
  assert.match(custom.reasons.join(" "), /Screen-free morning/);
  const routine = getDay(desk, date, now).items.find(
    (i) => i.kind === "routine",
  )!;
  assert.throws(
    () => prepareChanges(desk, [{ ...edit, id: routine.id, title: "Change" }]),
    /routines/,
  );
});

test("placing and releasing flexible reservations updates the available minutes after review", () => {
  const flex = prepareChanges(workspace(), [
    { ...add, kind: "flex", minutes: 50 },
  ]);
  assert.match(flex.reasons.join(" "), /flexible/);
  const move = { ...edit, id: flex.preview[0].after!.id };
  const placed = prepareChanges(flex.document, [
    { ...move, start: "12:00", end: "12:30" },
  ]);
  assert.equal(getDay(placed.document, date, new Date(0)).reservedMinutes, 20);
  const released = prepareChanges(placed.document, [{ ...move, start: null }]);
  assert.equal(
    getDay(released.document, date, new Date(0)).reservedMinutes,
    50,
  );
  assert.match(released.reasons.join(" "), /flexible/);
});

test("unvisited repeats can be moved or skipped once without touching future occurrences", () => {
  const day = "2028-08-01";
  const following = "2028-08-02";
  const destination = "2028-08-03";
  const repeat = saveRepeat([], [], task, {
    frequency: "daily",
    interval: 1,
    missed: "expire",
  });
  const desk = { ...workspace(), data: { ...workspace().data, ...repeat } };
  const original = structuredClone(desk);
  const tasks = (doc: unknown, d: string) =>
    getDay(doc, d, now).items.filter((i) => i.kind === "task");
  const target = tasks(desk, day)[0];
  const moved = prepareChanges(desk, [
    { ...edit, date: day, id: target.id, toDate: destination, start: "12:00" },
  ]);
  assert.match(moved.reasons.join(" "), /one occurrence/);
  assert.deepEqual(tasks(moved.document, day), []);
  assert.equal(tasks(moved.document, destination).length, 2);
  assert.deepEqual(tasks(moved.document, following), tasks(desk, following));
  const skipped = prepareChanges(moved.document, [
    { action: "delete", date: destination, id: target.id },
  ]);
  assert.match(skipped.reasons.join(" "), /removes/);
  assert.deepEqual(tasks(skipped.document, day), []);
  assert.deepEqual(
    tasks(skipped.document, destination),
    tasks(desk, destination),
  );
  assert.deepEqual(skipped.document.data.items, desk.data.items);
  assert.deepEqual(desk, original);
});

test("a batch previews only its final schedule and fails as a whole on invalid edits", () => {
  const desk = workspace();
  const original = structuredClone(desk);
  const addAtTen = { ...add, start: "10:00", end: "11:00" };
  const result = prepareChanges(desk, [addAtTen, { ...edit, start: "11:00" }]);
  assert.equal(result.preview.length, 2);
  assert.equal(result.reasons.length, 1);
  assert.match(result.reasons[0], /Multiple/);
  assert.throws(
    () => prepareChanges(desk, [addAtTen, { ...edit, start: "23:55" }]),
    RangeError,
  );
  assert.throws(
    () =>
      prepareChanges(desk, [
        { ...edit, start: "11:30" },
        { ...edit, title: "Duplicate" },
      ]),
    RangeError,
  );
  assert.deepEqual(desk, original);
});

test("invalid dates, unsupported fields, missing IDs and malformed intervals fail closed", () => {
  const desk = workspace();
  const invalid: PlannerChange[] = [
    { ...add, date: "2029-02-29" },
    { ...add, title: "   " },
    { ...add, title: "A\nB" },
    { ...add, start: "24:00" },
    { ...add, start: "10:00", end: "00:00" },
    { ...add, end: "10:00" },
    { ...add, category: "Unknown" },
    { ...add, minutes: 30 },
    { ...add, kind: "flex" },
    { ...add, kind: "flex", minutes: 1441 },
    { ...add, kind: "event", due: tomorrow },
    { ...edit, id: task.id, title: "changed" },
    { ...edit, date: tomorrow, title: "changed" },
    { ...edit, toDate: "2000-99-99" },
    { ...edit, due: "2029-04-31" },
    { ...edit, title: "Practice" },
    { ...edit, kind: "task", title: "Other" },
    { ...edit, start: "23:40" },
    { ...edit, end: "10:00" },
    { action: "delete", id, date, title: "No" },
    { ...add, source: task.source } as PlannerChange,
  ];
  for (const change of invalid)
    assert.throws(() => prepareChanges(desk, [change]), RangeError);
  assert.throws(() => prepareChanges(desk, []), RangeError);
  assert.throws(() => prepareChanges(desk, Array(13).fill(add)), RangeError);
  assert.throws(() => prepareChanges(null, [add]), /unavailable/);
});
