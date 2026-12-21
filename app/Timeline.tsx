import { useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  ListTodo,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Keyboard,
  Repeat2,
  LockKeyhole,
  Moon,
  Plus,
  SlidersHorizontal,
  Sunrise,
  NotebookTabs,
  X,
} from "lucide-react";
import {
  TODAY,
  NOW,
  addDays,
  capacity,
  clockTitle,
  conflicts,
  continuesOvernight,
  dayItems,
  duration,
  effectiveEnd,
  label,
  monday,
  time,
  type Item,
} from "../lib/planner";
import { catIcon } from "./ui";
import { weekRows } from "./SplitTools";
import CatchUp, { Replan } from "./CatchUp";
import { filteredRows, isNow, type PlannerProps } from "./Planner";
import { RowMotion } from "./RowMotion";
import { NestedList } from "./NestedRoutines";

export function Dates({ p }: { p: PlannerProps }) {
  const start = monday(p.date);
  return (
    <div className="tl-dates" role="group" aria-label="Choose a day">
      <button
        aria-label="Previous week"
        onClick={() => p.focusDay(addDays(p.date, -7))}
      >
        <ChevronLeft size={18} />
      </button>
      {Array.from({ length: 7 }, (_, index) => {
        const date = addDays(start, index);
        const categories = new Set(
          dayItems(p.items, date)
            .filter((i) => i.kind !== "routine" && i.start !== null)
            .map((i) => i.category),
        );
        return (
          <button
            key={date}
            data-calendar-date={p.split ? date : undefined}
            className="tl-day"
            aria-label={label(date)}
            aria-pressed={date === p.date}
            aria-current={date === TODAY ? "date" : undefined}
            onClick={() => p.focusDay(date)}
          >
            <span>{label(date, { weekday: "short" })}</span>
            <b>{Number(date.slice(-2))}</b>
            <span className="tl-dots" aria-hidden="true">
              {[...categories].slice(0, 4).map((c) => (
                <i key={c} data-cat={c} />
              ))}
            </span>
          </button>
        );
      })}
      <button
        aria-label="Next week"
        onClick={() => p.focusDay(addDays(p.date, 7))}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

function Entry({
  p,
  item,
  next,
}: {
  p: PlannerProps;
  item: Item;
  next: boolean;
}) {
  const task = item.kind === "task";
  const routine = item.kind === "routine";
  const done = !!item.completed;
  const now = isNow(item, p.items);
  const Icon =
    item.nesting?.parent === "screen-free-morning"
      ? Sunrise
      : routine
        ? Moon
        : catIcon(item.category);
  const title = item.companion
    ? item.title + " + " + item.companion
    : item.title;
  const clash = conflicts(p.items, item).length > 0;
  const end = effectiveEnd(item, p.items);
  const mins =
    item.start !== null && end !== null ? end - item.start : item.minutes;
  const edit = () =>
    p.open(routine ? "routines" : "edit", { item, date: item.date });
  return (
    <li
      data-cat={item.category}
      onMouseEnter={() => p.onSelect(item.id)}
      onMouseLeave={() => p.onSelect("")}
      onFocus={() => p.onSelect(item.id)}
      onBlur={() => p.onSelect("")}
      className={
        "tl-item" +
        (p.selected === item.id ? " tl-linked" : "") +
        (now ? " tl-now" : "") +
        (done ? " tl-done" : "")
      }
    >
      <button
        className="tl-open"
        data-row-id={item.id}
        data-calendar-source={
          p.split &&
          (task || item.kind === "flex") &&
          !(item.routineKey && done)
            ? item.id
            : undefined
        }
        onClick={(e) =>
          routine
            ? edit()
            : p.open("edit", {
                item,
                focusTime: !!(e.target as HTMLElement).closest(".tl-time"),
              })
        }
        aria-label={"Edit " + item.title}
        aria-description={item.category}
      >
        <span className="tl-time">
          {item.start !== null
            ? time(item.start)
            : item.kind === "flex"
              ? "Flexible"
              : "Anytime"}
          {end !== null && <small>{time(end)}</small>}
        </span>
        <span className="tl-icon">
          <Icon size={17} />
        </span>
        <span className="tl-copy">
          <span className="tl-name">
            <strong>{title}</strong>
            {clash && (
              <span className="tl-clash">
                <CircleAlert size={13} />
                Overlap
              </span>
            )}
            {now && <span className="tl-live">Now</span>}
            {next && item.start !== null && (
              <span className="tl-next">In {duration(item.start - NOW)}</span>
            )}
          </span>
          <span className="tl-details">
            <span className="tl-category">{item.category}</span>
            {continuesOvernight(item) && <span>Ends next day</span>}
            {item.continuationOf && (
              <span>From {label(item.continuationOf.date)}</span>
            )}
            {routine && <span>Protected</span>}
            {task && !done && item.inProgress && <span>In progress</span>}
            {!!mins && <span>{duration(mins)}</span>}
            {item.routineKey && (
              <span className="tl-repeat" title="Flexible routine">
                <Repeat2 size={13} /> Routine
              </span>
            )}
            {item.seriesId && (
              <span title="Repeating" className="tl-repeat">
                <Repeat2 size={13} />
              </span>
            )}
            {item.due && (
              <span>
                Due{" "}
                {item.due === TODAY
                  ? "today"
                  : label(item.due, { month: "short", day: "numeric" })}
              </span>
            )}
          </span>
        </span>
      </button>
      {p.split && task && !done && <Replan p={p} item={item} />}
      {task ? (
        <button
          className="tl-check"
          role="checkbox"
          aria-checked={done}
          aria-label={(done ? "Reopen " : "Complete ") + item.title}
          onClick={() => p.toggle(item)}
        >
          <span>
            <Check aria-hidden="true" size={13} strokeWidth={2.6} />
          </span>
        </button>
      ) : (
        <button
          className="tl-fixed"
          onClick={edit}
          aria-label={
            (routine
              ? "Protected time"
              : item.kind === "flex"
                ? "Reserved time"
                : "Fixed event") +
            " · " +
            item.title
          }
        >
          {item.kind === "flex" ? (
            <Clock3 size={16} />
          ) : (
            <LockKeyhole size={15} />
          )}
        </button>
      )}
      <NestedList group={item.nesting} item={item} toggle={p.toggleNested} />
    </li>
  );
}

export function TimelineDay({
  p,
  foldPast = false,
}: {
  p: PlannerProps;
  foldPast?: boolean;
}) {
  const rows = filteredRows(p.items, p.date, p.filter, !!p.split);
  const inline = p.split?.inline;
  const category = p.split?.category;
  const groups = category
    ? weekRows(p)
        .map(({ day, items }) => ({
          day,
          items: items.filter((i) => i.category === category),
        }))
        .filter((g) => g.items.length)
    : [];
  const { gaps, free } = capacity(p.items, p.date);
  const largest = Math.max(0, ...gaps.map((g) => g.end - g.start));
  const today = p.date === TODAY;
  const next = today
    ? dayItems(p.items, p.date).find(
        (i) =>
          i.start !== null &&
          i.start > NOW &&
          !i.completed &&
          i.kind !== "routine",
      )
    : undefined;
  const [writing, write] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const earlier = (item: Item) =>
    foldPast &&
    today &&
    (effectiveEnd(item, p.items) ?? Infinity) <= NOW &&
    (item.completed || item.kind !== "task");
  const hidden = rows.filter(earlier).length;
  const renderEntry = (item: Item) =>
    inline?.id === item.id ? (
      <li className="st-inline" key={item.id}>
        {inline.form}
      </li>
    ) : (
      <Entry key={item.id} p={p} item={item} next={next?.id === item.id} />
    );
  const insertForm =
    inline &&
    !(category
      ? groups.some((g) => g.items.some((i) => i.id === inline.id))
      : rows.some((i) => i.id === inline.id));
  return (
    <RowMotion
      key={category}
      className="tl-rows"
      selector=".tl-chain > li, .st-day, .st-inline"
      watch={[p.items, inline?.id, p.filter, showPast]}
      disabled={p.preview}
      resize={foldPast}
    >
      {category ? (
        <div className="st-week-title">
          <i data-cat={category} />
          <strong>{category}</strong>
          <small>
            {label(monday(p.date), { month: "short", day: "numeric" })} –{" "}
            {label(addDays(monday(p.date), 6), {
              month: "short",
              day: "numeric",
            })}
          </small>
          <button
            aria-label="Clear category"
            title="Back to day"
            onClick={() => p.split?.chooseCategory("")}
          >
            <X size={16} />
          </button>
        </div>
      ) : (
        <div className="tl-tools">
          <button onClick={() => p.open("available", { date: p.date })}>
            {p.date < TODAY ? (
              "Availability"
            ) : (
              <>
                <b>
                  {duration(Math.abs(free))} {free < 0 ? "short" : "unclaimed"}
                </b>
                {largest > 0 && <span> · {duration(largest)} largest gap</span>}
              </>
            )}
            <ArrowUpRight size={14} />
          </button>
          <button
            title="Task inbox"
            aria-label="Task inbox"
            onClick={() => p.open("library")}
          >
            <ListTodo size={16} />
            {!!p.inboxCount && <b>{p.inboxCount}</b>}
          </button>
          <button onClick={() => p.open("filter")}>
            <SlidersHorizontal size={14} />
            {p.filter}
            <ChevronDown size={13} />
          </button>
          <button
            onClick={() => p.open("new", { date: p.date })}
            aria-label={"Add to " + label(p.date)}
          >
            <Plus size={18} />
          </button>
        </div>
      )}
      {!category &&
        !inline &&
        p.due
          ?.get(p.date)
          ?.filter((t) => !("date" in t) || t.date !== p.date)
          .map((t) => (
            <button
              className="task-due"
              key={t.id}
              onClick={() => p.onDue?.(t)}
            >
              <span>Due</span>
              {t.title}
            </button>
          ))}
      {p.split && !category && !inline && (
        <>
          {p.weeklyStrip}
          <CatchUp p={p} />
        </>
      )}
      {insertForm && <div className="st-inline">{inline.form}</div>}
      {category && !groups.length && !inline && (
        <p className="st-empty">Nothing in {category} this week.</p>
      )}
      {groups.map(({ day, items }) => (
        <section key={day} className="st-week-group">
          <div className="st-day">
            <button
              title="Open day"
              onClick={() => {
                p.focusDay(day);
                p.split?.chooseCategory("");
              }}
            >
              {label(day, { weekday: "long", month: "short", day: "numeric" })}
              <ArrowUpRight size={13} />
            </button>
            <button
              onClick={() => p.open("new", { date: day })}
              aria-label={"Add to " + label(day)}
            >
              <Plus size={16} />
            </button>
          </div>
          <ol className="tl-chain">{items.map(renderEntry)}</ol>
        </section>
      ))}
      <ol className="tl-chain">
        {hidden > 0 && (
          <li className="tl-past">
            <button
              aria-expanded={showPast}
              onClick={() => setShowPast(!showPast)}
            >
              <ChevronDown size={14} />
              {showPast ? "Hide earlier" : hidden + " earlier"}
            </button>
          </li>
        )}
        {!category &&
          rows.filter((i) => showPast || !earlier(i)).map(renderEntry)}
        {!inline && (
          <li className="tl-add">
            {writing ? (
              <form
                className="tl-entry"
                onSubmit={(e) => {
                  e.preventDefault();
                  const input = e.currentTarget.elements.namedItem(
                    "title",
                  ) as HTMLInputElement;
                  if (!input.value.trim()) return write(false);
                  p.add(p.date, input.value.trim());
                  input.value = "";
                }}
              >
                <Plus size={16} />
                <input
                  name="title"
                  aria-label="Task name"
                  placeholder="Task name"
                  autoFocus
                  onBlur={() => write(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") write(false);
                  }}
                />
                <small>Enter to save</small>
              </form>
            ) : (
              <button
                onClick={() =>
                  p.split ? p.open("new", { date: p.date }) : write(true)
                }
              >
                <Plus size={16} />
                {category
                  ? "Add to " + label(p.date)
                  : rows.length
                    ? "Add item"
                    : "Nothing here · Add item"}
              </button>
            )}
          </li>
        )}
      </ol>
    </RowMotion>
  );
}
export default function Timeline({
  p,
  id,
  weekControl,
}: {
  p: PlannerProps;
  id?: string;
  weekControl?: ReactNode;
}) {
  const today = p.date === TODAY;
  return (
    <section className="tl" id={id} aria-label="Daily timeline">
      <div className="tl-head">
        {today ? (
          <span className="tl-clock" title={clockTitle()}>
            <Clock3 size={15} />
            {time(NOW)}
          </span>
        ) : (
          <button onClick={() => p.focusDay(TODAY)}>
            <CalendarDays size={16} />
            Today
          </button>
        )}
        <h1>
          <button aria-label="Jump to date" onClick={() => p.open("jump")}>
            <span key={p.date}>
              {label(p.date, { weekday: "long" })},{" "}
              <em>{label(p.date, { month: "long", day: "numeric" })}</em>
            </span>
          </button>
        </h1>
        {weekControl ?? (
          <button onClick={() => p.tab(true)}>
            <CalendarRange size={16} />
            Week
          </button>
        )}
      </div>
      <Dates p={p} />
      <TimelineDay p={p} key={p.date} />
      <div className="tl-bottom">
        <button onClick={() => p.open("log")}>
          <NotebookTabs size={15} />
          Quick log
        </button>
        <button onClick={() => p.open("routines", { date: p.date })}>
          <Sunrise size={16} />
          Routines
        </button>
        {p.split && (
          <button
            className="pk-hint"
            title="Shortcuts & history (?)"
            aria-label="Shortcuts & history"
            onClick={() => p.open("shortcuts")}
          >
            <Keyboard size={17} />
          </button>
        )}
        <button onClick={() => p.focusDay(addDays(p.date, 1))}>
          Next day
          <ChevronRight size={15} />
        </button>
      </div>
    </section>
  );
}
