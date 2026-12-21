"use client";

import { useMemo, useState } from "react";
import {
  addDays,
  duration,
  label,
  monday,
  TODAY,
  type Item,
} from "../lib/planner";
import { plannerTime } from "../lib/plannerInsights";
import { RowMotion } from "./RowMotion";
import "./plannerInsights.css";

const periods = ["Today", "This week"] as const;
const shortDate = (date: string) =>
  label(date, { month: "short", day: "numeric" });

export function PlannerInsights({ items }: { items: Item[] }) {
  const [period, setPeriod] = useState<(typeof periods)[number]>("This week");
  const week = period === "This week";
  const first = week ? monday(TODAY) : TODAY;
  const last = week ? addDays(first, 6) : first;
  const { minutes, scheduled, estimated, categories, overlaps } = useMemo(
    () => plannerTime(items, first, last),
    [items, first, last],
  );
  return (
    <section className="ex-paper planner-time" aria-label="Planner time">
      <div className="ex-between planner-time-head">
        <div>
          <h2>Time allocation</h2>
          <p key={period}>
            Planner ·{" "}
            {week ? shortDate(first) + " – " + shortDate(last) : label(first)}
          </p>
        </div>
        <div className="ex-switch" role="group" aria-label="Time period">
          {periods.map((choice) => (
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
        className="planner-time-data"
        watch={[period, items]}
        selector="li"
        resize
      >
        {minutes > 0 ? (
          <>
            <div className="planner-time-total" aria-live="polite">
              <strong key={period}>{duration(minutes)}</strong>
              <span>
                {scheduled && estimated
                  ? duration(scheduled) +
                    " scheduled · " +
                    duration(estimated) +
                    " estimated"
                  : estimated
                    ? "estimated"
                    : "scheduled"}
              </span>
            </div>
            <div className="planner-time-bar" key={period} aria-hidden="true">
              {categories.map((row) => (
                <span
                  key={row.category}
                  data-cat={row.category}
                  style={{ flex: row.minutes }}
                />
              ))}
            </div>
            <ul>
              {categories.map((row) => {
                const share = Math.round((row.minutes / minutes) * 100);
                return (
                  <li key={row.category} data-cat={row.category}>
                    <b>{row.category}</b>
                    <span>
                      {duration(row.minutes)}
                      {scheduled > 0 && row.estimated > 0 && (
                        <small>
                          {row.scheduled > 0
                            ? duration(row.estimated) + " est."
                            : "Estimated"}
                        </small>
                      )}
                    </span>
                    <small>{share || "<1"}%</small>
                  </li>
                );
              })}
            </ul>
            {estimated > 0 && (
              <p>
                For plans without an end time, estimates match the calendar
                blocks.
              </p>
            )}
            {overlaps && (
              <p>
                Overlaps count once. Categories share that time equally.
                {estimated > 0 &&
                  " Scheduled blocks take priority over estimates."}
              </p>
            )}
          </>
        ) : (
          <p role="status">
            No timed plans {period.toLowerCase()}. Give an item a start time in
            Planner to see it here.
          </p>
        )}
      </RowMotion>
    </section>
  );
}
