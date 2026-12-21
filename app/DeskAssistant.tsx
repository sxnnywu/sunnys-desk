"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Copy,
  Inbox,
  LockKeyhole,
  Moon,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import {
  addDays,
  duration,
  effectiveEnd,
  label,
  monday,
  time,
  type Item,
} from "../lib/planner";
import type { DeskClock } from "../lib/clock";
import {
  briefDay,
  briefWeek,
  moveDay,
  shelfFit,
  type BriefData,
} from "../lib/deskBrief";
import type { Intent } from "../lib/deskSuggestions";
import { suggestAroundRoutines } from "../lib/routinePlan";
import type { Reading } from "../lib/extrasData";
import { onDay } from "../lib/taskPlan";
import "./deskAssistant.css";

type Props = {
  data: BriefData;
  clock: DeskClock;
  shelf: Reading[];
  live: boolean;
  initialDate: string;
  initialIntent: Intent;
  pendingCount: number;
  syncing: boolean;
  verify: () => Promise<boolean>;
  applyChanges: (items: Item[], date: string) => void;
  openPlan: (item: Item, existing: boolean) => void;
  reviewRoutines: (date: string) => void;
  inbox: () => void;
  close: () => void;
};

const modes = [
  ["plan", "Plan my day", Sparkles],
  ["late", "Running late", Clock3],
  ["focus", "Focus time", Target],
] as const;
const lengths = { plan: 25, late: 30, focus: 60 };
const slot = (a: number, b: number) => time(a) + " – " + time(b);
const dayName = (d: string) => label(d, { weekday: "long" });
const briefDate = (d: string) => label(d, { month: "short", day: "numeric" });
const dayLabel = (d: string, today: string) =>
  d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : dayName(d);
function durationOptions(mode: Intent) {
  return mode === "plan"
    ? [10, 15, 20, 25, 30, 45, 60, 90]
    : [5, 10, 15, 20, 25, 30, 45, 60, 75, 90, 120, 150, 180];
}

function Ask({
  intent,
  date,
  minutes,
  week,
}: {
  intent: Intent;
  date: string;
  minutes: number;
  week: boolean;
}) {
  const [result, setResult] = useState("");
  const question = week
    ? "Use Sunny’s Desk to review the week of " +
      date +
      ". What needs attention, and which day has the most uninterrupted time?"
    : intent === "late"
      ? "I’m running " +
        minutes +
        " minutes late on " +
        date +
        ". Use Sunny’s Desk to suggest a new plan. Keep fixed events and routines in place and send the proposal for review."
      : intent === "focus"
        ? "Use Sunny’s Desk to find " +
          minutes +
          " uninterrupted minutes on " +
          date +
          ". Save room for my flexible plans and leave my calendar unchanged."
        : "Use Sunny’s Desk to plan " +
          date +
          ". Estimate " +
          minutes +
          " minutes for untimed tasks. Explain what won’t fit and send me a proposal to review.";
  return (
    <details className="da-ask">
      <summary>Ask ChatGPT, Dot or Codex</summary>
      <p>
        Paste this into your connected assistant. It can read your latest plan
        and send changes here for review.
      </p>
      <blockquote>{question}</blockquote>
      <button
        className="btn small"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(question);
            setResult("Copied");
          } catch {
            setResult("Select the text to copy it");
          }
        }}
      >
        {result === "Copied" ? <Check size={14} /> : <Copy size={14} />}
        {result || "Copy prompt"}
      </button>
    </details>
  );
}

export default function DeskAssistant(p: Props) {
  const { clock, data, initialDate, initialIntent, shelf } = p;
  const [date, setDate] = useState(initialDate);
  const [mode, modeChange] = useState<Intent>(initialIntent);
  const [durations, setDurations] = useState(lengths);
  const [weekView, setWeekView] = useState(false);
  const [skip, setSkip] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [focusFor, setFocusFor] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const minutes = durations[mode];
  const today = clock.today;
  const brief = useMemo(() => briefDay(data, date, clock), [data, date, clock]);
  const { day, rows, pool, current, next, waiting, goals, due, overlap } =
    brief;
  const week = useMemo(
    () => (weekView ? briefWeek(data, date, clock) : []),
    [data, date, clock, weekView],
  );
  const { plan, draft: routines } = useMemo(
    () =>
      suggestAroundRoutines(data, day, date, clock, { intent: mode, minutes }),
    [data, day, date, clock, mode, minutes],
  );
  const pick = useMemo(() => shelfFit(shelf, brief), [shelf, brief]);
  const byId = new Map(day.map((i) => [i.id, i]));
  const fixed = plan.fixed.map((id) => byId.get(id)!);
  const moves = plan.moves.filter((m) => !skip.includes(m.id));
  const updated = moveDay(rows, date, moves);
  const [showMore, setMore] = useState(false);
  const nextDeadline = waiting[0];
  const target = goals[0];
  const hour = date === today ? clock.now : 0;
  const freeLabel = pool.uncertain
    ? brief.lastOpen
      ? "before the open block"
      : "before estimates"
    : "unclaimed";
  const gap = plan.focus;
  const focusTasks = gap
    ? (data.inbox ?? [])
        .filter((t) => !t.completed)
        .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"))
        .slice(0, 8)
    : [];
  function bookFocus() {
    if (!gap) return;
    const inbox = focusTasks.find((t) => "inbox-" + t.id === focusFor);
    const goal = goals.find((t) => "goal-" + t.goal.id === focusFor)?.goal;
    if (inbox)
      p.openPlan(
        { ...onDay(inbox, date), start: gap.start, end: gap.end },
        false,
      );
    else if (goal)
      draft(
        { title: goal.title, category: goal.category, targetId: goal.id },
        gap.start,
        gap.end,
      );
    else draft({ title: "Focus time" }, gap.start, gap.end);
  }
  const title = weekView
    ? "Week of " + briefDate(monday(date))
    : dayLabel(date, today) + " · " + briefDate(date);
  const reset = () => {
    setError("");
    setSkip([]);
    setMore(false);
    setFocusFor("");
  };
  function chooseDate(d: string) {
    reset();
    setDate(d);
    setWeekView(false);
  }
  function shift(n: number) {
    reset();
    setDate(weekView ? addDays(monday(date), n * 7) : addDays(date, n));
  }
  function draft(seed: Partial<Item>, start?: number, end?: number) {
    p.openPlan(
      {
        id: crypto.randomUUID(),
        kind: "task",
        category: "",
        title: "",
        date,
        start: start ?? null,
        end: end ?? null,
        ...seed,
      },
      false,
    );
  }
  const stamp = JSON.stringify([date, clock, mode, moves]);
  const latest = useRef(stamp);
  latest.current = stamp;
  async function accept() {
    if (!updated || busy) return;
    setBusy(true);
    const valid = await p.verify();
    if (!alive.current) return;
    setBusy(false);
    if (!valid || stamp !== latest.current) {
      setError(
        "The plan may have changed. Refresh Desk and check the updated times before applying.",
      );
      return;
    }
    p.applyChanges(updated, date);
  }
  const hasMore = !!(fixed.length + plan.held.length);
  const isToday = date === today;
  const headerTime = weekView
    ? null
    : current.length
      ? "Now · " + current.map((i) => i.title).join(" + ")
      : next
        ? "Next · " + next.title + " at " + time(next.start!)
        : null;
  const details = overlap
    ? "Overlap · " + overlap.title
    : nextDeadline
      ? "Due " + briefDate(nextDeadline.due!) + " · " + nextDeadline.title
      : due.length
        ? due.length + " due · " + due[0].title
        : undefined;
  return (
    <div className="da">
      {p.live && p.pendingCount > 0 && (
        <button className="da-inbox" onClick={p.inbox}>
          <Inbox size={15} />
          {p.pendingCount} awaiting review
          <ChevronRight size={15} />
        </button>
      )}
      <fieldset disabled={busy}>
        <div className="da-navigation">
          <button
            aria-label={weekView ? "Previous week" : "Previous day"}
            className="ib"
            disabled={weekView ? monday(date) <= monday(today) : date <= today}
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <strong>{title}</strong>
          <button
            aria-label={weekView ? "Next week" : "Next day"}
            className="ib"
            onClick={() => shift(1)}
          >
            <ChevronRight size={16} />
          </button>
          <div />
          {(!isToday || weekView) && (
            <button className="da-link" onClick={() => chooseDate(today)}>
              Today
            </button>
          )}
          {!weekView && (
            <button
              className="da-link"
              onClick={() => {
                reset();
                setWeekView(true);
              }}
            >
              Week
            </button>
          )}
        </div>
        {!!(routines.moves.length || routines.unplaced.length) && (
          <button className="da-inbox" onClick={() => p.reviewRoutines(date)}>
            <Clock3 size={15} />
            Review routine plan
            {!!routines.moves.length &&
              " · " +
                duration(
                  routines.moves.reduce((m, r) => m + r.end - r.start, 0),
                ) +
                " proposed"}
            {!!routines.unplaced.length &&
              " · " + routines.unplaced.length + " won’t fit"}
            <ChevronRight size={15} />
          </button>
        )}
        {weekView ? (
          <div className="da-week">
            <p>
              Pick a day to plan. Unclaimed time leaves room for flexible work.
            </p>
            {week.map((d) => (
              <button
                disabled={d.date < today}
                key={d.date}
                onClick={() => chooseDate(d.date)}
              >
                <span>
                  {label(d.date, { weekday: "short" })} {d.date.slice(-2)}
                </span>
                <div>
                  <b>
                    {d.date < today ? "Past" : duration(d.open) + " unclaimed"}
                  </b>
                  <small>
                    {d.date >= today && "Longest gap " + duration(d.longest)}
                    {d.uncertain ? " · Check open times" : ""}
                    {d.due ? " · " + d.due + " due" : ""}
                    {d.clash ? " · Overlap" : ""}
                  </small>
                </div>
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
        ) : (
          <>
            <div key={date} className="da-overview">
              <div className="da-sun">
                {hour >= 18 * 60 ? <Moon size={23} /> : <Sun size={24} />}
              </div>
              <div>
                <strong>
                  {duration(brief.open)} {freeLabel}
                </strong>
                <small>
                  {duration(brief.longest)} longest gap
                  {pool.reserved > 0
                    ? " · " + duration(pool.reserved) + " reserved"
                    : ""}
                </small>
                {headerTime && <p>{headerTime}</p>}
              </div>
            </div>
            {details && (
              <button
                className="da-deadline"
                onClick={() => {
                  if (overlap) p.openPlan(overlap, true);
                  else if (nextDeadline)
                    p.openPlan(onDay(nextDeadline, date), false);
                  else {
                    const t = due[0];
                    if ("date" in t) p.openPlan(t, true);
                    else p.openPlan(onDay(t, date), false);
                  }
                }}
              >
                {details}
                <ChevronRight size={14} />
              </button>
            )}
            <div className="da-modes" role="group" aria-label="Planning action">
              {modes.map(([id, text, Icon]) => (
                <button
                  key={id}
                  aria-pressed={mode === id}
                  onClick={() => {
                    reset();
                    modeChange(id);
                  }}
                >
                  <Icon size={14} />
                  {text}
                </button>
              ))}
            </div>
            <label className="da-duration">
              {mode === "late"
                ? "Delay"
                : mode === "focus"
                  ? "Uninterrupted time"
                  : "Estimate for untimed tasks"}
              <select
                aria-label="Minutes"
                value={minutes}
                onChange={(e) => {
                  reset();
                  setDurations({
                    ...durations,
                    [mode]: Number(e.target.value),
                  });
                }}
              >
                {durationOptions(mode).map((m) => (
                  <option key={m} value={m}>
                    {duration(m)}
                  </option>
                ))}
              </select>
            </label>
            <div className="da-plan" key={mode + minutes + date}>
              {plan.moves.length > 0 && (
                <div className="da-moves">
                  {plan.moves.map((m) => {
                    const i = byId.get(m.id)!;
                    const until = effectiveEnd(i, day);
                    return (
                      <label key={i.id} data-cat={i.category}>
                        <input
                          aria-label={"Include " + i.title}
                          type="checkbox"
                          checked={!skip.includes(i.id)}
                          onChange={(e) => {
                            setError("");
                            setSkip(
                              e.target.checked
                                ? skip.filter((id) => id !== i.id)
                                : [...skip, i.id],
                            );
                          }}
                        />
                        <div>
                          <strong>{i.title}</strong>
                          <p>
                            <span>
                              {i.start === null
                                ? "Unscheduled"
                                : until === null
                                  ? time(i.start)
                                  : slot(i.start, until)}
                            </span>
                            <ArrowRight size={13} />
                            <b>{slot(m.start, m.end)}</b>
                          </p>
                          <small>{m.reason}</small>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
              {!!gap && (
                <div className="da-found">
                  <b>{slot(gap.start, gap.end)}</b>
                  <p>
                    One uninterrupted window, with room left for your
                    reservations.
                  </p>
                  {!!(focusTasks.length + goals.length) && (
                    <label className="da-duration">
                      Use for
                      <select
                        aria-label="Use focus time for"
                        value={focusFor}
                        onChange={(e) => setFocusFor(e.target.value)}
                      >
                        <option value="">New focus block</option>
                        {focusTasks.length > 0 && (
                          <optgroup label="Task inbox">
                            {focusTasks.map((t) => (
                              <option key={t.id} value={"inbox-" + t.id}>
                                {t.title}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {goals.length > 0 && (
                          <optgroup label="Weekly goals">
                            {goals.map(({ goal }) => (
                              <option key={goal.id} value={"goal-" + goal.id}>
                                {goal.title}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </label>
                  )}
                  <button className="btn small primary" onClick={bookFocus}>
                    Review focus block
                  </button>
                </div>
              )}
              {plan.notes.map((n) => (
                <p key={n}>{n}</p>
              ))}
              {hasMore && (
                <div className="da-held">
                  <button
                    aria-expanded={showMore}
                    onClick={() => setMore(!showMore)}
                  >
                    <LockKeyhole size={13} />
                    Staying put · {fixed.length + plan.held.length}
                    <ChevronRight size={14} />
                  </button>
                  {showMore && (
                    <ul>
                      {fixed.map((i) => (
                        <li key={i.id}>
                          <span>{i.title}</span>
                          <small>{time(i.start!)}</small>
                        </li>
                      ))}
                      {plan.held.map((h) => (
                        <li key={h.id}>
                          <span>{byId.get(h.id)?.title}</span>
                          <small>{h.reason}</small>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {moves.length > 0 && !updated && (
                <p role="alert">
                  These changes depend on one another. Restore the other moves
                  or leave the overlapping ones out.
                </p>
              )}
              {error && <p role="alert">{error}</p>}
              {p.syncing && !!moves.length && (
                <p>Wait for your desk to finish saving before applying.</p>
              )}
              <div className="da-buttons">
                <button className="btn small" onClick={p.close}>
                  {gap ? "Leave open" : "Dismiss"}
                </button>
                {plan.moves.length > 0 && (
                  <button
                    className="btn small primary"
                    disabled={!updated || p.syncing || busy}
                    onClick={accept}
                  >
                    {busy
                      ? "Checking…"
                      : p.initialIntent === "late" && !p.live
                        ? "Accept change"
                        : moves.length === 1
                          ? "Apply 1 change"
                          : "Apply " + moves.length + " changes"}
                  </button>
                )}
              </div>
            </div>
            {(target || pick) && (
              <div className="da-ideas">
                <h3>Ideas for later</h3>
                {target && (
                  <button
                    onClick={() =>
                      draft({
                        title: target.goal.title,
                        targetId: target.goal.id,
                        category: target.goal.category,
                      })
                    }
                  >
                    <Target size={16} />
                    <span>
                      {target.goal.title}
                      <small>{target.left} left to plan this week</small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                )}
                {pick && (
                  <button
                    onClick={() => {
                      if (pick.walk)
                        p.openPlan(
                          {
                            ...pick.walk,
                            shelfId: pick.reading.id,
                            companion: pick.reading.title,
                          },
                          true,
                        );
                      else
                        draft({
                          kind: "flex",
                          title: pick.reading.title,
                          shelfId: pick.reading.id,
                          minutes: pick.minutes,
                        });
                    }}
                  >
                    <BookOpen size={16} />
                    <span>
                      {pick.reading.title}
                      <small>
                        {pick.walk
                          ? "Link to " + pick.walk.title + " · no extra time"
                          : "Plan " +
                            duration(pick.minutes!) +
                            " from your shelf"}
                      </small>
                    </span>
                    <ChevronRight size={15} />
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </fieldset>
      {p.live && (
        <>
          <Ask
            key={mode + minutes + date + weekView}
            intent={mode}
            date={date}
            minutes={minutes}
            week={weekView}
          />
          {!p.pendingCount && (
            <button className="da-inbox" onClick={p.inbox}>
              <Inbox size={15} />
              Schedule changes & history
              <ChevronRight size={15} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
