"use client";

import { useMemo, useState, type ReactNode } from "react";
import { addDays, duration, label, TODAY, type Item } from "../lib/planner";
import type { ExtrasData } from "../lib/extrasData";
import type { Activity } from "../lib/logs";
import { mealSummary, moneySummary, plannerWeek } from "../lib/weeklyInsights";
import { InsightGoals } from "./InsightGoals";
import { RowMotion } from "./RowMotion";
import "./plannerInsights.css";

type Week = ReturnType<typeof plannerWeek>;
type Props = Pick<ExtrasData, "goals" | "money" | "shelf" | "snapshots"> & {
  items: Item[];
  categories: string[];
  logs: Activity[];
  saveGoals: (goals: ExtrasData["goals"]) => void;
  children: ReactNode;
  weeklyGoals?: ReactNode;
};

const shortDate = (date: string) =>
  label(date, { month: "short", day: "numeric" });
const formatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const cash = (cents: number) => formatter.format(cents / 100);
const periods = ["Today", "This week", "Last week"] as const;
function PlannerTime({ week, previous }: { week: Week; previous: Week }) {
  const [period, setPeriod] = useState<(typeof periods)[number]>("This week");
  const [day, setDay] = useState<string>();
  const lastWeek = period === "Last week";
  const shown = lastWeek ? previous : week;
  const selected = shown.days.find(
    (d) => d.date === (period === "Today" ? TODAY : day),
  );
  const data = selected ?? shown;
  const compare = selected
    ? previous.days.find((d) => d.date === addDays(selected.date, -7))
    : previous;
  const diff = data.minutes - (compare?.minutes ?? 0);
  const max = Math.max(...shown.days.map((d) => d.minutes), 1);
  const key = selected?.date ?? "week-" + shown.first;
  return (
    <section className="ex-paper planner-time" aria-label="Planner time">
      <div className="ex-between ins-head">
        <div>
          <h2>Time allocation</h2>
          <p key={key}>
            Planner ·{" "}
            {selected
              ? label(selected.date)
              : shortDate(shown.first) + " – " + shortDate(shown.last)}
          </p>
        </div>
        <div className="ex-switch" role="group" aria-label="Time period">
          {periods.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={period === choice}
              onClick={() => {
                setPeriod(choice);
                setDay(undefined);
              }}
            >
              {choice}
            </button>
          ))}
        </div>
      </div>
      <div className="planner-time-total" aria-live="polite">
        <strong key={key}>{duration(data.minutes)}</strong>
        <span>scheduled</span>
        {!lastWeek && !!compare?.minutes && (
          <small>
            {diff === 0
              ? "Same as "
              : duration(Math.abs(diff)) +
                (diff > 0 ? " more than " : " less than ")}
            {selected
              ? "last " + label(selected.date, { weekday: "long" })
              : "last week"}
          </small>
        )}
      </div>
      <div className="ins-days" role="group" aria-label="View a single day">
        {shown.days.map((d) => {
          const description =
            label(d.date) + " · " + duration(d.minutes) + " scheduled";
          const pressed = selected === d;
          return (
            <button
              key={d.date}
              aria-label={description}
              title={description}
              aria-pressed={pressed}
              onClick={() => {
                setPeriod(lastWeek ? "Last week" : "This week");
                setDay(pressed ? undefined : d.date);
              }}
            >
              <span
                className="ins-stack"
                aria-hidden="true"
                style={{ height: Math.max(2, (d.minutes / max) * 100) }}
              >
                {d.categories.map((row) => (
                  <span
                    key={row.category}
                    data-cat={row.category}
                    style={{ flex: row.minutes }}
                  />
                ))}
              </span>
              <b>{label(d.date, { weekday: "short" })}</b>
              <small>{duration(d.minutes)}</small>
            </button>
          );
        })}
      </div>
      <RowMotion
        className="planner-time-data"
        watch={[key, shown]}
        selector="li"
        resize
      >
        {data.minutes > 0 ? (
          <>
            <ul>
              {data.categories.map((row) => {
                const share = Math.round((row.minutes / data.minutes) * 100);
                return (
                  <li key={row.category} data-cat={row.category}>
                    <b>{row.category}</b>
                    <span>{duration(row.minutes)}</span>
                    <small>{share || "<1"}%</small>
                  </li>
                );
              })}
            </ul>
            {data.inferred > 0 && (
              <p>Auto end uses the next item’s start time that day.</p>
            )}
            {data.overlaps && (
              <p>
                Overlaps count once. Items with a set end time take priority.
                Tied categories split the time equally.
              </p>
            )}
          </>
        ) : (
          <p role="status">
            No scheduled time{" "}
            {selected ? "on " + shortDate(selected.date) : period.toLowerCase()}
            . Add a start and end time or two starts on the same day.
          </p>
        )}
      </RowMotion>
    </section>
  );
}

function Spending({
  money,
  week,
  weekly,
}: {
  money: Props["money"];
  week: Week;
  weekly: ReturnType<typeof moneySummary>;
}) {
  const [period, setPeriod] = useState("Week");
  const month = period === "Month";
  const first = month ? TODAY.slice(0, 8) + "01" : week.first;
  const prevLast = addDays(first, -1);
  const prevFirst = month ? prevLast.slice(0, 8) + "01" : addDays(first, -7);
  const prevEnd = month
    ? prevLast.slice(0, 8) +
      String(
        Math.min(Number(prevLast.slice(8)), Number(TODAY.slice(8))),
      ).padStart(2, "0")
    : addDays(TODAY, -7);
  const prior = moneySummary(money.entries, prevFirst, prevEnd);
  const totals = month ? moneySummary(money.entries, first, TODAY) : weekly;
  const { spent, income, breakdown } = totals;
  return (
    <section className="ex-paper" aria-label="Spending">
      <div className="ex-between ins-head">
        <h2>Spending</h2>
        <div className="ex-switch" role="group" aria-label="Spending period">
          {["Week", "Month"].map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={period === choice}
              onClick={() => setPeriod(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
      </div>
      <RowMotion
        className="ins-money"
        watch={[period, money]}
        selector="li"
        resize
      >
        <p>
          {first === TODAY
            ? "Today"
            : shortDate(first) + " – " + shortDate(TODAY)}
        </p>
        <div className="ins-totals" key={period} aria-live="polite">
          <div>
            <small>Expenses</small>
            <b>{cash(spent)}</b>
          </div>
          <div>
            <small>Income</small>
            <b>{cash(income)}</b>
          </div>
        </div>
        {!!prior.spent && (
          <small>
            {cash(prior.spent)} spent{" "}
            {prevFirst === prevEnd
              ? "on " + shortDate(prevFirst)
              : shortDate(prevFirst) + " – " + shortDate(prevEnd)}
          </small>
        )}
        {breakdown.length ? (
          <ul aria-label="Spending by category">
            {breakdown.map(({ label, cents }) => (
              <li key={label}>
                <div className="ex-between">
                  <b>{label}</b>
                  <span>{cash(cents)}</span>
                </div>
                <div className="ins-track" aria-hidden="true">
                  <span style={{ width: (cents / spent) * 100 + "%" }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>No expenses logged this {period.toLowerCase()}.</p>
        )}
      </RowMotion>
    </section>
  );
}

const metrics = {
  calories: "Calories",
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
};
function MealOverview({ logs, first }: { logs: Activity[]; first: string }) {
  const { count, days, nutrients } = mealSummary(logs, first, TODAY);
  return (
    <section className="ex-paper" aria-label="Meal summary">
      <h2>Meals</h2>
      <p>
        This week ·{" "}
        {count
          ? count +
            (count === 1 ? " entry" : " entries") +
            " across " +
            days +
            (days === 1 ? " day" : " days")
          : "No meals logged"}
      </p>
      {!!nutrients.length && (
        <>
          <dl className="ins-meals">
            {nutrients.map((n) => (
              <div key={n.key}>
                <dt>{metrics[n.key]}</dt>
                <dd>
                  {n.total.toLocaleString("en-US", {
                    maximumFractionDigits: 2,
                  })}
                  {n.key === "calories" ? " kcal" : " g"}
                </dd>
                <small>
                  {n.count} of {count} logged
                </small>
              </div>
            ))}
          </dl>
          <small>Totals include only values you entered.</small>
        </>
      )}
    </section>
  );
}

export function PlannerInsights({
  items,
  money,
  logs,
  shelf,
  categories,
  goals,
  snapshots,
  saveGoals,
  weeklyGoals,
  children,
}: Props) {
  const today = TODAY;
  const week = useMemo(() => plannerWeek(items, today), [items, today]);
  const previous = useMemo(
    () => plannerWeek(items, addDays(today, -7)),
    [items, today],
  );
  const weekly = moneySummary(money.entries, week.first, today);
  return (
    <div className="ins-layout">
      <div>
        <PlannerTime week={week} previous={previous} />
        <MealOverview logs={logs} first={week.first} />
        {weeklyGoals}
      </div>
      <div>
        <InsightGoals
          goals={goals}
          saveGoals={saveGoals}
          categories={categories}
          source={{ week, today, spent: weekly.spent, shelf, snapshots }}
        />
        <Spending money={money} week={week} weekly={weekly} />
        {children}
      </div>
    </div>
  );
}
