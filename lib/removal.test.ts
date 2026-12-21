import test from "node:test";
import assert from "node:assert/strict";
import { importPreview, windowFor } from "./googleCalendar.ts";
import { type Item, effectiveEnd } from "./planner.ts";
import { prepareChanges } from "./plannerChanges.ts";
import { getDay, plannerId } from "./plannerRead.ts";
import { changeRepeat, saveRepeat, type RepeatRule } from "./recurrence.ts";
import { storeAway } from "./taskPlan.ts";

const date = "2027-03-01",
  later = "2027-03-15";
const event = (
  id: string,
  start: number | null,
  end: number | null = null,
): Item => ({
  id,
  title: id,
  category: "General",
  kind: "event",
  date,
  start,
  end,
});
const first = event("First", 540);
const anchor = event("Anchor", 615);
const last = event("Last", 735);
const daily: RepeatRule = { frequency: "daily", interval: 1, missed: "expire" };
const desk = (items: Item[]) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { favorites: [], categories: [], look: { theme: "timeline" } },
  data: { items, series: [], logs: [], boundaries: [] },
});

test("delete only fixes auto ends losing their anchor, including tied earlier starts", () => {
  const rows = [
    last,
    event("Earlier", 460),
    first,
    anchor,
    event("Tied", 540),
    event("Explicit", 540, 570),
    event("Untimed", null),
    { ...event("Routine", 610, 630), kind: "routine" as const },
    { ...event("Other", 580), date: later },
  ];
  const original = structuredClone(rows);
  const { items } = storeAway({ items: rows }, anchor.id, "trash", date);
  for (const row of items) {
    const old = rows.find((i) => i.id === row.id)!;
    assert.equal(effectiveEnd(row, items), effectiveEnd(old, rows));
    if (row.start === 540 && old.end === null)
      assert.equal(row.end, anchor.start);
    else assert.equal(row, old);
  }
  assert.deepEqual(original, rows);
  const final = storeAway({ items: [first, anchor] }, anchor.id, "trash", date);
  assert.equal(final.items[0].end, anchor.start);
  const twin = event("Same start", anchor.start);
  const tied = storeAway(
    { items: [first, anchor, twin] },
    anchor.id,
    "trash",
    date,
  );
  assert.equal(tied.items[0], first);
});

test("removing a group of work sessions preserves the previous end on each date", () => {
  const session = { ...anchor, kind: "task" as const, taskId: "group" };
  const items = [
    first,
    session,
    { ...first, id: "Other", date: later },
    { ...session, id: "second", date: later, start: 598 },
  ];
  const next = storeAway({ items }, session.id, "archive", date);
  assert.deepEqual(
    next.items.map((i) => i.end),
    [anchor.start, 598],
  );
});

test("skipping one occurrence and stopping a series keep independent ends on affected dates", () => {
  const following = { ...first, id: "Following", date: "2027-03-02" };
  const unseen = { ...first, id: "Unseen", date: later };
  const plan = saveRepeat([first, following, unseen], [], anchor, daily);
  const selected = plan.items.find((i) => i.id === anchor.id)!;
  for (const action of ["skip", "delete"] as const) {
    const { items } = changeRepeat(plan.items, plan.series, selected, action);
    assert.equal(items.find((i) => i.id === first.id)?.end, anchor.start);
    assert.equal(
      items.find((i) => i.id === following.id)?.end,
      action === "skip" ? null : anchor.start,
    );
    assert.equal(
      items.find((i) => i.id === unseen.id)?.end,
      action === "skip" ? null : anchor.start,
    );
  }
});

test("removing an imported event on an unvisited day saves only the affected repeat exception", () => {
  const plan = saveRepeat([], [], first, daily);
  const imported: Item = {
    ...anchor,
    date: later,
    google: { source: "import", calendarId: "demo", eventId: "event" },
  };
  const preview = importPreview(
    [...plan.items, imported],
    [],
    windowFor(later),
    plan.series,
  );
  assert.equal(preview.items.length, plan.items.length + 1);
  const kept = preview.items.at(-1)!;
  assert.equal(kept.date, later);
  assert.equal(kept.end, anchor.start);
  assert.ok(kept.exception);
  assert.equal(plan.series[0].template.end, null);
});

test("agent deletion works on unvisited repeats and respects same-request replacements", () => {
  const plan = saveRepeat([], [], first, daily);
  const both = saveRepeat(plan.items, plan.series, anchor, daily);
  const doc = { ...desk([]), data: { ...desk([]).data, ...both } };
  const target = getDay(doc, later).items.find(
    (i) => i.title === anchor.title,
  )!;
  const deletion = { action: "delete" as const, date: later, id: target.id };
  const result = prepareChanges(doc, [deletion]);
  const after = getDay(result.document, later).items.find(
    (i) => i.title === first.title,
  )!;
  assert.equal(after.end, "10:15");
  assert.equal(after.endInferred, false);
  assert.equal(result.document.data.items.length, both.items.length + 1);
  assert.equal(
    getDay(result.document, "2027-03-16").items.find(
      (i) => i.title === first.title,
    )?.endInferred,
    true,
  );
  const replaced = prepareChanges(doc, [
    deletion,
    { action: "add", date: later, title: "New", start: "10:15" },
  ]);
  assert.equal(replaced.preview.length, 2);
  assert.equal(
    getDay(replaced.document, later).items.find((i) => i.title === first.title)
      ?.endInferred,
    true,
  );
});

test("a batch deleting consecutive rows pins the original end even when the surviving title changes", () => {
  const result = prepareChanges(desk([first, anchor, last]), [
    { action: "delete", date, id: plannerId(last) },
    { action: "delete", date, id: plannerId(anchor) },
    { action: "edit", date, id: plannerId(first), title: "Updated" },
  ]);
  assert.deepEqual(result.document.data.items, [
    { ...first, title: "Updated", end: anchor.start },
  ]);
  assert.equal(result.preview.length, 3);
  assert.equal(result.preview[2].after?.automaticEnd, false);
});
