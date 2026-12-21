import { useState } from "react";
import { RowMotion } from "./RowMotion";
import { changeView } from "./motion";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Image,
  ImageOff,
  ListFilter,
  MoveVertical,
  Plus,
  Rows3,
  Tag,
  NotebookTabs,
  Timer,
  Type,
} from "lucide-react";
import {
  addDays,
  capacity,
  clockTitle,
  dayItems,
  duration,
  label,
  monday,
  NOW,
  time,
  TODAY,
} from "../lib/planner";
import {
  DayRow,
  filteredRows,
  isNow,
  PlannerFooter,
  type PlannerProps,
} from "./Planner";
import { IconBtn } from "./ui";

export type PageStyle = {
  cover: boolean;
  spacing: "Standard" | "Compact" | "Airy";
};
export function Month({
  date,
  focus,
}: {
  date: string;
  focus: (date: string) => void;
}) {
  const [month, setMonth] = useState(date.slice(0, 7) + "-01");
  const first = monday(month);
  const after = addDays(month, 32).slice(0, 7) + "-01";
  const before = addDays(month, -1).slice(0, 7) + "-01";
  const count =
    Math.ceil((Date.parse(after) - Date.parse(first)) / 604800000) * 7;
  return (
    <div className="nb-month">
      <div>
        <button
          onClick={() => setMonth(date.slice(0, 7) + "-01")}
          title="Show selected month"
        >
          {label(month, { month: "long", year: "numeric" })}
        </button>
        <IconBtn
          label="Previous month"
          icon={ChevronLeft}
          onClick={() => setMonth(before)}
        />
        <IconBtn
          label="Next month"
          icon={ChevronRight}
          onClick={() => setMonth(after)}
        />
      </div>
      <div className="nb-days">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const d = addDays(first, i);
          return (
            <button
              key={d}
              aria-label={label(d)}
              aria-pressed={d === date}
              aria-current={d === TODAY ? "date" : undefined}
              className={d < month || d >= after ? "faint" : ""}
              onClick={() => focus(d)}
            >
              {Number(d.slice(-2))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
function Daisy() {
  return (
    <svg className="nb-daisy" viewBox="0 0 80 80" aria-hidden="true">
      <g
        transform="rotate(-10 40 40)"
        stroke="#514638"
        strokeWidth="1.7"
        fill="#fffefb"
        strokeLinejoin="round"
      >
        {Array.from({ length: 9 }, (_, i) => (
          <path
            key={i}
            transform={"rotate(" + (40 * i + 8) + " 40 40)"}
            d="M35 31C25 11 34 4 39 5c8-1 14 9 6 26Z"
          />
        ))}
        <circle cx="40" cy="40" r="14.5" fill="#ffda73" />
      </g>
      <path
        transform="rotate(-10 40 40)"
        d="M35 36v2m10-2v2m-10 5q5 6 10 0"
        strokeLinecap="round"
        stroke="#514638"
        strokeWidth="2.3"
        fill="none"
      />
    </svg>
  );
}
export function DayNav({ p }: { p: PlannerProps }) {
  return (
    <div className="nb-nav">
      <IconBtn
        label="Previous day"
        icon={ChevronLeft}
        onClick={() => p.focusDay(addDays(p.date, -1))}
      />
      <button onClick={() => p.focusDay(TODAY)} aria-label="Back to today">
        Today
      </button>
      <IconBtn
        label="Next day"
        icon={ChevronRight}
        onClick={() => p.focusDay(addDays(p.date, 1))}
      />
    </div>
  );
}
function Summary({ p }: { p: PlannerProps }) {
  const rows = dayItems(p.items, p.date).filter(
    (i) => i.start !== null && i.kind !== "routine",
  );
  const current = rows.find((i) => isNow(i, p.items) && !i.completed);
  const next = rows.find(
    (i) => !i.completed && (p.date !== TODAY || i.start! > NOW),
  );
  const { free, gaps } = capacity(p.items, p.date);
  const largest = Math.max(0, ...gaps.map((g) => g.end - g.start));
  return (
    <div className="nb-summary">
      {p.date === TODAY && (
        <span title={clockTitle()}>
          <Clock3 size={15} />
          {time(NOW)}
        </span>
      )}
      {p.date === TODAY && current && (
        <button
          className="nb-now"
          onClick={() => p.open("edit", { item: current })}
        >
          {current.title}
        </button>
      )}
      {next && p.date >= TODAY && (
        <button
          className="nb-next"
          onClick={() => p.open("edit", { item: next })}
        >
          {current ? <ArrowRight size={14} /> : <CalendarDays size={15} />}
          <span>
            {next.title} at {time(next.start!).replace(":00", "")}
          </span>
        </button>
      )}
      <button className="nb-open" onClick={() => p.open("available")}>
        <span>
          {duration(Math.abs(free))} {free < 0 ? "short" : "unclaimed"}
        </span>{" "}
        <em>· {duration(largest)} longest gap</em>
        <ArrowUpRight size={14} />
      </button>
      <button className="nb-log" onClick={() => p.open("log")}>
        <NotebookTabs size={15} />
        Log
      </button>
    </div>
  );
}
export default function Notebook({
  p,
  style,
  configure,
}: {
  p: PlannerProps;
  style: PageStyle;
  configure: (style: PageStyle) => void;
}) {
  const [typing, setTyping] = useState(false);
  const rows = filteredRows(p.items, p.date, p.filter);
  const spacing =
    style.spacing === "Standard"
      ? "Airy"
      : style.spacing === "Airy"
        ? "Compact"
        : "Standard";
  return (
    <section
      className={"nb-page" + (style.cover ? " has-cover" : "")}
      data-spacing={style.spacing}
    >
      {style.cover && <div className="nb-cover" aria-hidden="true" />}
      <div className="nb-inner">
        {style.cover && <Daisy />}
        <div className="nb-heading">
          <h1>
            <button aria-label="Jump to date" onClick={() => p.open("jump")}>
              {label(p.date, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
              <ChevronDown size={20} />
            </button>
          </h1>
          <DayNav p={p} />
        </div>
        <Summary p={p} />
        <div className="nb-tools">
          <span>
            <Rows3 size={16} />
            Daybook
          </span>
          <button onClick={() => p.tab(true)}>
            <CalendarRange size={16} />
            Week
          </button>
          <button className="nb-filter" onClick={() => p.open("filter")}>
            <ListFilter size={16} />
            {p.filter}
          </button>
          <button
            className="nb-spacing"
            onClick={() => configure({ ...style, spacing })}
            aria-label={
              "Row spacing, " + style.spacing + ". Switch to " + spacing
            }
            title={"Switch to " + spacing.toLowerCase() + " spacing"}
          >
            <MoveVertical size={15} />
            <span>{style.spacing}</span>
          </button>
          <IconBtn
            icon={style.cover ? ImageOff : Image}
            label={style.cover ? "Hide cover" : "Show cover"}
            onClick={() =>
              changeView("planner", () =>
                configure({ ...style, cover: !style.cover }),
              )
            }
          />
        </div>
        <RowMotion
          className="nb-table"
          watch={[p.items, p.date, p.filter, style.spacing]}
          selector=".day-row"
          disabled={p.preview}
        >
          <div className="nb-cols">
            <span>
              <Type size={15} />
              Name
            </span>
            <span>
              <Clock3 size={14} />
              Time
            </span>
            <span>
              <Tag size={14} />
              Category
            </span>
            <span>
              <Timer size={14} />
              Duration
            </span>
          </div>
          {rows.map((item) => (
            <DayRow p={p} item={item} key={item.id} />
          ))}
          {typing ? (
            <form
              className="inline-add"
              onSubmit={(e) => {
                e.preventDefault();
                const input = e.currentTarget.elements.namedItem(
                  "task",
                ) as HTMLInputElement;
                if (input.value.trim()) {
                  p.add(p.date, input.value.trim());
                  input.value = "";
                } else setTyping(false);
              }}
            >
              <Plus size={16} />
              <input
                name="task"
                aria-label="Task name"
                placeholder="Task name"
                onBlur={() => setTyping(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setTyping(false);
                }}
                autoFocus
              />
              <span>Enter to save</span>
            </form>
          ) : (
            <button className="inline-add" onClick={() => setTyping(true)}>
              <Plus size={16} />
              {rows.length ? "Add item" : "Nothing here · Add item"}
            </button>
          )}
        </RowMotion>
        <PlannerFooter p={p} />
      </div>
    </section>
  );
}
