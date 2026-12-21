import { useRef, useState, type KeyboardEvent } from "react";
import { NOW, time, duration } from "../lib/planner";
import { clockText, endMinute } from "../lib/picker";

const periods = ["Night", "Morning", "Afternoon", "Evening"];
const periodLength = 6 * 60;
const step = 15;

export default function TimeChoices({
  value,
  after,
  allowOvernight = false,
  today,
  choose,
}: {
  value: string;
  after?: number | null;
  allowOvernight?: boolean;
  today: boolean;
  choose: (value: string) => void;
}) {
  const [hour, minute] = value.split(":").map(Number);
  const current = value ? hour * 60 + minute : null;
  // Midnight is the end of the selected day when a start is set.
  const endOfDay = after != null && after > 0;
  const selected =
    current === 0 && endOfDay && !allowOvernight ? 1440 : current;
  const suggested =
    after == null
      ? today
        ? NOW
        : 9 * 60
      : allowOvernight
        ? (after + 30) % 1440
        : Math.min(after + 30, 1440);
  const valid = (t: number) =>
    after == null || t > after || (allowOvernight && t < after);
  const initial = selected !== null && valid(selected) ? selected : suggested;
  const [period, setPeriod] = useState(() =>
    Math.min(3, Math.floor(initial / periodLength)),
  );
  const grid = useRef<HTMLDivElement>(null);
  const first = period * periodLength;
  const times = Array.from({ length: 24 }, (_, i) => first + i * step);
  const target = Math.min(1440 - step, Math.floor(initial / step) * step);
  const active =
    times.includes(target) && valid(target) ? target : times.find(valid);

  function navigate(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const move: Record<string, number> = {
      ArrowDown: 4,
      ArrowUp: -4,
      ArrowRight: 1,
      ArrowLeft: -1,
    };
    if (!(e.key in move)) return;
    e.preventDefault();
    e.stopPropagation();
    const next = times[i] + move[e.key] * step;
    const t = allowOvernight ? (next + 1440) % 1440 : next;
    if (!valid(t) || t < 0 || t >= 1440) return;
    const page = Math.floor(t / periodLength);
    setPeriod(page);
    requestAnimationFrame(() =>
      (
        grid.current?.children[(t % periodLength) / step] as
          HTMLButtonElement | undefined
      )?.focus(),
    );
  }

  return (
    <>
      <div className="pf-hours" role="group" aria-label="Time of day">
        {periods.map((part, i) => (
          <button
            type="button"
            key={part}
            aria-label={part}
            aria-pressed={period === i}
            disabled={
              !allowOvernight &&
              !valid((i + 1) * periodLength - step) &&
              i !== 3
            }
            onClick={() => setPeriod(i)}
          >
            {part}
            <span>{time(i * periodLength).replace(":00", "")}</span>
          </button>
        ))}
      </div>
      <div
        ref={grid}
        className="pf-times"
        role="group"
        aria-label="Quarter hours"
      >
        {times.map((t, i) => {
          const end = endMinute(after ?? null, t, allowOvernight);
          const nextDay = allowOvernight && end >= 1440;
          return (
            <button
              type="button"
              key={t}
              aria-label={time(t)}
              aria-description={nextDay ? "Next day" : undefined}
              aria-pressed={selected === t}
              tabIndex={active === t ? 0 : -1}
              disabled={!valid(t)}
              title={
                valid(t) && after != null
                  ? (nextDay ? "Next day · " : "") + duration(end - after)
                  : undefined
              }
              onClick={() => choose(clockText(t))}
              onKeyDown={(e) => navigate(e, i)}
            >
              {time(t).slice(0, -3)}
              {nextDay && <small aria-hidden>+1d</small>}
            </button>
          );
        })}
      </div>
      {after != null && (
        <div
          className="pf-offsets"
          role="group"
          aria-label="Duration from start"
        >
          {[15, 30, 45, 60].map((n) => (
            <button
              type="button"
              key={n}
              disabled={!allowOvernight && after + n > 1440}
              title={
                after + n <= 1440
                  ? time(after + n)
                  : allowOvernight
                    ? time(after + n) + " next day"
                    : undefined
              }
              onClick={() => choose(clockText(after + n))}
            >
              +{duration(n)}
            </button>
          ))}
          {endOfDay && (
            <button
              type="button"
              aria-label="Midnight, 12:00 AM"
              aria-pressed={current === 0}
              tabIndex={active === undefined ? 0 : undefined}
              onClick={() => choose("00:00")}
            >
              Midnight
            </button>
          )}
        </div>
      )}
    </>
  );
}
