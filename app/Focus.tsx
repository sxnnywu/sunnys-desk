import { useId } from "react";
import {
  ArrowUpRight,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  History,
  Pencil,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Sunrise,
  NotebookTabs,
} from "lucide-react";
import {
  addDays,
  capacity,
  clockTitle,
  conflicts,
  duration,
  effectiveEnd,
  label,
  LIVE_CLOCK,
  NOW,
  time,
  TODAY,
  type Item,
} from "../lib/planner";
import { catIcon, IconBtn } from "./ui";
import { filteredRows, isNow, type PlannerProps } from "./Planner";

function slot(item: Item, items: Item[]) {
  if (item.start === null) return "Anytime";
  const start = time(item.start);
  const stop = effectiveEnd(item, items);
  if (stop === null) return start;
  const end = time(stop);
  return (
    (start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start) +
    " – " +
    end
  );
}

// The dial measures the scheduled interval against the desk clock. It never
// starts a timer or logs activity on the user's behalf.
function Dial({
  minutes,
  caption,
  elapsed,
  complete,
}: {
  minutes: number | undefined;
  caption: string;
  elapsed: number;
  complete?: boolean;
}) {
  const id = useId();
  const value =
    minutes === undefined
      ? ""
      : minutes < 60
        ? String(minutes)
        : duration(minutes);
  return (
    <div className="fd-dial">
      <svg viewBox="0 0 180 180" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#b9acec" />
            <stop offset=".5" stopColor="#efa6bc" />
            <stop offset="1" stopColor="#ffc08f" />
          </linearGradient>
        </defs>
        <circle
          cx="90"
          cy="90"
          r="84"
          stroke="var(--line)"
          fill="none"
          strokeWidth="1.6"
        />
        <circle
          cx="90"
          cy="90"
          r="84"
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="3.2"
          strokeLinecap="round"
          transform="rotate(-90 90 90)"
          pathLength="1"
          strokeDasharray={`${elapsed} 1`}
        />
        <circle
          cx="90"
          cy="6"
          r="5.2"
          fill="#d596b5"
          stroke="var(--bg)"
          strokeWidth="2.1"
          transform={`rotate(${elapsed * 360} 90 90)`}
        />
      </svg>
      <div className="fd-minutes">
        {complete ? (
          <Check size={32} />
        ) : (
          value && <b className={value.length > 2 ? "fd-long" : ""}>{value}</b>
        )}
        <span>
          {complete
            ? "Done"
            : minutes !== undefined && minutes < 60
              ? "min " + caption
              : caption}
        </span>
      </div>
    </div>
  );
}

export default function Focus({ p }: { p: PlannerProps }) {
  const { items, date, open, focusDay, filter } = p;
  const today = date === TODAY;
  const past = date < TODAY;
  const rows = filteredRows(items, date, filter);
  const current = rows.filter((i) => isNow(i, items));
  const active = current.length === 1 ? current[0] : undefined;
  const activeEnd = active ? effectiveEnd(active, items) : null;
  const earlier = (i: Item) =>
    today && (effectiveEnd(i, items) ?? Infinity) <= NOW;
  const previous = rows.filter(earlier);
  const next = rows.filter((i) => !current.includes(i) && !earlier(i));
  const cap = capacity(items, date);
  const openWindow = cap.gaps.find((g) => g.start === NOW);
  const available = () => open("available", { date });
  const create = () => open("new", { date });
  const edit = (item: Item) =>
    open(item.kind === "routine" ? "routines" : "edit", { item, date });
  const hasOverlap = current.length > 1;
  const filtered = filter !== "All items";
  const openNow = today && !hasOverlap && !active && !!openWindow;
  const minutes =
    activeEnd !== null
      ? activeEnd - NOW
      : openNow
        ? openWindow.end - NOW
        : undefined;
  const elapsed =
    active && activeEnd !== null
      ? (NOW - active.start!) / (activeEnd - active.start!)
      : 0;
  const count = rows.filter((i) => i.kind !== "routine").length;
  const title =
    active?.title ??
    (hasOverlap
      ? "Overlapping plans"
      : openNow
        ? "Open time"
        : today
          ? "Nothing in focus"
          : label(date, { weekday: "long" }));
  const row = (item: Item) => {
    const Icon = catIcon(item.category);
    const task = item.kind === "task";
    const conflict = conflicts(items, item).length > 0;
    return (
      <li
        key={item.id}
        data-cat={item.category}
        className={item.completed ? "fd-done" : ""}
      >
        {task ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={!!item.completed}
            aria-label={(item.completed ? "Reopen " : "Complete ") + item.title}
            onClick={() => p.toggle(item)}
            className="fd-box"
          >
            <span>{item.completed && <Check size={14} />}</span>
          </button>
        ) : (
          <span className="fd-category">
            <Icon size={16} />
          </span>
        )}
        <button type="button" className="fd-item" onClick={() => edit(item)}>
          <span>
            <strong>
              {item.title}
              {item.companion ? " + " + item.companion : ""}
            </strong>
            {item.due && (
              <small>
                Due {label(item.due, { month: "short", day: "numeric" })}
              </small>
            )}
            {conflict && (
              <CircleAlert
                size={16}
                aria-label="Conflict"
                color="var(--alert)"
              />
            )}
            {item === next[0] &&
              today &&
              item.start !== null &&
              item.start > NOW && (
                <small>in {duration(item.start - NOW)}</small>
              )}
          </span>
          <time>{slot(item, items)}</time>
        </button>
      </li>
    );
  };
  return (
    <div className="fd-page">
      <div className="fd-controls">
        <button
          className="fd-date"
          aria-label="Jump to date"
          onClick={() => open("jump")}
        >
          <span>
            {label(date, { weekday: "long", month: "long", day: "numeric" })}
          </span>
          <span>{label(date)}</span>
          <ChevronDown size={15} />
        </button>
        {today && (
          <span className="fd-clock" title={clockTitle()}>
            {time(NOW)}
          </span>
        )}
        <div className="fd-nav">
          {!today && <button onClick={() => focusDay(TODAY)}>Today</button>}
          <IconBtn
            icon={ChevronLeft}
            label="Previous day"
            onClick={() => focusDay(addDays(date, -1))}
          />
          <IconBtn
            icon={ChevronRight}
            label="Next day"
            onClick={() => focusDay(addDays(date, 1))}
          />
          <button onClick={() => p.tab(true)} aria-label="Week">
            <CalendarRange size={16} />
            <span>Week</span>
          </button>
        </div>
      </div>
      <section className="fd-now" key={date}>
        {today && (
          <Dial
            minutes={minutes}
            caption={
              hasOverlap
                ? "Overlap"
                : openNow
                  ? "open"
                  : active
                    ? "left"
                    : "Now"
            }
            elapsed={elapsed}
            complete={!!active?.completed}
          />
        )}
        <h1 className={title.length > 28 ? "fd-smaller" : ""}>
          {active ? (
            <button onClick={() => edit(active)}>{title}</button>
          ) : (
            title
          )}
        </h1>
        {active ? (
          <>
            <div data-cat={active.category} className="fd-meta">
              <i /> {active.category}
              <span>·</span>
              {slot(active, items)}
              {active.due && (
                <span>
                  Due {label(active.due, { month: "short", day: "numeric" })}
                </span>
              )}
            </div>
            <div className="fd-actions">
              {active.kind === "task" && (
                <button onClick={() => p.toggle(active)} className="fd-fill">
                  <Check size={17} />
                  {active.completed ? "Reopen" : "Complete"}
                </button>
              )}
              <button onClick={() => edit(active)}>
                <Pencil size={15} />
                Edit
              </button>
            </div>
          </>
        ) : hasOverlap ? (
          <ul className="fd-queue">{current.map(row)}</ul>
        ) : (
          <>
            <div className="fd-meta">
              {openNow
                ? "Until " + time(openWindow.end)
                : today
                  ? "No current block in this view"
                  : count +
                    " " +
                    (count === 1 ? "item" : "items") +
                    " on the schedule"}
            </div>
            <div className="fd-actions">
              <button onClick={create} className="fd-fill">
                <Plus size={17} />
                Add item
              </button>
              {!past && <button onClick={available}>Find time</button>}
            </div>
          </>
        )}
      </section>
      <section className="fd-agenda">
        <div className="fd-heading">
          <h2>{today ? "Up next" : "Schedule"}</h2>
          <IconBtn
            icon={SlidersHorizontal}
            active={filtered}
            label={"Filter · " + filter}
            onClick={() => open("filter")}
          />
          {filtered && <button onClick={() => open("filter")}>{filter}</button>}
          {!past && (
            <button className="fd-free" onClick={available}>
              {duration(Math.abs(cap.free))}{" "}
              {cap.free < 0 ? "short" : "unclaimed"}
              <ArrowUpRight size={15} />
            </button>
          )}
        </div>
        {next.length ? (
          <ul key={date} className="fd-queue">
            {next.map(row)}
          </ul>
        ) : (
          <button className="fd-empty" onClick={create}>
            <Plus size={16} />
            Add item
          </button>
        )}
        {!!previous.length && (
          <details key={date}>
            <summary>
              <ChevronDown size={15} />
              Earlier today ({previous.length})
            </summary>
            <ul className="fd-queue">{previous.map(row)}</ul>
          </details>
        )}
      </section>
      <div className="fd-shortcuts">
        <button onClick={() => open("log")}>
          <NotebookTabs size={15} />
          Quick log
        </button>
        <button onClick={() => open("earlier")}>
          <History size={15} />
          Earlier tasks
        </button>
        <button onClick={() => open("routines", { date })}>
          <Sunrise size={15} />
          Routines
        </button>
        {!LIVE_CLOCK && (
          <button onClick={() => open("assistant")}>
            <Sparkles size={15} />
            Try agent demo
          </button>
        )}
      </div>
    </div>
  );
}
