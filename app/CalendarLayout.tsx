import { useState, useRef } from "react";
import {
  Maximize2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  PanelRight,
  PanelRightClose,
  Plus,
  ListFilter,
  ArrowUpRight,
  Check,
  Coffee,
  Moon,
  Sunrise,
  CalendarRange,
  List,
} from "lucide-react";
import {
  addDays,
  capacity,
  clockTitle,
  duration,
  label,
  NOW,
  time,
  timeRange,
  TODAY,
  type Item,
} from "../lib/planner";
import {
  Calendar,
  filteredRows,
  isNow,
  PlannerFooter,
  type PlannerProps,
} from "./Planner";
import { IconBtn } from "./ui";
import { changeView } from "./motion";
import { NestedList } from "./NestedRoutines";

function Entry({ item, p }: { item: Item; p: PlannerProps }) {
  const done = !!item.completed;
  const now = isNow(item, p.items);
  const edit = () =>
    p.open(item.kind === "routine" ? "routines" : "edit", {
      item,
      date: p.date,
    });
  const Icon =
    item.nesting?.parent === "screen-free-morning"
      ? Sunrise
      : item.kind === "routine"
        ? Moon
        : item.kind === "flex"
          ? Coffee
          : CalendarDays;
  return (
    <li data-cat={item.category} className={now ? "live" : ""}>
      {item.kind === "task" ? (
        <button
          className="cal-tick"
          role="checkbox"
          aria-checked={done}
          aria-label={(done ? "Reopen " : "Complete ") + item.title}
          onClick={() => p.toggle(item)}
        >
          {done && <Check size={12} strokeWidth={3} />}
        </button>
      ) : (
        <button onClick={edit} aria-label={"Details for " + item.title}>
          <Icon size={16} />
        </button>
      )}
      <button onClick={edit} aria-label={"Edit " + item.title}>
        <span>
          {item.title}
          {item.companion && " + " + item.companion}
        </span>
        <small>
          {timeRange(item, p.items)}
          {now && <b>Now</b>}
        </small>
      </button>
      <NestedList group={item.nesting} item={item} toggle={p.toggleNested} />
    </li>
  );
}
function Agenda({ p }: { p: PlannerProps }) {
  const rows = filteredRows(p.items, p.date, p.filter);
  const { free } = capacity(p.items, p.date);
  return (
    <aside className="cal-agenda">
      <div className="cal-agenda-title">
        <h2>
          {label(p.date, { weekday: "long", day: "numeric", month: "short" })}
        </h2>
        <IconBtn
          label={p.filter + " · Filter agenda"}
          active={p.filter !== "All items"}
          icon={ListFilter}
          onClick={() => p.open("filter")}
        />
        <IconBtn
          label={"Add to " + label(p.date)}
          icon={Plus}
          onClick={() => p.open("new")}
        />
      </div>
      <button className="cal-open" onClick={() => p.open("available")}>
        <Clock3 size={14} />
        {duration(Math.abs(free))} {free < 0 ? "short" : "unclaimed"}
        <ArrowUpRight size={14} />
      </button>
      <ol key={p.date}>
        {rows.map((i) => (
          <Entry key={i.id} p={p} item={i} />
        ))}
      </ol>
      {rows.length === 0 && (
        <button onClick={() => p.open("new")}>
          <Plus size={15} />
          Add item
        </button>
      )}
    </aside>
  );
}
export default function CalendarLayout({ p }: { p: PlannerProps }) {
  const [agenda, setAgenda] = useState(true);
  const [mobileDay, setMobileDay] = useState(false);
  const mobile = useRef<HTMLButtonElement>(null);
  const day = (date: string) => {
    p.focusDay(date);
    if (mobile.current?.offsetWidth) setMobileDay(true);
    setAgenda(true);
  };
  return (
    <div
      className={
        "cal-layout" +
        (agenda ? " with-agenda" : "") +
        (mobileDay ? " show-day" : "")
      }
    >
      <div className="cal-header">
        <h1>
          <button aria-label="Jump to date" onClick={() => p.open("jump")}>
            {label(p.date, { month: "long" })}
            <em>{p.date.slice(0, 4)}</em>
            <ChevronDown size={17} />
          </button>
        </h1>
        <div className="cal-browse">
          <IconBtn
            icon={ChevronLeft}
            label={mobileDay ? "Previous day" : "Previous week"}
            onClick={() => p.focusDay(addDays(p.date, mobileDay ? -1 : -7))}
          />
          <button onClick={() => p.focusDay(TODAY)}>Today</button>
          <IconBtn
            icon={ChevronRight}
            label={mobileDay ? "Next day" : "Next week"}
            onClick={() => p.focusDay(addDays(p.date, mobileDay ? 1 : 7))}
          />
        </div>
        <span title={clockTitle()}>{time(NOW)}</span>
        <IconBtn label="Expand week" icon={Maximize2} onClick={p.expand} />
        <button
          className="btn small cal-toggle"
          aria-pressed={agenda}
          onClick={() =>
            changeView("planner", () => setAgenda((open) => !open))
          }
        >
          {agenda ? <PanelRightClose size={16} /> : <PanelRight size={16} />}
          Agenda
        </button>
        <button
          ref={mobile}
          className="btn small cal-mobile"
          onClick={() =>
            changeView("planner", () => setMobileDay((day) => !day))
          }
        >
          {mobileDay ? (
            <>
              <CalendarRange size={16} />
              Week
            </>
          ) : (
            <>
              <List size={16} />
              Day
            </>
          )}
        </button>
      </div>
      <div className="cal-split">
        <Calendar p={{ ...p, focusDay: day }} />
        <Agenda p={p} />
      </div>
      <PlannerFooter p={p} />
    </div>
  );
}
