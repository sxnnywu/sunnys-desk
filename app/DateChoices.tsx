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
type View = "days" | "months" | "years";
const yearsPerPage = 12;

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
  const [view, setView] = useState<View>("days");
  const active = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (moveFocus.current) active.current?.focus();
    moveFocus.current = false;
  }, [cursor, view]);

  const [year, month] = cursor.split("-").map(Number);
  const firstYear = Number(min.slice(0, 4));
  const lastYear = Number(max.slice(0, 4));
  const years = view === "years";
  const pageStart =
    firstYear + Math.floor((year - firstYear) / yearsPerPage) * yearsPerPage;
  const pageEnd = Math.min(lastYear, pageStart + yearsPerPage - 1);
  const pageSize = years ? yearsPerPage * 12 : view === "months" ? 12 : 1;
  const unit = years
    ? `${yearsPerPage} years`
    : view === "months"
      ? "year"
      : "month";
  const first = monday(cursor.slice(0, 8) + "01");
  const past = max <= TODAY;
  const shortcuts: [string, string][] = [
    ["Today", TODAY],
    [past ? "Yesterday" : "Tomorrow", addDays(TODAY, past ? -1 : 1)],
    [past ? "Last week" : "Next week", addDays(TODAY, past ? -7 : 7)],
  ];

  // Browsing months or years never commits a date. Return to the day grid
  // with the same day of the month, or the closest available one.
  function show(nextView: View, day = cursor) {
    moveFocus.current = true;
    setView(nextView);
    setCursor(clamp(day));
  }

  function navigate(e: KeyboardEvent<HTMLButtonElement>, day: string) {
    const columns = years ? 4 : view === "months" ? 3 : 7;
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -columns,
      ArrowDown: columns,
    };
    let next: string;
    if (e.key in step)
      next =
        view === "days"
          ? addDays(day, step[e.key])
          : shiftMonth(day, step[e.key] * (years ? 12 : 1));
    else if (e.key === "Home" || e.key === "End") {
      const end = e.key === "End";
      if (years)
        next = shiftMonth(day, ((end ? pageEnd : pageStart) - year) * 12);
      else if (view === "months")
        next = shiftMonth(day, (end ? 12 : 1) - month);
      else next = addDays(monday(day), end ? 6 : 0);
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      const size = view === "days" && e.shiftKey ? 12 : pageSize;
      next = shiftMonth(day, e.key === "PageUp" ? -size : size);
    } else return;
    e.preventDefault();
    e.stopPropagation();
    if (clamp(next) !== cursor) show(view, next);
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
        <button
          type="button"
          className="dc-jump"
          aria-label={`Choose month, ${months[month - 1]}`}
          aria-expanded={view === "months"}
          onClick={() => show(view === "months" ? "days" : "months")}
        >
          {months[month - 1]}
          <ChevronDown size={13} aria-hidden />
        </button>
        <button
          type="button"
          className="dc-jump"
          aria-label={`Choose year, ${year}`}
          aria-expanded={years}
          onClick={() => show(years ? "days" : "years")}
        >
          {year}
          <ChevronDown size={13} aria-hidden />
        </button>
        <button
          type="button"
          className="dc-prev"
          aria-label={`Previous ${unit}`}
          disabled={
            years
              ? pageStart === firstYear
              : view === "months"
                ? year === firstYear
                : cursor.slice(0, 7) === min.slice(0, 7)
          }
          onClick={() => setCursor(clamp(shiftMonth(cursor, -pageSize)))}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="dc-next"
          aria-label={`Next ${unit}`}
          disabled={
            years
              ? pageEnd === lastYear
              : view === "months"
                ? year === lastYear
                : cursor.slice(0, 7) === max.slice(0, 7)
          }
          onClick={() => setCursor(clamp(shiftMonth(cursor, pageSize)))}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {years ? `${pageStart}–${pageEnd}` : `${months[month - 1]} ${year}`}
      </span>
      {view !== "days" ? (
        <div
          className={years ? "dc-options dc-years" : "dc-options"}
          role="group"
          aria-label={years ? "Years" : "Months"}
        >
          {Array.from(
            { length: years ? yearsPerPage : months.length },
            (_, i) => {
              const offset = years
                ? (pageStart + i - year) * 12
                : i + 1 - month;
              const day = shiftMonth(cursor, offset);
              const digits = years ? 4 : 7;
              const label = years ? String(pageStart + i) : months[i];
              return (
                <button
                  key={label}
                  type="button"
                  ref={offset === 0 ? active : undefined}
                  tabIndex={offset === 0 ? 0 : -1}
                  aria-label={label}
                  aria-pressed={offset === 0}
                  disabled={
                    day.slice(0, digits) !== clamp(day).slice(0, digits)
                  }
                  onKeyDown={(e) => navigate(e, day)}
                  onClick={() => show("days", day)}
                >
                  {years ? label : label.slice(0, 3)}
                </button>
              );
            },
          )}
        </div>
      ) : (
        <div className="dc-grid" role="group" aria-label="Calendar days">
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
      )}
    </div>
  );
}
