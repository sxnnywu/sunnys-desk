import { VacationMarker } from "./VacationMarker";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Coffee,
  History,
  LockKeyhole,
  Moon,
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
  continuesOvernight,
  dayItems,
  duration,
  effectiveEnd,
  label,
  LIVE_CLOCK,
  monday,
  NOW,
  TODAY,
  time,
  canMove,
  type Item,
} from "../lib/planner";
import { filteredRows, isNow, type PlannerProps } from "./Planner";
import { NestedList } from "./NestedRoutines";

const compact = (n: number) => time(n).replace(":00", "");
function range(item: Item, items: Item[]) {
  if (item.start === null) return "Anytime";
  const stop = effectiveEnd(item, items);
  if (stop === null) return compact(item.start);
  if (item.continuationOf) return "Until " + compact(stop);
  const start = compact(item.start),
    end = compact(stop);
  return (
    (start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start) +
    " – " +
    end +
    (continuesOvernight(item) ? " +1d" : "")
  );
}
function edit(p: PlannerProps, item: Item) {
  p.focusDay(item.date);
  p.open(item.kind === "routine" ? "routines" : "edit", {
    date: item.date,
    item,
  });
}

function TodayLine({ p }: { p: PlannerProps }) {
  const today = dayItems(p.items, TODAY);
  const current = today.filter((i) => isNow(i, today));
  const upcoming = today.filter(
    (i) => i.start !== null && i.start > NOW && i.kind !== "routine",
  );
  const next = upcoming[0];
  const later =
    upcoming.find((i) => i !== next && i.kind === "event") ?? upcoming[1];
  const { gaps } = capacity(p.items, TODAY);
  const longest = Math.max(0, ...gaps.map((g) => g.end - g.start));
  return (
    <div className="wb-summary">
      <button
        className="wb-now"
        title={clockTitle()}
        onClick={() => p.focusDay(TODAY)}
      >
        <i />
        Today · {time(NOW)}
      </button>
      <div className="wb-steps">
        <button
          onClick={() =>
            current.length
              ? edit(p, current[0])
              : p.open("available", { date: TODAY })
          }
        >
          <span>Now</span>
          <b>
            {current.length > 1
              ? "Plans overlap"
              : (current[0]?.title ?? "Open time")}
          </b>
        </button>
        {next && (
          <>
            <ArrowRight size={14} />
            <button onClick={() => edit(p, next)}>
              <span>In {duration(next.start! - NOW)}</span>
              <b>{next.title}</b>
            </button>
          </>
        )}
        {later && (
          <>
            <ArrowRight size={14} />
            <button onClick={() => edit(p, later)}>
              <span>{compact(later.start!)}</span>
              <b>{later.title}</b>
            </button>
          </>
        )}
      </div>
      <button
        className="wb-free"
        onClick={() => p.open("available", { date: TODAY })}
      >
        Longest gap · {duration(longest)}
        <ArrowUpRight size={14} />
      </button>
    </div>
  );
}

function Card({
  p,
  item,
  drag,
}: {
  p: PlannerProps;
  item: Item;
  drag: (v: Item | null) => void;
}) {
  const movable = canMove(item);
  const clash = conflicts(p.items, item).length > 0;
  const current = isNow(item, p.items);
  const title = item.title + (item.companion ? " + " + item.companion : "");
  return (
    <article
      className="wb-card"
      data-cat={item.category}
      data-now={current}
      data-selected={p.selected === item.id}
      data-done={!!item.completed}
      draggable={movable}
      onDragStart={(e) => {
        if (!movable) return;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.id);
        drag(item);
      }}
      onDragEnd={() => drag(null)}
    >
      <button
        className="wb-detail"
        aria-label={"Edit " + title}
        onClick={() => edit(p, item)}
      >
        <span className="wb-tag">
          {item.category}
          {item.routineKey && " · Routine"}
        </span>
        <strong>{title}</strong>
        <span className="wb-time">
          {current && <b>Now</b>}
          {range(item, p.items)}
          {clash && <CircleAlert size={14} aria-label="Overlap" />}
        </span>
        {item.due && (
          <span className="wb-due">
            Due {label(item.due, { month: "short", day: "numeric" })}
          </span>
        )}
      </button>
      {item.kind === "task" ? (
        <button
          className="wb-check"
          role="checkbox"
          aria-checked={!!item.completed}
          aria-label={(item.completed ? "Reopen " : "Complete ") + title}
          onClick={() => p.toggle(item)}
        >
          <span>{item.completed && <Check size={12} strokeWidth={3} />}</span>
        </button>
      ) : (
        <span className="wb-lock">
          {item.kind === "event" ? (
            <LockKeyhole size={14} aria-label="Fixed event" />
          ) : (
            <Coffee size={15} aria-label="Flexible" />
          )}
        </span>
      )}
    </article>
  );
}

function Stack({
  p,
  date,
  drag,
}: {
  p: PlannerProps;
  date: string;
  drag: (i: Item | null) => void;
}) {
  const [showEarlier, show] = useState(false);
  const [typing, type] = useState(false);
  const cards = filteredRows(p.items, date, p.filter);
  const earlier = cards.filter(
    (i) =>
      date === TODAY &&
      p.filter === "All items" &&
      (effectiveEnd(i, p.items) ?? Infinity) <= NOW &&
      (i.completed || i.kind === "event"),
  );
  const rows = cards.filter((i) => showEarlier || !earlier.includes(i));
  const cap = capacity(p.items, date);
  return (
    <>
      <button className="wb-open" onClick={() => p.open("available", { date })}>
        {date < TODAY
          ? "Past day"
          : duration(Math.abs(cap.free)) +
            (cap.free < 0 ? " short" : " unclaimed")}
        <ArrowUpRight size={13} />
      </button>
      {!!earlier.length && (
        <button
          className="wb-earlier"
          aria-expanded={showEarlier}
          onClick={() => show(!showEarlier)}
        >
          <ChevronDown size={14} />
          {earlier.length} earlier
        </button>
      )}
      {rows.map((item) =>
        item.kind === "routine" ? (
          <div key={item.id} className="nr-card">
            <button className="wb-wind" onClick={() => edit(p, item)}>
              {item.nesting?.parent === "screen-free-morning" ? (
                <Sunrise size={13} />
              ) : (
                <Moon size={13} />
              )}
              <span>{item.title}</span> <span>{compact(item.start!)}</span>
            </button>
            <NestedList
              group={item.nesting}
              item={item}
              toggle={p.toggleNested}
            />
          </div>
        ) : (
          <Card key={item.id} item={item} p={p} drag={drag} />
        ),
      )}
      {typing ? (
        <form
          data-unsaved="true"
          onSubmit={(e) => {
            e.preventDefault();
            const field = e.currentTarget.elements.namedItem(
              "title",
            ) as HTMLInputElement;
            if (field.value.trim()) {
              p.add(date, field.value.trim());
              field.value = "";
            } else type(false);
          }}
        >
          <input
            name="title"
            aria-label={"Add task to " + label(date)}
            placeholder="Task name"
            autoFocus
            onBlur={() => type(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") type(false);
            }}
          />
        </form>
      ) : (
        <button
          className="wb-add"
          onClick={() => {
            p.focusDay(date);
            type(true);
          }}
        >
          <Plus size={15} /> Add item
        </button>
      )}
    </>
  );
}

export default function Weekboard({ p }: { p: PlannerProps }) {
  const start = monday(p.date),
    end = addDays(start, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const [dragged, drag] = useState<Item | null>(null);
  const [target, aim] = useState("");
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = surface.current;
    const stack = area?.querySelector<HTMLElement>("[data-focused=true]");
    if (area && stack && area.scrollWidth > area.clientWidth) {
      area.scrollLeft =
        stack.offsetLeft - (area.clientWidth - stack.offsetWidth) / 2;
    }
  }, [p.date]);
  const clear = () => {
    drag(null);
    aim("");
  };
  return (
    <div className="wb" data-dragging={!!dragged}>
      <div className="wb-toolbar">
        <h1>
          <button onClick={() => p.open("jump")} aria-label="Jump to date">
            {label(start, { month: "long", day: "numeric" })} –{" "}
            {label(end, {
              month:
                start.slice(0, 7) !== end.slice(0, 7) ? "short" : undefined,
              day: "numeric",
            })}
            <span>{end.slice(0, 4)}</span>
            <ChevronDown size={18} />
          </button>
        </h1>
        <div className="wb-controls">
          <button
            aria-label="Previous week"
            onClick={() => p.focusDay(addDays(p.date, -7))}
          >
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => p.focusDay(TODAY)}>Today</button>
          <button
            aria-label="Next week"
            onClick={() => p.focusDay(addDays(p.date, 7))}
          >
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="wb-filter">
          <button onClick={() => p.open("filter")}>
            <SlidersHorizontal size={15} />
            {p.filter}
          </button>
          <button onClick={() => p.tab(true)}>
            <CalendarDays size={15} />
            Week
          </button>
          <button className="wb-log" onClick={() => p.open("log")}>
            <NotebookTabs size={15} />
            Log
          </button>
        </div>
      </div>
      <TodayLine p={p} />
      <div className="wb-datebar">
        {days.map((date) => (
          <button
            key={date}
            aria-label={label(date)}
            aria-pressed={p.date === date}
            onClick={() => p.focusDay(date)}
          >
            {label(date, { weekday: "short" })}
            <b>{Number(date.slice(-2))}</b>
          </button>
        ))}
      </div>
      <div className="wb-surface" ref={surface}>
        {days.map((date) => (
          <section
            key={date}
            className="wb-stack"
            data-focused={p.date === date}
            data-drop={
              date === target && dragged && dragged.date !== date
                ? "yes"
                : undefined
            }
            onDragOver={(e) => {
              if (dragged) {
                e.preventDefault();
                aim(date);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                aim("");
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged && dragged.date !== date)
                p.move(
                  dragged.continuationOf
                    ? { ...dragged.continuationOf, date: addDays(date, -1) }
                    : { ...dragged, date },
                );
              clear();
            }}
          >
            <div className="wb-head">
              <button
                onClick={() => p.focusDay(date)}
                aria-label={label(date)}
                aria-pressed={p.date === date}
              >
                <b>{Number(date.slice(-2))}</b>
                {label(date, { weekday: "long" })}
              </button>
              <button
                aria-label={"Add to " + label(date)}
                onClick={() => p.open("new", { date })}
              >
                <Plus size={16} />
              </button>
            </div>
            <VacationMarker p={p} date={date} />
            <Stack p={p} date={date} drag={(i) => (i ? drag(i) : clear())} />
          </section>
        ))}
      </div>
      <div className="wb-bottom">
        <button onClick={() => p.open("log")}>
          <NotebookTabs size={15} />
          Quick log
        </button>
        <button onClick={() => p.open("earlier")}>
          <History size={15} />
          Earlier tasks
        </button>
        <button onClick={() => p.open("routines")}>
          <Sunrise size={15} />
          Routines
        </button>
        {!LIVE_CLOCK && (
          <button onClick={() => p.open("assistant")}>
            <Sparkles size={15} />
            Try agent demo
          </button>
        )}
        <span>{LIVE_CLOCK ? clockTitle() : "Fictional week · Local only"}</span>
      </div>
    </div>
  );
}
