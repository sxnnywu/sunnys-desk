import WhenField from "./WhenField";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, CalendarClock, ChevronRight, X } from "lucide-react";
import {
  addDays,
  capacity,
  conflicts,
  duration,
  effectiveEnd,
  label,
  NOW,
  time,
  timeRange,
  TODAY,
  type Item,
} from "../lib/planner";
import { isExpired } from "../lib/recurrence";
import type { PlannerProps } from "./Planner";
import { Presence } from "./Presence";
import "./catchUp.css";

const latest = "2100-12-31";
const canMove = (item: Item) =>
  item.kind === "task" && !item.completed && !isExpired(item);
const dayLabel = (date: string) =>
  date.slice(0, 4) === TODAY.slice(0, 4)
    ? label(date)
    : label(date, { month: "short", day: "numeric", year: "numeric" });

export default function CatchUp({ p }: { p: PlannerProps }) {
  const [expanded, setExpanded] = useState(false);
  const list = useId();
  if (p.filter === "Events") return null;
  const earlier = p.items
    .filter(
      (item) =>
        canMove(item) &&
        (!item.taskId ||
          !p.items.some(
            (i) =>
              i.taskId === item.taskId &&
              (i.date > item.date ||
                (i.date === item.date && (i.start ?? -1) > (item.start ?? -1))),
          )) &&
        (!p.split?.category || item.category === p.split.category) &&
        (item.date < TODAY ||
          (item.date === TODAY &&
            (effectiveEnd(item, p.items) ?? Infinity) <= NOW)),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || (b.start ?? -1) - (a.start ?? -1),
    );
  if (!earlier.length) return null;
  return (
    <section className="cu-earlier" aria-label="Earlier tasks">
      <button
        className="cu-toggle"
        aria-controls={list}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ChevronRight size={14} />
        Earlier tasks <span>{earlier.length}</span>
      </button>
      <div id={list}>
        <Presence>
          {expanded && (
            <div className="tl-earlier">
              <div>
                <ul>
                  {earlier.map((item) => (
                    <li key={item.id} data-cat={item.category}>
                      <button
                        className="tl-check"
                        role="checkbox"
                        aria-checked={false}
                        aria-label={"Complete earlier " + item.title}
                        onClick={() => p.toggle(item)}
                      >
                        <span />
                      </button>
                      <div className="cu-info">
                        {item.title}
                        <small>
                          {item.date === TODAY ? "Today" : dayLabel(item.date)}
                          {item.start !== null &&
                            " · " + timeRange(item, p.items)}
                          {item.inProgress && " · In progress"}
                          {item.due && " · Due " + dayLabel(item.due)}
                        </small>
                      </div>
                      <Replan p={p} item={item} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </Presence>
      </div>
    </section>
  );
}

type ReplanProps = { p: PlannerProps; item: Item };

export function Replan({ p, item }: ReplanProps) {
  const [open, setOpen] = useState(false);
  if (!canMove(item)) return null;
  return (
    <>
      <button
        className="cu-replan"
        aria-haspopup="dialog"
        aria-label={"Replan " + item.title}
        title="Replan"
        onClick={() => setOpen(true)}
      >
        <CalendarClock size={16} />
        <span>Replan</span>
      </button>
      <Presence>
        {open && <MoveDialog p={p} item={item} close={() => setOpen(false)} />}
      </Presence>
    </>
  );
}

function MoveDialog({ p, item, close }: ReplanProps & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const tomorrow = addDays(TODAY, 1);
  const [day, setDay] = useState("Today");
  const [custom, setCustom] = useState(
    p.date > tomorrow ? p.date : addDays(TODAY, 2),
  );
  const [chosen, setChosen] = useState<number | null>();
  const date = day === "Today" ? TODAY : day === "Tomorrow" ? tomorrow : custom;
  const valid = date.length === 10 && date >= TODAY && date <= latest;
  const originalStart = item.start;
  const point = originalStart !== null && item.end === null;
  const length = point
    ? 0
    : item.start !== null && item.end !== null
      ? item.end - item.start
      : (item.minutes ?? 30);
  // Remove this occurrence before looking for room on its own day.
  const others = valid ? p.itemsFor(date).filter((i) => i.id !== item.id) : [];
  const gaps = valid ? capacity(others, date).gaps : [];
  const starts = gaps.flatMap((gap) => {
    if (point && date === item.date && gap.start === item.start) return [];
    const start =
      date === item.date && gap.start === item.start
        ? gap.start + length
        : gap.start;
    return start + length <= gap.end ? [start] : [];
  });
  const original =
    date !== item.date &&
    item.start !== null &&
    (date !== TODAY || item.start >= NOW)
      ? item.start
      : null;
  const sameTimeFits =
    original !== null &&
    (point ||
      gaps.some(
        (gap) => gap.start <= original && gap.end >= original + length,
      ));
  const otherStarts = starts.filter((t) => t !== original);
  const suggested =
    item.start === null && date !== item.date
      ? null
      : sameTimeFits
        ? original
        : (starts[0] ??
          (point ? Math.max(originalStart, date === TODAY ? NOW : 0) : null));
  const past = date === TODAY && chosen != null && chosen < NOW;
  const start = chosen === undefined || past ? suggested : chosen;
  const next = {
    ...item,
    date,
    start,
    end: start === null || point ? null : start + length,
    minutes:
      !point && start === null && item.start !== null ? length : item.minutes,
  };
  const overlap = conflicts(others, next);
  const unchanged = item.date === date && item.start === start;
  return (
    <dialog
      ref={dialog}
      className="cu-dialog"
      aria-label={"Replan " + item.title}
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="cu-body">
        <div className="cu-header">
          <div>
            <h2>{item.title}</h2>
            <p>
              {dayLabel(item.date)} · {timeRange(item, p.items)}
            </p>
          </div>
          <button aria-label="Close replan" onClick={close}>
            <X size={17} />
          </button>
        </div>
        <div className="cu-days" role="group" aria-label="Move to">
          {["Today", "Tomorrow", "Choose date"].map((d) => (
            <button
              key={d}
              aria-pressed={day === d}
              onClick={() => {
                if (day === d) return;
                setDay(d);
                setChosen(undefined);
              }}
            >
              {d}
            </button>
          ))}
        </div>
        {day === "Choose date" && (
          <WhenField
            kind="date"
            title="New date"
            min={TODAY}
            max={latest}
            required
            value={custom}
            change={(v) => {
              setCustom(v);
              setChosen(undefined);
            }}
          />
        )}
        {valid && (
          <div className="cu-slots" role="group" aria-label="Start time">
            <button
              aria-pressed={start === null}
              onClick={() => setChosen(null)}
            >
              Anytime
            </button>
            {original !== null && (
              <button
                aria-pressed={start === original}
                onClick={() => setChosen(original)}
              >
                Same time · {time(original)}
              </button>
            )}
            <p>
              {point
                ? "Ends when the next item starts that day."
                : otherStarts.length
                  ? "Open times · " + duration(length)
                  : sameTimeFits
                    ? "Same time is open · " + duration(length)
                    : "No other gaps fit " + duration(length)}
            </p>
            {otherStarts.map((t) => (
              <button
                key={t}
                aria-pressed={start === t}
                onClick={() => setChosen(t)}
              >
                {time(t)}
              </button>
            ))}
          </div>
        )}
        <div className="cu-preview" role="status">
          {valid ? (
            <>
              <strong>
                <ArrowRight size={15} />
                {dayLabel(date)} · {timeRange(next, others)}
              </strong>
              {item.due && <p>Due {dayLabel(item.due)} · Deadline unchanged</p>}
              {!!overlap.length && (
                <p>Overlaps {overlap.map((i) => i.title).join(", ")}</p>
              )}
            </>
          ) : (
            <p>Choose a date from today through {dayLabel(latest)}.</p>
          )}
        </div>
        <div className="cu-actions">
          <button onClick={close}>Cancel</button>
          <button
            disabled={!valid || unchanged}
            onClick={() => {
              close();
              p.move(next);
            }}
          >
            {overlap.length ? "Review overlap" : "Move task"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
