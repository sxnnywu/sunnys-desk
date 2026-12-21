import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyBoundary,
  withRoutines,
  existingBoundaries,
} from "./boundaries.ts";
import { capacity, conflicts, effectiveEnd, seed, TODAY } from "./planner.ts";

test("a routine can conflict with an inferred span without setting its end", () => {
  const open = { ...seed.find((i) => i.id === "demo")!, end: null };
  const later = { ...open, id: "later", start: 1380 };
  const { items } = applyBoundary([open, later], [], {
    date: TODAY,
    wake: 420,
    wind: 1320,
  });
  const wind = items.find((i) => i.id === "wind-" + TODAY)!;
  assert.equal(effectiveEnd(open, items), 1380);
  assert.equal(effectiveEnd(later, items), null);
  assert.deepEqual(conflicts(items, open), [wind]);
  assert.deepEqual(conflicts(items, wind), [open]);
  assert.equal(capacity(items, TODAY).gaps.at(-1)?.end, 1290);
  assert.equal(open.end, null);
});

test("routine changes extend to unseen Mondays, retain exceptions, and leave appointments alone", () => {
  const special = { date: "2027-03-08", wake: 365, wind: 1380 };
  const mon = { date: TODAY, wake: 480, wind: 1300, weekdays: [0] };
  const a = applyBoundary(seed, [], special);
  assert.deepEqual(existingBoundaries(a.items), [special]);
  const b = applyBoundary(a.items, a.boundaries, mon);
  const future = withRoutines(b.items, "2027-03-15", b.boundaries);
  const wake = (date: string) =>
    future.find((i) => i.id === "morning-" + date)!.start;
  assert.equal(wake(TODAY), 480);
  assert.equal(wake("2027-03-02"), 420);
  assert.equal(wake(special.date), 365);
  assert.equal(wake("2027-03-15"), 480);
  assert.equal(capacity(future, "2027-03-15").until, 1300);
  assert.equal(capacity(future, "2027-03-15").gaps[0].start, 540);
  const workout = seed.find((i) => i.title === "Morning workout")!;
  assert.equal(
    future.find((i) => i.id === workout.id),
    workout,
  );
  assert.ok(conflicts(future, workout).some((i) => i.kind === "routine"));
});
