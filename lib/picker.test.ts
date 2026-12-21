import test from "node:test";
import assert from "node:assert/strict";
import { clockText, typedTime, typedDate } from "./picker.ts";

test("every minute round-trips and shorthand stays precise", () => {
  for (let n = 0; n < 1440; n++)
    assert.equal(typedTime(clockText(n)), clockText(n));
  for (const [raw, expected] of Object.entries({
    "": "",
    "9": "09:00",
    "930": "09:30",
    "2p": "14:00",
    "12am": "00:00",
    "12:45 pm": "12:45",
    "4:07 P": "16:07",
    "12": "12:00",
    "2349": "23:49",
    noon: "12:00",
    midnight: "00:00",
  }))
    assert.equal(typedTime(raw), expected, raw);
  assert.equal(typedTime("24:00", true), "00:00");
  for (const raw of [
    "24:00",
    "2401",
    "1:",
    "12:60",
    "00am",
    "13pm",
    "7:0",
    "2:15:30",
    "99",
    "nope",
  ])
    assert.equal(typedTime(raw), null, raw);
});

test("calendar shorthands follow the desk date through month and year boundaries", () => {
  const today = "2027-12-31";
  for (const [raw, expected] of Object.entries({
    "": "",
    today: today,
    Tomorrow: "2028-01-01",
    yesterday: "2027-12-30",
    Mon: "2028-01-03",
    Friday: "2028-01-07",
    "3/4": "2027-03-04",
    "2/29/2028": "2028-02-29",
    "2028-02-29": "2028-02-29",
  }))
    assert.equal(typedDate(raw, today), expected, raw);
  for (const raw of [
    "2/29",
    "13/1",
    "2/0",
    "2027-04-31",
    "2027-09-",
    "todayy",
    "Feb",
  ])
    assert.equal(typedDate(raw, today), null, raw);
});
