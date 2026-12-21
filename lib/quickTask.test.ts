import assert from "node:assert/strict";
import test from "node:test";
import { parseQuickTask } from "./quickTask.ts";

const tags = [
  "Work",
  "Learning",
  "Side projects (R&D)+",
  "Club",
  "Writing #Club",
];
const parse = (title: string, date = "2027-03-01") =>
  parseQuickTask(title, date, tags);

test("a range and category work in either order without changing the item kind", () => {
  const result = {
    title: "Outline post",
    category: "Work",
    start: 1050,
    end: 1080,
  };
  assert.deepEqual(parse("Outline post 17:30-18:00 #Work"), result);
  assert.deepEqual(parse("Outline post #work 17:30–18:00   "), result);
});

test("a single start leaves the end automatic and rejects ambiguous times", () => {
  assert.deepEqual(parse("Write 9:05 #Work"), {
    title: "Write",
    start: 545,
    category: "Work",
  });
  assert.deepEqual(parse("Read 00:00"), { title: "Read", start: 0 });
  for (const token of [
    "24:00",
    "13:60",
    "9:01 9:30",
    "11:30 ~10m",
    "9:01 9:30-11:30",
  ])
    assert.equal(parse("Read " + token), null, token);
});

test("flexible time and category can be entered together or separately", () => {
  assert.deepEqual(parse("Read ~20m #Learning"), {
    title: "Read",
    minutes: 20,
    kind: "flex",
    category: "Learning",
  });
  assert.deepEqual(parse("Read ~1h"), {
    title: "Read",
    minutes: 60,
    kind: "flex",
  });
  assert.deepEqual(parse("Read #learning"), {
    title: "Read",
    category: "Learning",
  });
});

test("custom categories match literally, including multiword names and nested tags", () => {
  assert.deepEqual(parse("Plan #side Projects (R&D)+ ~5m"), {
    title: "Plan",
    category: "Side projects (R&D)+",
    kind: "flex",
    minutes: 5,
  });
  assert.deepEqual(parse("Join #Writing #Club"), {
    title: "Join",
    category: "Writing #Club",
  });
  assert.equal(parse("Join #Side projects R&D"), null);
});

test("only a recognized suffix is removed, keeping unknown text and spacing", () => {
  assert.deepEqual(parse("Write  #Work post for #Friends  ~30m"), {
    title: "Write  #Work post for #Friends",
    kind: "flex",
    minutes: 30,
  });
  for (const title of [
    "",
    "Buy a gift",
    "Tag #Work here",
    "tag#Work",
    "Buy ~2m #Unknown",
    "#Work",
    "~1h #Work",
  ]) {
    assert.equal(parse(title), null, title);
  }
});

test("dates use the selected day and reject invalid dates or offsets", () => {
  assert.deepEqual(parse("Read @+1d #Work", "2028-02-28"), {
    title: "Read",
    date: "2028-02-29",
    category: "Work",
  });
  assert.deepEqual(parse("Read @2029-03-05"), {
    title: "Read",
    date: "2029-03-05",
  });
  assert.equal(parse("Read @2027-02-29"), null);
  assert.equal(parse("Read @+1d", "2100-12-31"), null);
  assert.equal(parse("Read @+1d", ""), null);
});

test("overnight ranges use the next day and invalid times stay literal", () => {
  assert.deepEqual(parse("Flight 23:00-02:00"), {
    title: "Flight",
    start: 1380,
    end: 1560,
  });
  for (const end of ["00:00", "24:00"]) {
    assert.deepEqual(parse("Read 23:00-" + end), {
      title: "Read",
      start: 1380,
      end: 1440,
    });
  }
  for (const token of [
    "24:00-01:00",
    "9:00-9:00",
    "9:61-10:00",
    "09:30-24:01",
    "00:00-24:00",
    "~0m",
    "~1441m",
    "~25h",
  ]) {
    assert.equal(parse("Read " + token), null, token);
  }
});

test("ambiguous suffixes never silently overwrite one another", () => {
  for (const tokens of [
    "~10m ~20m",
    "#Work #Learning",
    "@+1d @+2d",
    "00:00-01:00 ~20m",
    "~20m 00:00-01:00",
  ]) {
    assert.equal(parse("Read " + tokens), null, tokens);
  }
});
