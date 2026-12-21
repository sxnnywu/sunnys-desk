import { test } from "node:test";
import assert from "node:assert/strict";
import { importNotion } from "./notionImport.ts";
const row = {
  id: "a",
  title: "Call",
  url: "https://app.notion.com/p/123",
  start: "2026-12-21T05:00:00.000Z",
  end: null,
  status: "Routine",
  category: "Home",
  notes: "Keep notes",
};
const base = {
  asOf: "2026-12-21",
  zone: "America/Toronto",
  categories: [{ name: "Home", color: "green" }],
};
test("imports only local today onward and preserves source without inferring ends or repeats", () => {
  const plan = importNotion({
    ...base,
    rows: [
      { ...row, id: "before", start: "2026-12-21T04:59:00Z" },
      row,
      row,
      { ...row, id: "b", start: "2026-12-22", status: "In progress" },
    ],
  });
  assert.deepEqual(
    plan.data.items.map((i) => [i.date, i.start, i.end, i.kind, i.inProgress]),
    [
      ["2026-12-21", 0, null, "event", undefined],
      ["2026-12-22", null, null, "task", true],
    ],
  );
  assert.equal(plan.data.items[0].source?.notes, "Keep notes");
  assert.equal(plan.data.items[0].source?.start, row.start);
  assert.equal(plan.data.series.length, 0);
  assert.equal(plan.prefs.categories[1].color, "#73c9a6");
});
test("preserves Toronto summer wall times and rejects unknown completion dates", () => {
  const summer = {
    ...row,
    start: "2027-06-11T14:00:00Z",
    end: "2027-06-11T14:30:00Z",
  };
  assert.equal(
    importNotion({ ...base, rows: [summer] }).data.items[0].start,
    600,
  );
  assert.throws(() =>
    importNotion({ ...base, rows: [{ ...row, status: "Done" }] }),
  );
});
