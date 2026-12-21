"use client";

import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  Headphones,
  Moon,
  PenLine,
  Sunrise,
  TriangleAlert,
} from "lucide-react";
import {
  addDays,
  capacity,
  conflicts,
  dayItems,
  duration,
  effectiveEnd,
  label,
  NOW,
  routines,
  time,
  timeRange,
  TODAY,
  type Item,
} from "../lib/planner";
import { applyBoundary, weekday, type Boundary } from "../lib/boundaries";
import "./timeTools.css";

type Props = {
  date: string;
  items: Item[];
  apply: (items: Item[], message: string) => void;
  edit?: (item: Item) => void;
};

function Day({ date, note }: { date: string; note: string }) {
  return (
    <div className="tt-date">
      <CalendarDays size={15} />
      {label(date, { weekday: "long", month: "short", day: "numeric" })}
      <span>·</span> {note}
    </div>
  );
}

function Reservation({
  item,
  items,
  apply,
  open,
  edit,
}: Props & { item: Item; open: ReturnType<typeof capacity> }) {
  const [choice, setChoice] = useState<number>();
  const placed = item.start !== null;
  const minutes = item.minutes ?? 0;
  const reading = item.category === "Learning";
  const slots = open.gaps
    .filter(({ start, end }) => end - start >= minutes)
    .map(({ start }) => start);
  const wind = items.find((i) => i.id === "wind-" + item.date);
  if (
    reading &&
    wind?.start != null &&
    wind.end != null &&
    wind.end - wind.start >= minutes &&
    (item.date !== TODAY || wind.start >= NOW) &&
    !conflicts(items, { ...item, start: wind.start, end: wind.start + minutes })
      .length
  ) {
    slots.push(wind.start);
  }
  const chosen =
    choice !== undefined && slots.includes(choice) ? choice : slots[0];
  function update() {
    const start = placed ? null : chosen;
    const end = start === null ? null : start + minutes;
    apply(
      items.map((i) => (i.id === item.id ? { ...i, start, end } : i)),
      start === null
        ? `${item.title} returned to flexible time`
        : `${item.title} placed at ${time(start)}`,
    );
  }
  return (
    <div className="tt-reservation">
      <div className="tt-reservation-title">
        {reading ? <BookOpen size={16} /> : <PenLine size={16} />}
        {edit ? (
          <button
            type="button"
            aria-label={`Edit ${item.title}`}
            onClick={() => edit(item)}
          >
            <strong>{item.title}</strong>
          </button>
        ) : (
          <strong>{item.title}</strong>
        )}
        <span>{minutes ? duration(minutes) : "No duration"}</span>
      </div>
      {placed ? (
        <span>
          {timeRange(item, items)}
          {item.start === wind?.start ? " · Wind-down" : ""}
        </span>
      ) : (
        <label className="tt-slot">
          <select
            aria-label={`Start time for ${item.title}`}
            value={chosen ?? ""}
            disabled={!slots.length || !minutes}
            onChange={(e) => setChoice(Number(e.target.value))}
          >
            {!slots.length && <option value="">No slot</option>}
            {slots.map((start) => (
              <option key={start} value={start}>
                {start === wind?.start ? "Wind-down" : time(start)}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      )}
      <button
        className={placed ? "btn" : "btn primary"}
        disabled={!placed && (!slots.length || !minutes)}
        aria-label={`${placed ? "Release" : "Place"} ${item.title}`}
        onClick={update}
      >
        {placed ? "Release" : "Place"}
      </button>
    </div>
  );
}

export function Available(props: Props) {
  const { date, items } = props;
  const open = capacity(items, date);
  const { total, reserved, free, gaps, until } = open;
  const longest = Math.max(0, ...gaps.map(({ end, start }) => end - start));
  const flexible = dayItems(items, date).filter(
    (i) => i.kind === "flex" && !i.completed,
  );
  return (
    <section className="tt">
      <Day
        date={date}
        note={
          date < TODAY ? "Past day" : duration(open.committed) + " committed"
        }
      />
      <div className="tt-equation">
        <div>
          <strong>{duration(total)}</strong>Open
        </div>
        <span>−</span>
        <div>
          <strong>{duration(reserved)}</strong>Reserved
        </div>
        <span>=</span>
        <div>
          <strong>{duration(Math.abs(free))}</strong>
          {free < 0 ? "Short" : "Unclaimed"}
        </div>
      </div>
      {open.uncertain && (
        <p className="tt-note">
          This estimate excludes plans with missing times or durations.
        </p>
      )}
      <div>
        <div className="tt-section">
          <strong>
            {gaps.length === 1 ? "1 gap" : gaps.length + " gaps"} before{" "}
            {time(until)}
          </strong>
          {longest > 0 && <span>Longest · {duration(longest)}</span>}
        </div>
        {gaps.map(({ start, end }) => (
          <div key={start} className="tt-gap">
            <span>
              {time(start)} – {time(end)}
            </span>
            <div>
              <span style={{ width: ((end - start) / longest) * 100 + "%" }} />
            </div>
            <strong>{duration(end - start)}</strong>
          </div>
        ))}
        {!gaps.length && (
          <p className="tt-note">No open time left on this day.</p>
        )}
      </div>
      {date >= TODAY && flexible.length > 0 && (
        <div>
          <div className="tt-section">
            <strong>Flexible time</strong>
          </div>
          {flexible.map((item) => (
            <Reservation key={item.id} {...props} item={item} open={open} />
          ))}
          <p className="tt-note">
            Place an activity or leave the gap open. Only unplaced minutes count
            as reserved.
          </p>
        </div>
      )}
    </section>
  );
}

function clock(minutes: number) {
  return (
    String(Math.floor(minutes / 60)).padStart(2, "0") +
    ":" +
    String(minutes % 60).padStart(2, "0")
  );
}

function asMinutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function Routines({
  date,
  items,
  rules,
  save,
  itemsFor,
}: {
  date: string;
  items: Item[];
  rules: Boundary[];
  save: (rule: Boundary) => void;
  itemsFor: (date: string) => Item[];
}) {
  const [sleep, morning, wind] = routines(date).map(
    (rule) => items.find((i) => i.id === rule.id) ?? rule,
  );
  const [rise, setRise] = useState(clock(morning.start ?? 420));
  const [evening, setEvening] = useState(clock(wind.start ?? 1380));
  const [scope, setScope] = useState("once");
  const wake = asMinutes(rise);
  const down = asMinutes(evening);
  const valid = wake > 0 && down >= wake + 60 && down < 1440;
  const changed =
    scope !== "once" || wake !== morning.start || down !== wind.start;
  const days =
    scope === "daily"
      ? [0, 1, 2, 3, 4, 5, 6]
      : scope === "week"
        ? [weekday(date)]
        : scope === "group"
          ? weekday(date) < 5
            ? [0, 1, 2, 3, 4]
            : [5, 6]
          : undefined;
  const rule = { date, wake, wind: down, weekdays: days };
  const updated = [
    { ...sleep, end: wake },
    { ...morning, start: wake, end: wake + 60 },
    { ...wind, start: down },
  ];
  const other = items.filter((i) => !updated.some((rule) => i.id === rule.id));
  const early = [
    ...conflicts(other, updated[0]),
    ...conflicts(other, updated[1]),
  ];
  const late = conflicts(other, updated[2]);
  const clashes = [...new Set([...early, ...late])];
  // Include future recurring items in the preview even before visiting next week.
  const upcoming =
    valid && days
      ? applyBoundary(itemsFor(addDays(date, 7)), rules, rule).items
      : [];
  const futureClashes = upcoming.filter(
    (i) =>
      i.kind !== "routine" &&
      i.date > date &&
      days?.includes(weekday(i.date)) &&
      !rules.some((r) => !r.weekdays && r.date === i.date) &&
      conflicts(upcoming, i).some((other) => other.kind === "routine"),
  );
  const allClashes = [...clashes, ...futureClashes];
  const suggestedWake = Math.min(...early.map((item) => item.start!)) - 60;
  const suggestedWind = Math.max(
    ...late.map((item) => effectiveEnd(item, items)!),
  );

  return (
    <section className="tt">
      <Day date={date} note={days ? "From this day" : "This day only"} />
      <div className="tt-routine">
        <label>
          <Sunrise size={19} /> Wake up
          <input
            type="time"
            aria-label="Wake up"
            value={rise}
            onChange={(e) => setRise(e.target.value)}
          />
        </label>
        {wake > 0 && (
          <p>
            {duration(wake)} of sleep from midnight{" "}
            {wake !== 420 && (
              <button onClick={() => setRise("07:00")}>Restore 7h</button>
            )}
          </p>
        )}
        <div className="tt-protected">
          <Headphones size={17} />
          <div>
            <strong>Screen-free morning</strong>
            <p>
              {wake > 0 && wake <= 1380
                ? `${time(wake)} – ${time(wake + 60)} · `
                : ""}
              Podcasts allowed
            </p>
          </div>
        </div>
      </div>
      <div className="tt-routine">
        <label>
          <Moon size={18} /> Start winding down
          <input
            type="time"
            aria-label="Start winding down"
            value={evening}
            onChange={(e) => setEvening(e.target.value)}
          />
        </label>
        {down > 0 && <p>{duration(1440 - down)} protected before midnight</p>}
      </div>
      <label className="tt-scope">
        Apply to
        <select
          aria-label="Apply routines to"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="once">This day only</option>
          <option value="week">Every {label(date, { weekday: "long" })}</option>
          <option value="group">
            {weekday(date) < 5 ? "Weekdays" : "Weekends"}
          </option>
          <option value="daily">Every day</option>
        </select>
      </label>
      {days && valid && (
        <div className="tt-note">
          From {label(date)}, wake at {time(wake)} and wind down at {time(down)}{" "}
          on{" "}
          {days.length === 7
            ? "every day"
            : days
                .map(
                  (d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d],
                )
                .join(", ")}
          . Later single-day exceptions stay in place.
        </div>
      )}
      {!valid ? (
        <p className="tt-note" role="alert">
          Choose a wake time after midnight and allow an hour for your morning
          before wind-down.
        </p>
      ) : (
        allClashes.length > 0 && (
          <div className="tt-clash" role="status">
            <strong>
              <TriangleAlert size={16} /> Overlapping plans
            </strong>
            {allClashes.map((i) => (
              <p key={i.id}>
                {days && label(i.date) + " · "}
                {i.title} · {timeRange(i, i.date === date ? items : upcoming)}
              </p>
            ))}
            <p>Your appointments will stay in place.</p>
            {!!early.length && suggestedWake > 0 && (
              <button onClick={() => setRise(clock(suggestedWake))}>
                Wake at {time(suggestedWake)}
              </button>
            )}
            {!!late.length && suggestedWind < 1440 && (
              <button onClick={() => setEvening(clock(suggestedWind))}>
                Wind down at {time(suggestedWind)}
              </button>
            )}
          </div>
        )
      )}
      <button
        className="btn primary"
        disabled={!valid || !changed}
        onClick={() => save(rule)}
      >
        {valid && allClashes.length
          ? "Save with overlap"
          : days
            ? "Save repeating routines"
            : "Save for " + label(date)}
      </button>
    </section>
  );
}
