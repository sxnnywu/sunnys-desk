import assert from "node:assert/strict";
import test from "node:test";
import {
  clockAt,
  DEMO_CLOCK,
  localTimestamp,
  untilNextMinute,
} from "./clock.ts";
import { LIVE_CLOCK, NOW, seed, setPlannerClock, TODAY } from "./planner.ts";

const at = (iso: string, zone?: string) => clockAt(new Date(iso), zone);

test("Toronto midnight advances the local day and year, with midnight at zero", () => {
  const last = at("2027-01-01T04:59:59.999Z");
  const next = at("2027-01-01T05:00:00.000Z");
  assert.deepEqual(last, { today: "2026-12-31", now: 1439 });
  assert.deepEqual(next, { today: "2027-01-01", now: 0 });
  assert.equal(localTimestamp(last), "2026-12-31T23:59");
  assert.equal(localTimestamp(next), "2027-01-01T00:00");
});

test("Toronto spring forward skips the nonexistent 2 AM hour", () => {
  assert.equal(localTimestamp(at("2027-03-14T06:59:59Z")), "2027-03-14T01:59");
  assert.equal(localTimestamp(at("2027-03-14T07:00:00Z")), "2027-03-14T03:00");
});

test("Toronto fall back repeats 1 AM without changing days", () => {
  assert.equal(localTimestamp(at("2027-11-07T05:59:59Z")), "2027-11-07T01:59");
  assert.equal(localTimestamp(at("2027-11-07T06:00:00Z")), "2027-11-07T01:00");
});

test("the chosen timezone controls both the local date and minute", () => {
  const instant = "2027-06-30T18:20:39Z";
  assert.equal(localTimestamp(at(instant)), "2027-06-30T14:20");
  assert.equal(
    localTimestamp(at(instant, "Asia/Kathmandu")),
    "2027-07-01T00:05",
  );
  assert.equal(localTimestamp(at(instant, "UTC")), "2027-06-30T18:20");
});

test("tick scheduling realigns after a suspended or delayed timer", () => {
  assert.equal(untilNextMinute(Date.parse("2027-06-01T12:00:00.000Z")), 60_000);
  assert.equal(untilNextMinute(Date.parse("2027-06-01T12:00:59.999Z")), 1);
  assert.equal(untilNextMinute(Date.parse("2027-06-02T09:13:30.254Z")), 29_746);
});

test("server rendering cannot change the sample clock or seed dates", () => {
  setPlannerClock(at("2026-01-01T05:00:00Z"), true, "UTC");
  assert.equal(LIVE_CLOCK, false);
  assert.deepEqual({ today: TODAY, now: NOW }, DEMO_CLOCK);
  assert.equal(localTimestamp(DEMO_CLOCK), "2027-03-01T16:20");
  assert.equal(seed.find((item) => item.id === "demo")?.date, DEMO_CLOCK.today);
});
