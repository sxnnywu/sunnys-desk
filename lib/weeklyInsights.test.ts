import test from "node:test";
import assert from "node:assert/strict";
import {
  goalValue,
  mealSummary,
  moneySummary,
  plannerWeek,
  type GoalSource,
} from "./weeklyInsights.ts";
import type { Item } from "./planner.ts";
import type { Goal } from "./extrasData.ts";

const today = "2027-01-01";
const plan: Item = {
  id: "a",
  title: "Studio",
  date: today,
  kind: "task",
  category: "Work",
  start: 600,
  end: 660,
};
const week = plannerWeek(
  [
    plan,
    { ...plan, id: "b", start: 630, end: null },
    { ...plan, id: "c", category: "Study", start: 720, end: 780 },
    { ...plan, id: "d", date: "2026-12-28" },
    { ...plan, id: "e", date: "2026-12-27" },
    { ...plan, id: "f", date: "2027-01-04" },
  ],
  today,
);

test("week across New Year includes Monday to Sunday and counts overlapped time once", () => {
  assert.equal(week.first, "2026-12-28");
  assert.equal(week.last, "2027-01-03");
  assert.equal(week.minutes, 240);
  assert.equal(week.inferred, 60);
  assert.deepEqual(
    week.days.map((day) => day.minutes),
    [60, 0, 0, 0, 180, 0, 0],
  );
});

test("spending includes both endpoints and groups expense cents apart from income", () => {
  const expense = {
    id: "a",
    type: "Expense" as const,
    label: "Coffee",
    date: today,
    cents: 110,
  };
  const totals = moneySummary(
    [
      expense,
      { ...expense, id: "b", date: "2026-12-28", cents: 121 },
      { ...expense, id: "c", date: "2026-12-27", cents: 444 },
      { ...expense, id: "d", date: "2027-01-02", cents: 444 },
      { ...expense, id: "e", type: "Income", cents: 600 },
      { ...expense, id: "f", label: "Groceries", cents: 486 },
    ],
    week.first,
    today,
  );
  assert.deepEqual(totals, {
    spent: 717,
    income: 600,
    breakdown: [
      { label: "Groceries", cents: 486 },
      { label: "Coffee", cents: 231 },
    ],
  });
});

test("meal summaries distinguish blank values from entered zeros and skip activities", () => {
  const breakfast = {
    id: "a",
    title: "Tea",
    meal: "Drink" as const,
    calories: 0,
    date: today,
  };
  const result = mealSummary(
    [
      breakfast,
      { id: "b", title: "Trail", date: today, calories: 850 },
      {
        id: "c",
        title: "Lunch",
        meal: "Lunch",
        date: today,
        calories: 420,
        protein: 13.5,
      },
      { id: "d", title: "Apple", meal: "Snack", date: "2026-12-31" },
      { ...breakfast, id: "e", date: "2026-12-27", calories: 6 },
    ],
    week.first,
    today,
  );
  assert.deepEqual(result, {
    count: 3,
    days: 2,
    nutrients: [
      { key: "calories", count: 2, total: 420 },
      { key: "protein", count: 1, total: 13.5 },
    ],
  });
});

test("goal progress uses assigned sources and only dated shelf finishes in the current week", () => {
  const book = {
    title: "Book",
    tags: [],
    category: "Books" as const,
    status: "Finished" as const,
  };
  const source: GoalSource = {
    today,
    week,
    spent: 717,
    shelf: [
      { ...book, id: "a", finishedOn: today },
      { ...book, id: "b", finishedOn: "2026-12-28" },
      { ...book, id: "c", finishedOn: "2026-12-27" },
      { ...book, id: "d" },
      { ...book, id: "e", finishedOn: today, status: "Dropped" },
      { ...book, id: "f", finishedOn: "2027-01-02" },
    ],
    snapshots: [
      { date: today, count: 320 },
      { date: "2026-12-31", count: 201 },
    ],
  };
  const progress = (kind: Goal["kind"], overrides: Partial<Goal> = {}) =>
    goalValue({ kind, id: "goal", target: 100, ...overrides }, source);
  assert.equal(progress("shelf"), 2);
  assert.equal(progress("time", { category: "Work" }), 180);
  assert.equal(progress("time", { category: "Travel" }), 0);
  assert.equal(progress("spending"), 717);
  assert.equal(progress("followers", { due: "2026-12-30" }), null);
  assert.equal(progress("followers", { due: "2026-12-31" }), 201);
  assert.equal(progress("followers", { due: "2027-09-01" }), 320);
});
