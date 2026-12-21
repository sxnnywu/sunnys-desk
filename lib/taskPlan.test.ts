import test from "node:test";
import assert from "node:assert/strict";
import { getDay, plannerId } from "./plannerRead.ts";
import { prepareChanges } from "./plannerChanges.ts";
import { type Item, capacity } from "./planner.ts";
import { validDesk } from "./deskFormat.ts";
import {
  deadlines,
  onDay,
  storeAway,
  recover,
  toInbox,
  updateSessions,
  targetProgress,
} from "./taskPlan.ts";

const date = "2027-03-03";
const now = new Date("2027-03-01T17:00:00Z");
const task: Item = {
  id: "task",
  kind: "task",
  date,
  category: "General",
  start: 600,
  end: 660,
  due: "2027-03-05",
  title: "Practice",
};
const next: Item = { ...task, id: "second", date: "2027-03-04" };
const sessions = () => updateSessions([task], task, [next]);
const workspace = (items: Item[]) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { favorites: [], categories: [], look: { theme: "timeline" } },
  data: { items, series: [], boundaries: [], logs: [] },
});

test("an inbox deadline consumes no availability and appears once with multiple sessions", () => {
  const entry = toInbox(task);
  assert.equal("date" in entry, false);
  const original = workspace([]);
  const desk = { ...original, data: { ...original.data, inbox: [entry] } };
  assert.ok(validDesk(desk));
  assert.equal(
    getDay(desk, task.due, now).unclaimedMinutes,
    getDay(original, task.due, now).unclaimedMinutes,
  );
  assert.equal(getDay(desk, task.due, now).deadlines?.[0].workDate, null);
  assert.equal(onDay(entry, date).due, task.due);
  assert.equal(deadlines({ items: sessions() }).get(task.due!)?.length, 1);
  assert.equal(
    validDesk({ ...desk, data: { ...desk.data, items: [task] } }),
    false,
  );
});
test("one edited session leaves the other date alone but both share completion and deadline", () => {
  const initial = sessions();
  const row = {
    ...initial[0],
    start: 615,
    due: "2027-03-07",
    completed: "2027-03-06T12:00",
  };
  const saved = updateSessions([row, initial[1]], row);
  assert.equal(saved[1].start, next.start);
  assert.equal(saved[1].date, next.date);
  assert.equal(saved[1].due, row.due);
  assert.equal(saved[1].completed, row.completed);
  const plan = workspace(saved);
  const archived = storeAway(plan.data, task.id, "archive", now.toISOString());
  assert.equal(archived.items.length, 0);
  assert.ok(validDesk({ ...plan, data: archived }));
  assert.deepEqual(recover(archived, task.id).items, saved);
});
test("agent completion affects all linked sessions with review and a session move affects just one", () => {
  const desk = workspace(sessions());
  const request = { id: plannerId(task), date };
  const complete = prepareChanges(
    desk,
    [{ ...request, action: "complete" }],
    now,
  );
  assert.ok(complete.reasons.some((r) => r.includes("linked")));
  assert.equal(complete.preview.length, 2);
  assert.ok(complete.document.data.items.every((t) => t.completed));
  const moved = prepareChanges(
    desk,
    [{ ...request, action: "edit", start: "11:00" }],
    now,
  );
  assert.equal(moved.document.data.items[1].start, next.start);
  const deleted = prepareChanges(desk, [{ ...request, action: "delete" }], now);
  assert.equal(deleted.document.data.removed?.[0].tasks[0].id, task.id);
  assert.equal(deleted.document.data.items.length, 1);
});
test("imported appointments block time without leaking labels into assistant previews", () => {
  const ext: Item = {
    ...task,
    kind: "event",
    due: undefined,
    title: "Private appointment",
    google: {
      calendarId: "private@calendar.test",
      eventId: "confidential",
      source: "import",
    },
  };
  const desk = workspace([ext]);
  const day = getDay(desk, date, now);
  assert.equal(day.items.find((i) => i.id === plannerId(task))?.title, "Busy");
  assert.doesNotMatch(
    JSON.stringify(day),
    /Private appointment|confidential|private@/,
  );
  assert.throws(
    () =>
      prepareChanges(
        desk,
        [{ action: "delete", date, id: plannerId(ext) }],
        now,
      ),
    /Google/,
  );
  const result = prepareChanges(
    desk,
    [{ action: "add", date, title: "Practice", start: "10:15", end: "10:30" }],
    now,
  );
  assert.doesNotMatch(
    JSON.stringify(result.reasons),
    /Private appointment|confidential/,
  );
  assert.ok(result.reasons.some((s) => s.includes("Busy")));
});
test("weekly goals reset and a shelf companion never adds minutes", () => {
  const goal = {
    id: "gym",
    since: "2027-03-01",
    title: "Gym",
    category: "Gym",
    count: 3,
  };
  const items = [
    {
      ...task,
      targetId: goal.id,
      shelfId: "podcast",
      completed: "2027-03-03T10:00",
    },
    { ...next, targetId: goal.id },
  ];
  assert.equal(
    capacity(items, date).committed,
    capacity([task], date).committed,
  );
  const { done, planned, left } = targetProgress(goal, items, date);
  assert.deepEqual([done, planned, left], [1, 1, 1]);
  assert.equal(targetProgress(goal, items, "2027-03-08").left, 3);
});
