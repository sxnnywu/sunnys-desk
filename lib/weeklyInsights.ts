import type { Goal, Reading, Transaction } from "./extrasData.ts";
import type { Activity } from "./logs.ts";
import { addDays, monday, type Item } from "./planner.ts";
import { plannerTime } from "./plannerInsights.ts";

// The seven daily bars and the full week use the same overlap and
// automatic-end rules. Round categories only after combining the week.
export function plannerWeek(items: Item[], date: string) {
  const first = monday(date);
  const last = addDays(first, 6);
  const previous = addDays(first, -1);
  const week = items.filter((i) => i.date >= previous && i.date <= last);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(first, i);
    return { date, ...plannerTime(week, date, date) };
  });
  return { first, last, days, ...plannerTime(week, first, last) };
}

export function moneySummary(
  entries: Transaction[],
  first: string,
  last: string,
) {
  const categories = new Map<string, number>();
  let spent = 0,
    income = 0;
  for (const entry of entries) {
    if (entry.date < first || entry.date > last) continue;
    if (entry.type === "Income") income += entry.cents;
    if (entry.type === "Expense") {
      spent += entry.cents;
      categories.set(
        entry.label,
        (categories.get(entry.label) ?? 0) + entry.cents,
      );
    }
  }
  const breakdown = [...categories]
    .map(([label, cents]) => ({ label, cents }))
    .sort((a, b) => b.cents - a.cents || a.label.localeCompare(b.label));
  return { spent, income, breakdown };
}

// Blanks are unknown. Report coverage for each user-entered nutrition field.
export function mealSummary(logs: Activity[], first: string, last: string) {
  const meals = logs.filter((l) => l.meal && l.date >= first && l.date <= last);
  const nutrients = (["calories", "protein", "carbs", "fat"] as const).flatMap(
    (key) => {
      const values = meals.flatMap((meal) => {
        const n = meal[key];
        return typeof n === "number" && Number.isFinite(n) ? [n] : [];
      });
      return values.length
        ? [
            {
              key,
              count: values.length,
              total: values.reduce((a, b) => a + b, 0),
            },
          ]
        : [];
    },
  );
  return {
    count: meals.length,
    days: new Set(meals.map((m) => m.date)).size,
    nutrients,
  };
}

type Week = ReturnType<typeof plannerWeek>;
export type GoalSource = {
  today: string;
  week: Week;
  spent: number;
  shelf: Reading[];
  snapshots: { date: string; count: number }[];
};

export function goalValue(
  goal: Goal,
  { today, week, spent, shelf, snapshots }: GoalSource,
) {
  switch (goal.kind) {
    case "time":
      return (
        week.categories.find((row) => row.category === goal.category)
          ?.minutes ?? 0
      );
    case "spending":
      return spent;
    case "shelf":
      return shelf.filter(
        (item) =>
          item.status === "Finished" &&
          item.finishedOn &&
          item.finishedOn >= week.first &&
          item.finishedOn <= today,
      ).length;
    case "followers": {
      const end = goal.due && goal.due < today ? goal.due : today;
      let latest: GoalSource["snapshots"][number] | undefined;
      for (const snapshot of snapshots) {
        if (snapshot.date <= end && (!latest || snapshot.date > latest.date))
          latest = snapshot;
      }
      return latest?.count ?? null;
    }
  }
}
