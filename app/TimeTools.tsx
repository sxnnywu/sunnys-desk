"use client";

import WhenField from "./WhenField";
import { clockText as clock } from "../lib/picker";
import { useMemo, useState } from "react";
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
  time,
  timeRange,
  TODAY,
  type Item,
} from "../lib/planner";
import {
  boundariesFor,
  editRules,
  routineTimes,
  sleepMinutes,
  weekday,
  type Boundary,
} from "../lib/boundaries";
import "./timeTools.css";
import type { NestedGroup } from "../lib/nested";
import type { Schedule } from "../lib/schedule";
import { NestedList } from "./NestedRoutines";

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
        <span>{timeRange(item, items)}</span>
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
                {time(start)}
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

function asMinutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function Routines({
  date,
  items,
  rules,
  schedule,
  save,
  itemsFor,
  nestedFor,
  toggleNested,
}: {
  date: string;
  items: Item[];
  rules: Boundary[];
  schedule?: Schedule;
  save: (rule: Boundary) => void;
  itemsFor: (date: string) => Item[];
  nestedFor?: (rules: Boundary[], day: string) => NestedGroup[];
  toggleNested?: (id: string) => void;
}) {
  const tomorrow = addDays(date, 1);
  const current = routineTimes(rules, date, schedule);
  const following = routineTimes(rules, tomorrow, schedule);
  const previous = routineTimes(rules, addDays(date, -1), schedule);
  const [rise, setRise] = useState(clock(current.wake));
  const [evening, setEvening] = useState(clock(current.wind));
  const [night, setNight] = useState(clock(current.bed));
  const [preserve, setPreserve] = useState(true);
  const [scope, setScope] = useState("once");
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
  // Times after midnight belong to the preceding evening in this editor.
  const bedtime = (t: string) => {
    const value = asMinutes(t);
    return value < 720 ? value + 1440 : value;
  };
  const wake = asMinutes(rise);
  const bed = bedtime(night);
  const down =
    asMinutes(evening) + (asMinutes(evening) + 1440 < bed ? 1440 : 0);
  const sleep = sleepMinutes(date, current.bed, following.wake, schedule);
  const morningChanged = wake !== current.wake;
  const bedtimeChanged = bed !== current.bed;
  const nightChanged = bedtimeChanged || down !== current.wind;
  const changed = !!days || morningChanged || nightChanged;
  const repeatCurrent = !!days && !morningChanged && !nightChanged;
  const adjustNext = bedtimeChanged || (repeatCurrent && bed !== 1440);
  const checkNext = adjustNext || (nightChanged && bed > 1440);
  const setNightTime = (t: string) => {
    if (t) {
      const minutes = bed - down;
      setEvening(
        clock(
          bedtime(t) - (minutes > 0 ? minutes : current.bed - current.wind),
        ),
      );
    }
    setNight(t);
  };
  const rule: Boundary = {
    date,
    weekdays: days,
    ...((morningChanged || (repeatCurrent && !adjustNext)) && { wake }),
    ...((nightChanged || repeatCurrent) && { wind: down, bed }),
    ...(adjustNext &&
      (preserve
        ? { sleep }
        : days
          ? { sleep: null }
          : { nextWake: following.wake })),
  };
  const clockValid =
    wake > 0 &&
    wake + current.morningMinutes <= 1440 &&
    down >= wake + current.morningMinutes &&
    down < bed &&
    bed < 2160 &&
    wake > previous.bed - 1440;
  const updated = clockValid ? editRules(rules, rule) : rules;
  const next = routineTimes(updated, tomorrow, schedule);
  const nextSleep = clockValid
    ? sleepMinutes(date, bed, next.wake, schedule)
    : 0;
  const conflictingWake =
    days &&
    days.length > 1 &&
    morningChanged &&
    bedtimeChanged &&
    preserve &&
    next.wake !== wake;
  // A later exception can make a repeated night end after the next
  // morning starts. Check one week plus dates with explicit exceptions.
  const badDay =
    days &&
    clockValid &&
    [
      ...Array.from({ length: 7 }, (_, i) => addDays(date, i + 2)),
      ...rules.flatMap((rule) =>
        rule.date > tomorrow ? [rule.date, addDays(rule.date, 1)] : [],
      ),
    ].find((d) => {
      const prev = addDays(d, -1);
      if (!days.includes(weekday(d)) && !days.includes(weekday(prev)))
        return false;
      const { wake, wind, morningMinutes } = routineTimes(updated, d, schedule);
      return (
        wake <= Math.max(0, routineTimes(updated, prev, schedule).bed - 1440) ||
        wake + morningMinutes > Math.min(wind, 1440)
      );
    });
  const valid =
    clockValid &&
    !badDay &&
    !conflictingWake &&
    nextSleep > 0 &&
    next.wake > 0 &&
    next.wake + next.morningMinutes <= Math.min(next.wind, 1440);
  // Collect the following week of repeat instances, including next Monday
  // after a Sunday night. Group once so every keystroke stays inexpensive.
  const upcoming = useMemo(() => {
    const plan = new Map(items.map((item) => [item.id, item]));
    for (const n of days ? [1, 7, 8] : [1]) {
      for (const item of itemsFor(addDays(date, n))) plan.set(item.id, item);
    }
    const groups = new Map<string, Item[]>();
    for (const item of plan.values()) {
      if (item.kind === "routine" || item.date < date) continue;
      if (!groups.has(item.date)) groups.set(item.date, []);
      groups.get(item.date)!.push(item);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  }, [items, itemsFor, date, scope]);
  const clashes: {
    item: Item;
    range: string;
    early: boolean;
    end: number | null;
  }[] = [];
  let blocked = false;
  if (valid)
    for (const [day, entries] of upcoming) {
      const same = day === date || !!days?.includes(weekday(day));
      const after =
        day === tomorrow ||
        (day > date && !!days?.includes(weekday(addDays(day, -1))));
      if (!same && !(after && checkNext)) continue;
      const protectedTime = boundariesFor(updated, day, schedule);
      const all = [...entries, ...protectedTime];
      for (const item of entries) {
        const slot =
          item.start !== null && effectiveEnd(item, all) === null
            ? { ...item, end: item.start + 1 }
            : item;
        const hits = conflicts(all, slot).filter((i) => i.kind === "routine");
        if (!hits.length) continue;
        if (nestedFor && !blocked) {
          const before = conflicts(
            [...entries, ...boundariesFor(rules, day, schedule)],
            slot,
          );
          blocked = hits.some((hit) => {
            if (
              before.some((i) => i.id === hit.id) ||
              hit.id.startsWith("sleep-")
            )
              return false;
            const parentDate = hit.id.startsWith("wind-carry-")
              ? addDays(day, -1)
              : day;
            const parent = hit.id.startsWith("wind-")
              ? "wind-down"
              : "screen-free-morning";
            return nestedFor(updated, parentDate).some(
              (g) => g.parent === parent,
            );
          });
        }
        const early = hits.some(
          (i) =>
            i.id === "morning-" + day ||
            i.id === "sleep-" + day ||
            i.id === "wind-carry-" + day,
        );
        if (
          early
            ? !(
                (same && (morningChanged || repeatCurrent || day === date)) ||
                (after && checkNext)
              )
            : !same
        )
          continue;
        clashes.push({
          item,
          range: timeRange(item, all),
          early,
          end: effectiveEnd(item, all),
        });
      }
    }
  const suggestedWake =
    Math.min(
      ...clashes
        .filter((c) => c.early && c.item.date === date)
        .map((c) => c.item.start!),
    ) - current.morningMinutes;
  const suggestedWind = Math.max(
    ...clashes
      .filter((c) => !c.early && c.item.date === date)
      .map((c) => c.end!),
  );
  const latestWake =
    Math.min(
      ...clashes
        .filter((c) => c.early && c.item.date === tomorrow)
        .map((c) => c.item.start!),
    ) - next.morningMinutes;
  const earlierBed = bed - (next.wake - latestWake);
  const sessions = valid ? nestedFor?.(updated, date) : undefined;
  const morning = sessions?.find(
    (group) => group.parent === "screen-free-morning",
  );
  const eveningGroup = sessions?.find((group) => group.parent === "wind-down");
  const nextMorning =
    valid && next.wake !== following.wake
      ? nestedFor?.(updated, tomorrow).find(
          (group) => group.parent === "screen-free-morning",
        )
      : undefined;

  return (
    <section className="tt">
      <Day date={date} note={days ? "From this day" : "This day only"} />
      <div className="tt-routine">
        <label>
          <Sunrise size={19} /> Wake up
          <WhenField
            kind="time"
            title="Wake up"
            required
            value={rise}
            change={setRise}
          />
        </label>
        <div className="tt-protected">
          <Headphones size={17} />
          <div>
            <strong>Screen-free morning</strong>
            <p>
              {wake > 0 && wake + current.morningMinutes <= 1440
                ? `${time(wake)} – ${time(wake + current.morningMinutes)} · `
                : ""}
              Podcasts allowed
            </p>
          </div>
        </div>
        <NestedList group={morning} toggle={toggleNested} preview={changed} />
      </div>
      <div className="tt-routine">
        <label>
          <Moon size={18} /> Bedtime
          <WhenField
            kind="time"
            title="Bedtime"
            required
            value={night}
            change={setNightTime}
          />
        </label>
        <label className="tt-wind">
          Start winding down
          <WhenField
            kind="time"
            title="Start winding down"
            required
            value={evening}
            change={setEvening}
          />
        </label>
        {clockValid && (
          <p>
            {duration(bed - down)} of wind-down
            {down >= 1440 ? " after midnight" : ""}
          </p>
        )}
        <NestedList
          group={eveningGroup}
          toggle={toggleNested}
          preview={changed}
        />
        <label className="tt-duration">
          <input
            type="checkbox"
            aria-label="Preserve sleep duration"
            checked={preserve}
            onChange={(e) => setPreserve(e.target.checked)}
          />
          Keep {duration(sleep)} of sleep when bedtime moves
        </label>
        {valid && (
          <div className="tt-protected tt-next" aria-live="polite">
            <Moon size={17} />
            <div>
              <strong>
                {label(tomorrow)} · Wake at {time(next.wake)}
              </strong>
              <p>
                {duration(nextSleep)} of sleep · Screen-free until{" "}
                {time(next.wake + next.morningMinutes)}
              </p>
              {adjustNext && preserve && nextSleep !== sleep && (
                <p>A one-day exception keeps this wake time.</p>
              )}
            </div>
          </div>
        )}
        <NestedList group={nextMorning} preview />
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
          From {label(date)} on{" "}
          {days.length === 7
            ? "every day"
            : days
                .map(
                  (d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d],
                )
                .join(", ")}
          . {rule.wake !== undefined && "Wake at " + time(wake) + ". "}
          {rule.wind !== undefined &&
            "Wind down at " + time(down) + " and sleep at " + time(bed) + ". "}
          {adjustNext &&
            (preserve
              ? "Keep " + duration(sleep) + " of sleep. "
              : "Use each morning’s scheduled wake time. ")}
          Later single-day exceptions stay in place.
        </div>
      )}
      {!valid ? (
        <p className="tt-note" role="alert">
          {conflictingWake
            ? "Uncheck the sleep duration option to use the wake time you entered on consecutive mornings."
            : badDay
              ? "This timing overlaps another routine on " +
                label(badDay) +
                ". Change that day first or use This day only."
              : !clockValid
                ? "Choose a wake time after sleep and leave enough time for your morning before wind-down."
                : "Bedtime must be before the next wake time. Leave enough time for your morning before wind-down."}
        </p>
      ) : (
        clashes.length > 0 && (
          <div className="tt-clash" role="status">
            <strong>
              <TriangleAlert size={16} /> Overlapping plans
            </strong>
            {clashes.slice(0, 6).map(({ item, range }) => (
              <p key={item.id}>
                {(days || item.date !== date) && label(item.date) + " · "}
                {item.title} · {range}
              </p>
            ))}
            {clashes.length > 6 && <p>{clashes.length - 6} more overlaps</p>}
            <p>
              {blocked
                ? "Choose a protected time that leaves these plans free."
                : "Your appointments will stay in place."}
            </p>
            {suggestedWake > Math.max(0, previous.bed - 1440) &&
              suggestedWake < wake && (
                <button onClick={() => setRise(clock(suggestedWake))}>
                  Wake at {time(suggestedWake)}
                </button>
              )}
            {suggestedWind > down && suggestedWind < bed && (
              <button onClick={() => setEvening(clock(suggestedWind))}>
                Wind down at {time(suggestedWind)}
              </button>
            )}
            {bedtimeChanged &&
              preserve &&
              earlierBed >= 720 &&
              earlierBed < bed &&
              earlierBed - (bed - down) >= wake + current.morningMinutes && (
                <button onClick={() => setNightTime(clock(earlierBed))}>
                  Sleep at {time(earlierBed)}
                </button>
              )}
            {bedtimeChanged &&
              preserve &&
              latestWake >= following.wake &&
              latestWake < next.wake && (
                <button onClick={() => setPreserve(false)}>
                  Keep {time(following.wake)} wake-up
                </button>
              )}
          </div>
        )
      )}
      <button
        className="btn primary"
        disabled={!valid || !changed || blocked}
        onClick={() => save(rule)}
      >
        {blocked
          ? "Choose another time"
          : valid && clashes.length
            ? "Save with overlap"
            : days
              ? "Save repeating routines"
              : "Save for " + label(date)}
      </button>
    </section>
  );
}
