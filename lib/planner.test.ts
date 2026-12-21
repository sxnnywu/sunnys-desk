import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  capacity,
  conflicts,
  dayItems,
  duration,
  effectiveEnd,
  label,
  monday,
  NOW,
  seed,
  time,
  timeRange,
  TODAY,
  type Item,
} from "./planner.ts";

function get(id: string): Item {
  const item = seed.find((i) => i.id === id);
  assert.ok(item);
  return item;
}

function place(id: string, start: number, end: number): Item[] {
  return seed.map((item) => (item.id === id ? { ...item, start, end } : item));
}

test("sample Monday has four separate openings before 11 PM", () => {
  const view = capacity(seed, TODAY);
  assert.deepEqual(view.gaps, [
    { start: 990, end: 1020 },
    { start: 1080, end: 1140 },
    { start: 1230, end: 1290 },
    { start: 1320, end: 1380 },
  ]);
  assert.equal(view.until, 1380);
  assert.equal(view.total, 210);
  assert.equal(view.committed, 190);
  assert.equal(view.reserved, 45);
  assert.equal(view.free, 165);
  assert.equal(view.uncertain, false);
});

test("placing reading reduces gaps and reservations by exactly the same amount", () => {
  const placed = capacity(place("reading", 990, 1010), TODAY);
  assert.equal(placed.total, 190);
  assert.equal(placed.committed, 210);
  assert.equal(placed.reserved, 25);
  assert.equal(placed.free, 165);
  const partial = capacity(place("reading", 990, 1000), TODAY);
  assert.equal(partial.reserved, 35);
  assert.equal(partial.free, 165);
});

test("a standalone Learning item conflicts with wind-down", () => {
  const plan = place("reading", 1380, 1400);
  const reading = plan.find((i) => i.id === "reading")!;
  assert.equal(capacity(plan, TODAY).free, 185);
  assert.deepEqual(conflicts(plan, reading), [get("wind-" + TODAY)]);
  assert.deepEqual(conflicts(plan, get("wind-" + TODAY)), [reading]);
});

test("partial overlap with wind-down only consumes minutes before the boundary", () => {
  const plan = place("reading", 1370, 1390);
  assert.equal(capacity(plan, TODAY).total, 200);
  assert.equal(capacity(plan, TODAY).committed, 200);
  assert.equal(capacity(plan, TODAY).free, 175);
});

test("overlaps consume time only once and touching endpoints do not conflict", () => {
  const overlap = { ...get("draft"), id: "new", start: NOW, end: 1020 };
  const plan = [...seed, overlap];
  assert.equal(capacity(plan, TODAY).total, 180);
  assert.deepEqual(
    conflicts(plan, overlap).map((i) => i.id),
    ["draft"],
  );
  assert.deepEqual(conflicts(plan, get("oro")), []);
});

test("moving one morning shows conflicts and leaves fixed events intact", () => {
  const thursday = addDays(TODAY, 3);
  const later = { ...get("morning-" + thursday), start: 480, end: 540 };
  const plan = seed.map((item) => (item.id === later.id ? later : item));
  assert.deepEqual(
    conflicts(plan, later).map((i) => i.id),
    ["dentist"],
  );
  assert.equal(get("dentist").start, 510);
  assert.equal(get("morning-" + TODAY).start, 420);
  assert.equal(capacity(plan, thursday).gaps[0].start, 570);
});

test("open starts follow the next distinct start that day without changing the stored item", () => {
  const first = {
    ...get("draft"),
    end: null,
    source: {
      id: "sample",
      url: "",
      start: TODAY + "T15:30",
      end: null,
      status: "",
      category: "",
    },
  };
  const twin = { ...first, id: "same-start" };
  const last = { ...get("demo"), end: null };
  const otherDay = { ...get("run"), start: 940 };
  const items = [last, get("reading"), first, twin, otherDay, get("oro")];
  const original = structuredClone(items);
  assert.equal(effectiveEnd(first, items), 1020);
  assert.equal(effectiveEnd(twin, items), 1020);
  assert.equal(effectiveEnd(last, items), null);
  assert.equal(effectiveEnd(get("reading"), items), null);
  assert.equal(effectiveEnd(get("oro"), items), 1080);
  assert.equal(timeRange(first, items), "3:30 PM – 5:00 PM");
  assert.equal(timeRange(last, items), "9:30 PM");
  assert.equal(timeRange(get("reading"), items), "Anytime");
  assert.deepEqual(items, original);
  assert.equal(effectiveEnd(first, [first, last]), 1290);
  assert.equal(effectiveEnd(first, [first, { ...last, start: 931 }]), 931);
  assert.equal(effectiveEnd(first, [first]), null);
});

test("inferred spans occupy gaps and count toward flexible reservations", () => {
  const plan = seed.map((item) =>
    item.id === "reading" ? { ...item, start: 990 } : item,
  );
  const view = capacity(plan, TODAY);
  assert.equal(view.total, 180);
  assert.equal(view.committed, 220);
  assert.equal(view.reserved, 25);
  assert.equal(view.free, 155);
  assert.equal(view.uncertain, false);
});

test("conflicts use the proposed start and return original items", () => {
  const open = { ...get("draft"), end: null };
  const overlapping = { ...get("lunch"), start: 920, end: 950 };
  const next = get("oro");
  const plan = [open, overlapping, next];
  assert.deepEqual(conflicts(plan, open), [overlapping]);
  assert.equal(conflicts(plan, overlapping)[0], open);
  assert.deepEqual(conflicts(plan, { ...next, start: 980 }), []);
  assert.deepEqual(conflicts(plan, { ...open, start: 950 }), []);
  assert.deepEqual(conflicts(plan, { ...open, id: "twin" }), [
    open,
    overlapping,
  ]);
  assert.equal(open.end, null);
});

test("the last open start flags uncertainty and overbooking shows a negative balance", () => {
  const plan = [
    ...seed,
    { ...get("demo"), id: "extra", start: 1340, end: null },
  ];
  assert.equal(capacity(plan, TODAY).uncertain, true);
  assert.equal(capacity(plan, TODAY).free, capacity(seed, TODAY).free);
  const extra = { ...get("reading"), id: "another", minutes: 180 };
  assert.equal(capacity([...seed, extra], TODAY).free, -15);
  assert.equal(
    capacity([...seed, { ...extra, completed: TODAY }], TODAY).free,
    165,
  );
});

test("due-only tasks, past commitments and completed logs do not reserve new time", () => {
  const proposal = get("proposal");
  assert.equal(proposal.date, proposal.due);
  assert.deepEqual(
    capacity(seed, proposal.date),
    capacity(
      seed.filter((i) => i !== proposal),
      proposal.date,
    ),
  );
  const past = get("yesterday");
  const completed = { ...past, completed: TODAY + "T16:20" };
  const updated = seed.map((item) => (item.id === past.id ? completed : item));
  assert.equal(dayItems(updated, past.date).includes(completed), true);
  assert.deepEqual(capacity(updated, TODAY), capacity(seed, TODAY));
  assert.deepEqual(capacity(updated, past.date).gaps, []);
});

test("calendar days and display times are independent of the host clock", () => {
  assert.equal(monday(addDays(TODAY, 6)), TODAY);
  assert.equal(monday("2027-03-24"), "2027-03-22");
  assert.equal(addDays(TODAY, -1), "2027-02-28");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(label(TODAY), "Mon, Mar 1");
  assert.equal(time(NOW), "4:20 PM");
  assert.equal(time(1440), "12:00 AM");
  assert.equal(time(720), "12:00 PM");
  assert.equal(duration(165), "2h 45m");
  assert.equal(duration(60), "1h");
  assert.equal(duration(0), "0m");
  assert.equal(duration(-15), "-15m");
});

test("seed contains no duplicate ids or accidental overlaps", () => {
  assert.equal(new Set(seed.map((i) => i.id)).size, seed.length);
  for (const item of seed) {
    assert.deepEqual(conflicts(seed, item), [], item.title);
    if (item.short) assert.ok(item.short.length <= 8, item.short);
  }
});
