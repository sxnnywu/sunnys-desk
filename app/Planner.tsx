import { VacationMarker } from "./VacationMarker";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  CalendarDays,
  CalendarRange,
  Clock3,
  NotebookPen,
  ChevronDown,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Check,
  Ellipsis,
  Moon,
  Sparkles,
  ArrowUpRight,
  ArrowRight,
  History,
  NotebookTabs,
  Sunrise,
  List,
  ArrowUp,
  CircleAlert,
  CalendarClock,
  Coffee,
} from "lucide-react";
import {
  type Item,
  canMove,
  addDays,
  monday,
  dayItems,
  clockTitle,
  LIVE_CLOCK,
  NOW,
  TODAY,
  time,
  timeRange,
  duration,
  label,
  capacity,
  conflicts,
  continuesOvernight,
  effectiveEnd,
} from "../lib/planner";
import { localTimestamp } from "../lib/clock";
import { IconBtn, catIcon } from "./ui";
import { NestedList, NestedWeek } from "./NestedRoutines";
import dynamic from "next/dynamic";
import CalendarGestures, { blockPosition } from "./CalendarGestures";
import { calendarBlocks, displayEnd } from "../lib/calendarBlocks";
import type { ThemeId, TaskEditor } from "./themes";
import "./calendarMotion.css";

const Artwork = dynamic(() => import("./Artwork"));

export type Panel =
  | "library"
  | "weekly"
  | "shortcuts"
  | "repeats"
  | "filter"
  | "new"
  | "edit"
  | "jump"
  | "available"
  | "routines"
  | "log"
  | "earlier"
  | "assistant"
  | "schedule"
  | "vacations"
  | "settings"
  | "gallery";
export type Filter = "All items" | "Remaining" | "Tasks" | "Events";
export type View = {
  items: Item[];
  date: string;
  filter: Filter;
  selected: string;
  expanded: boolean;
  weekTab: boolean;
};
type Props = View & {
  schedule?: import("../lib/schedule").Schedule;
  due?: Map<string, (Item | import("../lib/taskPlan").InboxTask)[]>;
  inboxCount?: number;
  weeklyStrip?: ReactNode;
  onDue?: (task: Item | import("../lib/taskPlan").InboxTask) => void;
  dropInbox?: (id: string, date: string, minute?: number) => void;
  itemsFor: (date: string) => Item[];
  split?: {
    editor: TaskEditor;
    chooseEditor: (editor: TaskEditor) => void;
    category: string;
    chooseCategory: (category: string) => void;
    inline?: { id: string; form: ReactNode };
  };
  theme: ThemeId;
  preview?: boolean;
  open: (
    panel: Panel,
    args?: { item?: Item; date?: string; minute?: number; focusTime?: boolean },
  ) => void;
  focusDay: (d: string) => void;
  onSelect: (id: string) => void;
  toggle: (item: Item) => void;
  toggleNested?: (id: string) => void;
  expand: () => void;
  tab: (week: boolean) => void;
  move: (item: Item) => void;
  add: (date: string, title: string) => void;
};
export type PlannerProps = Props;
export const isNow = (item: Item, items: Item[]) =>
  item.date === TODAY &&
  item.start !== null &&
  item.start <= NOW &&
  (effectiveEnd(item, items) ?? item.start) > NOW;
function Greeting({
  items,
  theme,
  open,
}: Pick<Props, "items" | "theme" | "open">) {
  const today = dayItems(items, TODAY).filter((i) => i.start !== null);
  const current = today.filter((item) => isNow(item, today));
  const upcoming = today.filter((i) => i.start! > NOW && i.kind !== "routine");
  const next = upcoming[0];
  const later =
    upcoming.find((i) => i.kind === "event" && i !== next) ?? upcoming[1];
  const { gaps } = capacity(items, TODAY);
  const largest = Math.max(0, ...gaps.map((g) => g.end - g.start));
  const now = current[0];
  const clock = (t: number) => time(t).replace(":00", "");
  const showItem = (item?: Item) =>
    item
      ? open(item.kind === "routine" ? "routines" : "edit", {
          item,
          date: item.date,
        })
      : open("available", { date: TODAY });
  const nowTitle =
    current.length > 1
      ? "Plans overlap"
      : (now?.title ??
        "Free for " + duration(gaps[0] ? gaps[0].end - gaps[0].start : 0));
  return (
    <div className="greeting">
      <div className="hello">
        <div className="dateline">
          <button onClick={() => open("jump")}>
            <CalendarDays size={16} />
            {label(TODAY, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </button>
          <span>·</span>
          <span className="clock" title={clockTitle()}>
            <Clock3 size={15} />
            {time(NOW)}
          </span>
        </div>
        <h1>
          Good {NOW < 720 ? "morning" : NOW < 1080 ? "afternoon" : "evening"},{" "}
          <em>
            Sunny
            <svg
              className="underline-mark"
              viewBox="0 0 150 15"
              fill="none"
              preserveAspectRatio="none"
            >
              <path
                d="M3 11Q62 -1 146 6Q109 6 68 13"
                stroke="var(--accent)"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </em>
          <svg
            className="heart"
            viewBox="0 0 50 48"
            fill="var(--accent)"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            <path d="M22 41C16 33 0 18 6 10Q13 1 24 19C26 8 39 -2 44 9C50 20 31 33 22 41Z" />
          </svg>
        </h1>
        <div className="glance">
          <button onClick={() => showItem(now)}>
            <span>
              <i />
              Now
              {current.length === 1
                ? " · until " + clock(effectiveEnd(now, today)!)
                : ""}
            </span>
            <strong title={current.map((i) => i.title).join(" + ")}>
              {nowTitle}
            </strong>
          </button>
          <button onClick={() => showItem(next)}>
            <span>
              <i />
              Next{next ? " · in " + duration(next.start! - NOW) : ""}
            </span>
            <strong>{next?.title ?? "Open time"}</strong>
          </button>
          <button onClick={() => showItem(later)}>
            <span>
              <i />
              Later{later ? " · " + clock(later.start!) : ""}
            </span>
            <strong>{later?.title ?? "Open time"}</strong>
          </button>
          <button onClick={() => open("available", { date: TODAY })}>
            <span>
              <i />
              Largest gap
            </span>
            <strong>
              {duration(largest)} free <ArrowUpRight size={14} />
            </strong>
          </button>
        </div>
      </div>
      <Artwork theme={theme} />
    </div>
  );
}

export function DayRow({ item, p }: { item: Item; p: Props }) {
  const end = effectiveEnd(item, p.items);
  const current = isNow(item, p.items),
    done = !!item.completed,
    task = item.kind === "task",
    routine = item.kind === "routine";
  const clash = conflicts(p.items, item).length > 0;
  const Icon = catIcon(item.category);
  const edit = () =>
    p.open(routine ? "routines" : "edit", { item, date: item.date });
  return (
    <div
      className={
        "day-row " +
        (current ? "current " : "") +
        (done ? "done " : "") +
        (p.selected === item.id ? "chosen" : "")
      }
      data-cat={item.category}
      onMouseEnter={() => p.onSelect(item.id)}
      onMouseLeave={() => p.onSelect("")}
      onFocus={() => p.onSelect(item.id)}
      onBlur={() => p.onSelect("")}
    >
      {task ? (
        <button
          className="tick"
          role="checkbox"
          aria-checked={done}
          aria-label={(done ? "Reopen " : "Complete ") + item.title}
          onClick={() => p.toggle(item)}
        >
          <span>{done && <Check size={13} strokeWidth={3} />}</span>
        </button>
      ) : (
        <button
          className="tick"
          onClick={edit}
          aria-label={
            (routine ? "Protected time" : "Fixed event") + " · " + item.title
          }
        >
          {item.nesting?.parent === "screen-free-morning" ? (
            <Sunrise size={17} />
          ) : routine ? (
            <Moon size={17} />
          ) : item.kind === "flex" ? (
            <Coffee size={16} />
          ) : (
            <CalendarDays size={16} />
          )}
        </button>
      )}
      <button
        className="row-time"
        onClick={edit}
        title={item.start === null ? "Set time" : timeRange(item, p.items)}
      >
        {item.start === null ? "Anytime" : time(item.start)}
      </button>
      <button onClick={edit} className="row-title" title={item.title}>
        <span>
          {item.title}
          {item.companion && " + " + item.companion}
        </span>
        {clash && <CircleAlert color="var(--alert)" size={15} />}
        {current && <small>Now</small>}
        {item.due && (
          <small>
            Due{" "}
            {item.due === TODAY
              ? "today"
              : label(item.due, { month: "short", day: "numeric" })}
          </small>
        )}
      </button>
      <button onClick={edit} className="category" aria-label={item.category}>
        <Icon size={13} />
        {item.category}
      </button>
      {p.theme === "notebook" && (
        <button className="nb-duration" onClick={edit}>
          {item.start !== null && end !== null
            ? duration(end - item.start)
            : "—"}
        </button>
      )}
      <IconBtn icon={Ellipsis} label={"Edit " + item.title} onClick={edit} />
      <NestedList group={item.nesting} item={item} toggle={p.toggleNested} />
    </div>
  );
}

export function filteredRows(
  items: Item[],
  date: string,
  filter: Filter,
  includeReservations = false,
) {
  return dayItems(items, date).filter((i) => {
    if (!includeReservations && i.kind === "flex" && i.start === null)
      return false;
    if (
      i.kind === "routine" &&
      i.id !== "wind-" + date &&
      !i.nesting?.children.length
    )
      return false;
    if (filter === "Remaining") {
      const end = effectiveEnd(i, items);
      return (
        !i.completed &&
        !(
          date <= TODAY &&
          end !== null &&
          (date < TODAY || end <= NOW) &&
          i.kind !== "task"
        )
      );
    }
    if (filter === "Tasks") return i.kind === "task";
    if (filter === "Events") return i.kind === "event";
    return true;
  });
}

function Day({ date, p }: { date: string; p: Props }) {
  const [fold, setFold] = useState(false),
    [typing, setTyping] = useState(false);
  const rows = filteredRows(p.items, date, p.filter);
  const heading =
    date === TODAY
      ? "Today"
      : date === addDays(TODAY, 1)
        ? "Tomorrow"
        : label(date, { weekday: "long" });
  return (
    <section className="day-group">
      <div className="day-label">
        <button aria-expanded={!fold} onClick={() => setFold(!fold)}>
          <ChevronDown
            size={16}
            style={{ transform: fold ? "rotate(-90deg)" : "" }}
          />
          <strong className={date === TODAY ? "today-mark" : ""}>
            {heading}
          </strong>
          <span>
            {label(date, {
              weekday:
                date <= addDays(TODAY, 1) && date >= TODAY
                  ? "short"
                  : undefined,
              month: "short",
              day: "numeric",
            })}
          </span>
        </button>
        <VacationMarker p={p} date={date} />
        <div className="ml-auto flex items-center gap-1">
          <IconBtn
            icon={Sunrise}
            label={"Daily routines for " + label(date)}
            onClick={() => p.open("routines", { date })}
          />
          <IconBtn
            icon={Plus}
            label={"Add to " + label(date)}
            onClick={() => p.open("new", { date })}
          />
        </div>
      </div>
      {!fold && (
        <>
          {rows.map((item) => (
            <DayRow key={item.id} item={item} p={p} />
          ))}
          {typing ? (
            <form
              className="inline-add"
              onSubmit={(e) => {
                e.preventDefault();
                const field = e.currentTarget.elements.namedItem(
                  "task",
                ) as HTMLInputElement;
                if (field.value.trim()) {
                  p.add(date, field.value.trim());
                  field.value = "";
                } else setTyping(false);
              }}
            >
              <Plus size={16} />
              <input
                placeholder="Task name"
                name="task"
                aria-label="Task name"
                autoFocus
                onBlur={() => setTyping(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setTyping(false);
                }}
              />
              <span>Enter to save</span>
            </form>
          ) : (
            <button className="inline-add" onClick={() => setTyping(true)}>
              <Plus size={15} />
              {rows.length ? "Add item" : "Nothing here · Add item"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Daybook({ p }: { p: Props }) {
  const list = useRef<HTMLDivElement>(null);
  const count = Math.round(
    (Date.parse(addDays(monday(p.date), 7)) - Date.parse(p.date)) / 86400000,
  );
  useEffect(() => {
    list.current?.scrollTo({ top: 0 });
  }, [p.date, p.filter]);
  return (
    <section className="paper daybook">
      <div className="pane-head">
        <h2>
          <NotebookPen />
          Daybook
        </h2>
        <div className="tools">
          <button className="btn small" onClick={() => p.open("filter")}>
            <SlidersHorizontal size={14} />
            {p.filter}
            <ChevronDown size={14} />
          </button>
          <span className="divider" />
          <IconBtn
            icon={CalendarClock}
            label="Jump to date"
            onClick={() => p.open("jump")}
          />
        </div>
      </div>
      <div className="day-list" ref={list} key={p.preview ? "preview" : "main"}>
        {Array.from(
          { length: p.preview ? Math.min(2, count) : count },
          (_, i) => {
            const d = addDays(p.date, i);
            return <Day date={d} key={d} p={p} />;
          },
        )}
        <button
          className="next-week"
          onClick={() => p.focusDay(addDays(p.date, count))}
        >
          Next week <ArrowRight size={15} />
        </button>
      </div>
      <Availability p={p} />
    </section>
  );
}
export function Availability({ p }: { p: Props }) {
  const cap = capacity(p.items, p.date);
  const reserved = dayItems(p.items, p.date).filter(
    (x) => x.kind === "flex" && x.start === null,
  );
  return (
    <button className="availability" onClick={() => p.open("available")}>
      <Clock3 size={17} />
      <b>
        {duration(Math.abs(cap.free))} {cap.free < 0 ? "short" : "unclaimed"}
      </b>
      <span>
        {cap.reserved
          ? duration(cap.reserved) + " reserved"
          : cap.gaps.length + " open gaps"}
        {reserved.length > 0
          ? " · " + reserved.map((r) => r.title).join(" & ")
          : ""}
      </span>
      <ChevronRight size={17} />
    </button>
  );
}
const tiny: Record<string, string> = {
  Workout: "Gym",
  Design: "UX",
  Lunch: "Meal",
  LinkedIn: "Post",
  "Oro call": "Oro",
  Dinner: "Dine",
  Unwind: "Rest",
  Pilates: "Fit",
  Coffee: "Café",
  Books: "Read",
  Pottery: "Clay",
  Dentist: "Appt",
  Research: "Read",
  Brunch: "Eat",
  Museum: "Art",
  Movie: "Film",
  Market: "Shop",
  Family: "Call",
};
function blockTime(start: number, end: number | null) {
  const compact = (minute: number) =>
    time(minute).replace(":00", "").replace(" ", "").toLowerCase();
  if (end === null) return compact(start);
  const from = compact(start);
  const to = compact(end);
  return (
    (from.slice(-2) === to.slice(-2) ? from.slice(0, -2) : from) + "–" + to
  );
}

export function Calendar({ p }: { p: Props }) {
  const weekStart = monday(p.date);
  const week = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );
  const currentWeek = week.includes(TODAY);
  const days = useMemo(
    () =>
      week.map((date) =>
        dayItems(p.items, date).filter((i) => i.start !== null),
      ),
    [week, p.items],
  );
  const full = p.expanded;
  const scrollArea = useRef<HTMLDivElement>(null);
  const earliest = Math.min(
    currentWeek ? Math.min(8, Math.floor(NOW / 60)) : 8,
    ...days
      .flat()
      .filter((i) => i.kind !== "routine" || !!i.nesting?.children.length)
      .map((i) => Math.floor(i.start! / 60)),
  );
  // Moving the earliest task later must not remove hours above the drop
  // and shift the whole grid. Recalculate the range when leaving this week.
  const [range, setRange] = useState({ weekStart, earliest });
  const from =
    range.weekStart === weekStart
      ? Math.min(earliest, range.earliest)
      : earliest;
  useLayoutEffect(() => {
    if (range.weekStart !== weekStart || range.earliest !== from)
      setRange({ weekStart, earliest: from });
  }, [weekStart, from, range]);
  const first = full ? 0 : from;
  const hours = 24 - first;
  useLayoutEffect(() => {
    const area = scrollArea.current;
    const grid = area?.querySelector<HTMLElement>(".calendar-body");
    const dates = area?.querySelector<HTMLElement>(".day-heads");
    if (!area || !grid || !dates) return;
    if (!full) area.scrollLeft = 0;
    if (p.theme !== "timeline") {
      const initial = LIVE_CLOCK && currentWeek ? Math.max(0, NOW / 60 - 2) : 7;
      area.scrollTop = full ? (grid.clientHeight / 24) * initial : 0;
      return;
    }

    // Start near now. Zoom around the time the user is viewing, including
    // when the Style panel changes the available space on a narrow screen.
    let lastHeight = 0;
    let lastViewport = 0;
    let center = NOW / 60 - first;
    const rememberCenter = () => {
      // Shrinking the grid can clamp scrollTop before the resize callback.
      if (lastHeight && Math.abs(grid.clientHeight - lastHeight * hours) < 1)
        center = (area.scrollTop + lastViewport / 2) / lastHeight;
    };
    const alignHours = () => {
      const height = grid.getBoundingClientRect().height / hours;
      const viewport =
        area.clientHeight -
        dates.offsetHeight -
        parseFloat(getComputedStyle(grid).marginTop);
      if (
        !height ||
        viewport <= 0 ||
        (height === lastHeight && viewport === lastViewport)
      )
        return;
      const visibleHours = viewport / height;
      if (!lastHeight || lastHeight * hours <= lastViewport + 1) {
        // Start at the first hour if the current block will still be in view.
        const now = NOW / 60 - first;
        const start =
          now + 1 <= visibleHours ? 0 : Math.floor(now - visibleHours / 2);
        area.scrollTop = Math.max(0, start) * height;
      } else {
        area.scrollTop = center * height - viewport / 2;
      }
      lastHeight = height;
      lastViewport = viewport;
      rememberCenter();
    };
    alignHours();
    area.addEventListener("scroll", rememberCenter);
    const observer = new ResizeObserver(alignHours);
    observer.observe(area);
    observer.observe(grid);
    observer.observe(dates);
    return () => {
      area.removeEventListener("scroll", rememberCenter);
      observer.disconnect();
    };
  }, [p.theme, full, hours, first, currentWeek, TODAY]);
  // Opening a row should reveal its matching block without scrolling the page.
  // Hovering and typing in the inline form leave the user's scroll alone.
  const editingId = p.split?.inline?.id;
  useLayoutEffect(() => {
    const area = scrollArea.current;
    if (!editingId || !area) return;
    const block =
      area.querySelector<HTMLElement>(".lane.focused .block-event.linked") ??
      area.querySelector<HTMLElement>(".block-event.linked");
    const header = area.querySelector(".day-heads");
    if (!block || !header) return;
    const rect = block.getBoundingClientRect();
    const top = header.getBoundingClientRect().bottom;
    const bottom = area.getBoundingClientRect().bottom;
    if (rect.top < top || rect.bottom > bottom) {
      area.scrollBy({
        top: rect.top - top - Math.max(0, (bottom - top - rect.height) / 2),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
      // Direct manipulation takes over immediately if the reveal is in flight.
      const stop = () =>
        area.scrollTo({ top: area.scrollTop, behavior: "instant" });
      area.addEventListener("pointerdown", stop, { once: true });
      return () => area.removeEventListener("pointerdown", stop);
    }
  }, [editingId]);
  // Hover and pointer movement only change the highlight, never the layout.
  const blocks = useMemo(
    () =>
      days.map((day) => {
        const visible = day.filter((i) => displayEnd(i, day) > first * 60);
        // Browser tooltips open below the pointer and can cover the next
        // block's checklist. Keep the time in its accessible description.
        const checklists = visible.filter((i) => i.nesting?.children.length);
        return calendarBlocks(visible, first * 60, day).map((block) => ({
          ...block,
          nearChecklist: checklists.some(
            (i) => i.start! <= block.end + 15 && i.end! > block.start,
          ),
          warning: !block.open && conflicts(day, block.item).length > 0,
        }));
      }),
    [days, first],
  );
  const previous = useRef({ weekStart, blocks });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { weekStart, blocks };
    const area = scrollArea.current;
    if (
      !area ||
      p.preview ||
      before.blocks === blocks ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    if (before.weekStart !== weekStart) {
      // Treat the week as one surface and keep its scroll position and focus.
      const fade = area.animate([{ opacity: 0.4 }, { opacity: 1 }], {
        duration: 155,
        easing: "ease-out",
      });
      return () => fade.cancel();
    }
    // A drop, edit or undo settles in the final slot. Never animate coordinates
    // or sizes since they also determine the next drag's hit region.
    const last = new Map(
      before.blocks.flat().map((b) => [b.item.date + b.item.id, b]),
    );
    for (const { item, start, end } of blocks.flat()) {
      const old = last.get(item.date + item.id);
      if (
        item.kind === "routine" ||
        (old && start === old.start && end === old.end)
      )
        continue;
      const block = area.querySelector<HTMLElement>(
        `[data-calendar-lane="${item.date}"] [data-block-id="${CSS.escape(item.id)}"]`,
      );
      block?.animate(
        [{ opacity: 0.45, boxShadow: "0 0 0 2px var(--edge)" }, {}],
        {
          duration: 180,
          easing: "ease-out",
        },
      );
    }
  }, [weekStart, blocks, p.preview]);
  return (
    <section className={"paper week-pane" + (full ? " expanded" : "")}>
      {(p.theme !== "calendar" || full) && (
        <div className="pane-head">
          <h2>
            <CalendarRange />
            {currentWeek ? "This week" : "Week"}{" "}
          </h2>
          <button className="week-range" onClick={() => p.open("jump")}>
            {label(week[0], { month: "short", day: "numeric" })} –{" "}
            {label(week[6], {
              month:
                week[6].slice(0, 7) === week[0].slice(0, 7)
                  ? undefined
                  : "short",
              day: "numeric",
            })}
            <ChevronDown size={13} />
          </button>
          <div className="tools">
            <IconBtn
              icon={ChevronLeft}
              label="Previous week"
              onClick={() => p.focusDay(addDays(p.date, -7))}
            />
            <button className="btn small" onClick={() => p.focusDay(TODAY)}>
              Today
            </button>
            <IconBtn
              icon={ChevronRight}
              label="Next week"
              onClick={() => p.focusDay(addDays(p.date, 7))}
            />
            <span className="divider" />
            <IconBtn
              icon={full ? Minimize2 : Maximize2}
              label={full ? "Back to daybook" : "Expand week"}
              onClick={p.expand}
            />
          </div>
        </div>
      )}
      <CalendarGestures area={scrollArea} p={p} />
      <div className="calendar-overflow" ref={scrollArea}>
        <div className="calendar">
          <div className="day-heads">
            <span />
            {week.map((date) => (
              <button
                key={date}
                onClick={() => {
                  p.focusDay(date);
                  if (full) p.expand();
                  else if (p.weekTab) p.tab(false);
                }}
                className={
                  (date === TODAY ? "is-today " : "") +
                  (date === p.date ? "is-active" : "")
                }
                title={[
                  label(date),
                  ...(p.due?.get(date) ?? []).map((t) => "Due · " + t.title),
                ].join(" · ")}
                data-calendar-date={date}
                data-has-due={!!p.due?.get(date)?.length || undefined}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes("application/x-desk-task"))
                    e.preventDefault();
                }}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData("application/x-desk-task");
                  if (id) {
                    e.preventDefault();
                    p.dropInbox?.(id, date);
                  }
                }}
                aria-current={date === TODAY ? "date" : undefined}
                aria-label={label(date)}
              >
                <span>{label(date, { weekday: "short" })}</span>
                <b>{Number(date.slice(-2))}</b>
              </button>
            ))}
            {week.map((date, index) => (
              <VacationMarker
                key={"trip-" + date}
                p={p}
                date={date}
                column={index + 2}
              />
            ))}
          </div>
          <div
            className="calendar-body"
            style={{ "--hours": hours } as CSSProperties}
          >
            <div className="hour-labels">
              {Array.from({ length: hours }, (_, i) => (
                <span key={i} style={{ top: (i / hours) * 100 + "%" }}>
                  {time((i + first) * 60).replace(":00", "")}
                </span>
              ))}
            </div>
            {week.map((date, n) => (
              <div
                key={date}
                className={"lane " + (date === p.date ? "focused" : "")}
                data-calendar-lane={date}
                data-first-minute={first * 60}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes("application/x-desk-task"))
                    e.preventDefault();
                }}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData("application/x-desk-task");
                  if (!id) return;
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  p.dropInbox?.(
                    id,
                    date,
                    Math.max(
                      0,
                      Math.min(
                        1425,
                        first * 60 +
                          Math.floor(
                            ((e.clientY - rect.top) / rect.height) * hours * 4,
                          ) *
                            15,
                      ),
                    ),
                  );
                }}
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const minute =
                    first * 60 +
                    Math.floor(
                      ((e.clientY - rect.top) / rect.height) * hours * 2,
                    ) *
                      30;
                  p.open("new", { date, minute });
                }}
              >
                {blocks[n].map((block) => {
                  const { item, start, end, width, left, warning, open } =
                    block;
                  const range = timeRange(item, days[n]);
                  const flexible = item.kind === "task" || item.kind === "flex";
                  const movable = canMove(item);
                  const style = {
                    ...blockPosition(first * 60, start, end, open),
                    width: `calc(${width}% - 3px)`,
                    left: `calc(${left}% + 1px)`,
                  };
                  const className =
                    "block-event " +
                    item.kind +
                    (p.split?.category && p.split.category !== item.category
                      ? " other-category"
                      : "") +
                    (open ? " calendar-point" : "") +
                    (end - start <= 35 ? " short" : "") +
                    (item.id === p.selected ? " linked" : "") +
                    (warning ? " conflict" : "");
                  const select = () => p.onSelect(item.id);
                  const clear = () => p.onSelect("");
                  const show = () => {
                    p.focusDay(date);
                    p.open(item.kind === "routine" ? "routines" : "edit", {
                      item,
                      date,
                    });
                  };
                  if (item.nesting?.children.length)
                    return (
                      <div
                        key={item.id}
                        data-block-id={item.id}
                        data-cat={item.category}
                        className={className + " nr-week"}
                        style={style}
                        onFocus={select}
                        onBlur={clear}
                        onMouseEnter={select}
                        onMouseLeave={clear}
                      >
                        <NestedWeek
                          item={item}
                          group={item.nesting}
                          warnings={warning}
                          open={show}
                          toggle={p.toggleNested}
                        />
                      </div>
                    );
                  return (
                    <button
                      key={item.id}
                      data-block-id={item.id}
                      data-completed={!!item.completed || undefined}
                      data-cat={item.category}
                      title={
                        block.nearChecklist
                          ? undefined
                          : item.title +
                            " · " +
                            range +
                            (item.routineKey ? " · Flexible routine" : "")
                      }
                      aria-label={"Open " + item.title + " on " + label(date)}
                      aria-description={
                        item.category +
                        " · " +
                        range +
                        (item.routineKey
                          ? " · Flexible routine"
                          : flexible
                            ? " · Flexible time"
                            : " · Fixed time") +
                        (open
                          ? " · No end time"
                          : item.end === null
                            ? " · Until next item"
                            : "")
                      }
                      className={className}
                      style={style}
                      data-calendar-source={movable ? item.id : undefined}
                      onFocus={select}
                      onBlur={clear}
                      onMouseEnter={select}
                      onMouseLeave={clear}
                      onClick={show}
                    >
                      {p.theme === "timeline" ? (
                        <span className="block-copy">
                          <span className="wide-title">
                            {warning ? "! " : ""}
                            {item.routineKey && (
                              <span aria-label="Flexible routine">↻ </span>
                            )}
                            {item.title}
                          </span>
                          {continuesOvernight(item) ? (
                            <small className="block-time overnight">
                              <span>{blockTime(item.start!, item.end)} </span>
                              +1d
                            </small>
                          ) : item.continuationOf ? (
                            <small className="block-time overnight">
                              Until {blockTime(end, null)}
                            </small>
                          ) : (
                            <small className="block-time">
                              {blockTime(item.start!, open ? null : end)}
                            </small>
                          )}
                        </span>
                      ) : (
                        <span className="wide-title">
                          {warning ? "! " : ""}
                          {full ? item.title : item.short || item.title}
                        </span>
                      )}
                      {!full && p.theme === "calendar" && (
                        <span className="cal-long">
                          {warning ? "! " : ""}
                          {item.title}
                        </span>
                      )}
                      {!full && p.theme !== "timeline" && (
                        <span className="tiny-title">
                          {warning ? "! " : ""}
                          {tiny[item.short || ""] || item.short || item.title}
                        </span>
                      )}
                      {p.theme !== "timeline" && full && end - start >= 60 && (
                        <small>{range}</small>
                      )}
                      {movable && (item.end ?? 0) <= 1440 && (
                        <i className="calendar-resize" title="Drag to resize" />
                      )}
                    </button>
                  );
                })}
                {date === TODAY && (
                  <time
                    className="time-marker"
                    aria-label={"Now · " + time(NOW)}
                    dateTime={localTimestamp({ today: TODAY, now: NOW })}
                    style={{
                      top: ((NOW - first * 60) / (hours * 60)) * 100 + "%",
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      {full && (
        <div className="cal-help">
          Select any gap to add an item. Drag tasks to move or pull the lower
          edge to resize.
        </div>
      )}
    </section>
  );
}

export default function Planner(p: Props) {
  return (
    <>
      <Greeting theme={p.theme} items={p.items} open={p.open} />
      <div className="mobile-controls">
        <button
          className={!p.weekTab ? "active" : ""}
          onClick={() => p.tab(false)}
        >
          <List size={16} />
          Daybook
        </button>
        <button
          className={p.weekTab ? "active" : ""}
          onClick={() => p.tab(true)}
        >
          <CalendarRange size={16} />
          Week
        </button>
        <button onClick={() => p.open("log")}>
          <NotebookTabs size={16} />
          Log
        </button>
      </div>
      {p.date !== TODAY && !p.expanded && (
        <div className="back-today">
          <button onClick={() => p.focusDay(TODAY)}>
            <ArrowUp size={14} />
            Back to today
          </button>
          <button onClick={() => p.open("jump")}>
            {label(p.date, { month: "long", day: "numeric", year: "numeric" })}
            <ChevronDown size={14} />
          </button>
        </div>
      )}
      <div
        className={
          "columns" +
          (p.expanded ? " full" : "") +
          (p.weekTab ? " week-tab" : "")
        }
      >
        <Daybook p={p} />
        <Calendar p={p} />
      </div>
      <PlannerFooter p={p} />
    </>
  );
}
export function PlannerFooter({ p }: { p: Props }) {
  return (
    <footer>
      <button onClick={() => p.open("log")}>
        <NotebookTabs size={16} />
        Quick log
      </button>
      <button onClick={() => p.open("earlier")}>
        <History size={16} />
        Earlier tasks
      </button>
      <button onClick={() => p.open("routines")}>
        <Sunrise size={16} />
        Routines
      </button>
      {!LIVE_CLOCK && (
        <button onClick={() => p.open("assistant")}>
          <Sparkles size={16} />
          Try agent demo
        </button>
      )}
      <span>{LIVE_CLOCK ? clockTitle() : "Fictional week · Local only"}</span>
    </footer>
  );
}
