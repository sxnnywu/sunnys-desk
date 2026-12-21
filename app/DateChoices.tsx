"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, monday, TODAY } from "../lib/planner";
import "./dateChoices.css";

const weekdays = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2000, i, 1)).toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  }),
);
const fullDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "full",
  timeZone: "UTC",
});
const nameOf = (day: string) => fullDate.format(Date.parse(day + "T00:00:00Z"));

// Retain the day when paging, clamping Jan 31 to the last day of February.
function shiftMonth(day: string, offset: number) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + offset, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export default function DateChoices({
  value,
  anchor,
  min,
  max,
  choose,
}: {
  value: string;
  anchor?: string;
  min: string;
  max: string;
  choose: (iso: string) => void;
}) {
  const clamp = (d: string) => (d < min ? min : d > max ? max : d);
  const [cursor, setCursor] = useState(() => clamp(value || anchor || TODAY));
  const active = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (moveFocus.current) active.current?.focus();
    moveFocus.current = false;
  }, [cursor]);

  const [year, month] = cursor.split("-").map(Number);
  const firstYear = Number(min.slice(0, 4));
  const lastYear = Number(max.slice(0, 4));
  const first = monday(cursor.slice(0, 8) + "01");
  const past = max <= TODAY;
  const shortcuts: [string, string][] = [
    ["Today", TODAY],
    [past ? "Yesterday" : "Tomorrow", addDays(TODAY, past ? -1 : 1)],
    [past ? "Last week" : "Next week", addDays(TODAY, past ? -7 : 7)],
  ];

  function navigate(e: KeyboardEvent<HTMLButtonElement>, day: string) {
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let next: string;
    if (e.key in step) next = addDays(day, step[e.key]);
    else if (e.key === "Home") next = monday(day);
    else if (e.key === "End") next = addDays(monday(day), 6);
    else if (e.key === "PageUp" || e.key === "PageDown")
      next = shiftMonth(
        day,
        (e.key === "PageUp" ? -1 : 1) * (e.shiftKey ? 12 : 1),
      );
    else return;
    e.preventDefault();
    e.stopPropagation();
    next = clamp(next);
    if (next !== cursor) {
      moveFocus.current = true;
      setCursor(next);
    }
  }

  return (
    <div className="date-choices">
      <div className="dc-shortcuts">
        {shortcuts.map(([text, day]) => (
          <button
            key={text}
            type="button"
            disabled={day !== clamp(day)}
            title={nameOf(day)}
            onClick={() => choose(day)}
          >
            {text}
          </button>
        ))}
      </div>
      <div className="dc-nav">
        <span className="dc-jump">
          {months[month - 1]}
          <ChevronDown size={13} aria-hidden />
          <select
            aria-label="Month"
            value={month}
            onChange={(e) =>
              setCursor(
                clamp(shiftMonth(cursor, Number(e.target.value) - month)),
              )
            }
          >
            {months.map((text, i) => {
              const key = year + "-" + String(i + 1).padStart(2, "0");
              return (
                <option
                  key={text}
                  value={i + 1}
                  disabled={key < min.slice(0, 7) || key > max.slice(0, 7)}
                >
                  {text}
                </option>
              );
            })}
          </select>
        </span>
        <span className="dc-jump">
          {year}
          <ChevronDown size={13} aria-hidden />
          <select
            aria-label="Year"
            value={year}
            onChange={(e) =>
              setCursor(
                clamp(shiftMonth(cursor, (Number(e.target.value) - year) * 12)),
              )
            }
          >
            {Array.from({ length: lastYear - firstYear + 1 }, (_, i) => (
              <option key={i}>{firstYear + i}</option>
            ))}
          </select>
        </span>
        <button
          type="button"
          aria-label="Previous month"
          disabled={cursor.slice(0, 7) === min.slice(0, 7)}
          onClick={() => setCursor(clamp(shiftMonth(cursor, -1)))}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Next month"
          disabled={cursor.slice(0, 7) === max.slice(0, 7)}
          onClick={() => setCursor(clamp(shiftMonth(cursor, 1)))}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      <div className="dc-grid" role="group" aria-label="Calendar days">
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {months[month - 1]} {year}
        </span>
        {weekdays.map((d) => (
          <span key={d} aria-hidden>
            {d}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const day = addDays(first, i);
          return (
            <button
              key={day}
              type="button"
              ref={day === cursor ? active : undefined}
              tabIndex={day === cursor ? 0 : -1}
              aria-label={nameOf(day)}
              aria-current={day === TODAY ? "date" : undefined}
              aria-pressed={day === value}
              data-day={day}
              className={
                day.slice(5, 7) !== cursor.slice(5, 7) ? "dc-other" : ""
              }
              disabled={day !== clamp(day)}
              onKeyDown={(e) => navigate(e, day)}
              onClick={() => choose(day)}
            >
              {Number(day.slice(-2))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
