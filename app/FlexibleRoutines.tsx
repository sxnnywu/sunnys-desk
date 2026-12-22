"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Dumbbell,
  History,
  Moon,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  X,
} from "lucide-react";
import type { DeskClock } from "../lib/clock";
import { isPausedOn } from "../lib/schedule";
import {
  addDays,
  duration,
  label,
  time,
  timeRange,
  type Item,
} from "../lib/planner";
import { clockText } from "../lib/picker";
import {
  parentWindow,
  windDownMatches,
  type NestedGroup,
  type Parent,
} from "../lib/nested";
import {
  nestedGroups,
  occurrenceById,
  occurrences,
  periodFor,
  summarize,
  type Occurrence,
  type Routine,
  type RoutineData,
} from "../lib/flexible";
import { prepareRoutine, type RoutineAction } from "../lib/routineChanges";
import { CategoryField, useCategories } from "./TaskCategories";
import { IconBtn } from "./ui";
import WhenField from "./WhenField";
import "./flexibleRoutines.css";

type Props = {
  data: RoutineData;
  review?: boolean;
  date: string;
  clock: DeskClock;
  save: (data: RoutineData, text: string) => void;
};
type Definition = Omit<Routine, "id" | "until">;
type Run = (command: RoutineAction, review?: boolean) => void;
type Review = ReturnType<typeof prepareRoutine> & {
  command: RoutineAction;
  seed: string;
  groups?: NestedGroup[];
};
type Screen =
  | { view: "home" | "templates" | "history" }
  | { view: "edit"; initial: Definition; id?: string }
  | { view: "session"; row: Occurrence; from: "home" | "history" };

const units = { daily: "day", weekly: "week", monthly: "month" };
const parentNames = {
  "wind-down": "Wind down",
  "screen-free-morning": "Screen-free morning",
};
const nestedTime = (start: number, end: number) =>
  time(start) + "–" + time(end) + (end > 1440 ? " (+1 day)" : "");
const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const status = {
  unscheduled: "Needs time",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Done",
  missed: "Missed",
  skipped: "Skipped",
  expired: "Expired",
};
const shortDay = (date: string) =>
  label(date, { month: "short", day: "numeric" });
const range = ({ first, last }: Occurrence) =>
  first === last ? label(first) : shortDay(first) + " – " + shortDay(last);
const minutes = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return value ? h * 60 + m : undefined;
};
const blockLabel = (block: Item, data: RoutineData) =>
  label(block.date) + " · " + timeRange(block, data.items);

const base = {
  title: "",
  category: "Personal",
  period: "weekly",
  count: 1,
  minutes: 30,
  carry: false,
  priority: "normal",
  strategy: "flexible",
} satisfies Omit<Definition, "since">;
const templates = [
  {
    Icon: Dumbbell,
    hint: "5 × 2h a week · Arms, legs and abs",
    routine: {
      ...base,
      title: "Workouts",
      category: "Health",
      count: 5,
      minutes: 120,
      priority: "high",
      strategy: "front",
      spacing: 1,
      recovery: 2,
      subtypes: [
        { name: "Arms", count: 2 },
        { name: "Legs", count: 2 },
        { name: "Abs", count: 1 },
      ],
      sequence: ["Arms", "Legs", "Abs", "Arms", "Legs"],
    },
  },
  {
    Icon: NotebookPen,
    hint: "15m a day · Catch up on missed days",
    routine: {
      ...base,
      title: "Journaling",
      period: "daily",
      minutes: 15,
      time: 21 * 60,
      carry: true,
    },
  },
  {
    Icon: BookOpen,
    hint: "30m a day · Start fresh each day",
    routine: {
      ...base,
      title: "Reading",
      category: "Learning",
      period: "daily",
      time: 20 * 60,
    },
  },
  { Icon: Plus, hint: "Choose your own timing and frequency", routine: base },
] as const satisfies readonly {
  Icon: typeof Plus;
  hint: string;
  routine: Omit<Definition, "since">;
}[];

function Templates({
  select,
  routines,
  date,
  pair,
}: {
  select: (draft: Omit<Definition, "since">) => void;
  routines: Routine[];
  date: string;
  pair: () => void;
}) {
  const [journals, readings] = windDownMatches(routines, date);
  const outside = [...journals, ...readings].find(
    (r) => r.placement?.parent !== "wind-down",
  );
  return (
    <>
      <p>
        Start with an example or make your own. Review the plan before saving.
      </p>
      <div>
        {outside ? (
          <p className="rf-box">
            {outside.title} already has a routine. Edit its placement to move it
            into Wind down.
          </p>
        ) : (
          !(journals.length && readings.length) && (
            <button className="rf-row" data-cat="Personal" onClick={pair}>
              <span className="rf-icon">
                <Moon size={18} />
              </span>
              <span>
                <b>Wind down</b>
                <small>
                  {journals.length
                    ? "Add Reading"
                    : readings.length
                      ? "Add Journalling"
                      : "Journalling + Reading"}
                  {" · "}Daily, inside your protected time
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          )
        )}
        {templates.map(({ Icon, hint, routine }) => (
          <button
            className="rf-row"
            data-cat={routine.category}
            key={routine.title}
            onClick={() => select(routine)}
          >
            <span className="rf-icon">
              <Icon size={18} />
            </span>
            <span>
              <b>{routine.title || "New routine"}</b>
              <small>{hint}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </>
  );
}

function NumberField({
  title,
  value,
  min = 1,
  max = 1440,
  optional,
  change,
}: {
  title: string;
  value?: number;
  min?: number;
  max?: number;
  optional?: boolean;
  change: (next: number | undefined) => void;
}) {
  return (
    <label>
      {title}
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        required={!optional}
        placeholder={optional ? "Optional" : undefined}
        value={value ?? ""}
        onChange={(e) =>
          change(e.target.value === "" ? undefined : Number(e.target.value))
        }
      />
    </label>
  );
}

function Quotas({
  draft,
  patch,
}: {
  draft: Definition;
  patch: (next: Partial<Definition>) => void;
}) {
  const types = draft.subtypes ?? [],
    sequence = draft.sequence ?? [];
  function update(next: typeof types, order = sequence) {
    const left = new Map(next.map((t) => [t.name, t.count]));
    const keep = order.filter((name) => {
      const n = left.get(name) ?? 0;
      left.set(name, n - 1);
      return n > 0;
    });
    patch({
      subtypes: next.length ? next : undefined,
      count: next.length
        ? next.reduce((n, t) => n + t.count, 0)
        : draft.count || 1,
      sequence: keep.length ? keep : undefined,
    });
  }
  return (
    <details open={!!types.length}>
      <summary>
        Session types &amp; order
        <ChevronDown size={15} />
      </summary>
      <div className="rf-stack">
        <p>
          Set a quota for each type. They add up to your total per{" "}
          {units[draft.period]}.
        </p>
        {types.map((t, i) => (
          <div className="rf-type" key={i}>
            <input
              aria-label={"Type " + (i + 1)}
              placeholder="Type name"
              maxLength={60}
              required
              value={t.name}
              onChange={(e) =>
                update(
                  types.map((row, j) =>
                    j === i ? { ...row, name: e.target.value } : row,
                  ),
                  sequence.map((name) =>
                    name === t.name ? e.target.value : name,
                  ),
                )
              }
            />
            <span>×</span>
            <input
              aria-label={"Quota for " + (t.name || "type " + (i + 1))}
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={31}
              value={t.count || ""}
              onChange={(e) =>
                update(
                  types.map((row, j) =>
                    j === i ? { ...row, count: Number(e.target.value) } : row,
                  ),
                )
              }
            />
            <IconBtn
              icon={X}
              label={"Remove " + (t.name || "type")}
              onClick={() => update(types.filter((_, j) => j !== i))}
            />
          </div>
        ))}
        <div className="rf-actions">
          <button
            className="btn small"
            type="button"
            disabled={types.length >= 31}
            onClick={() =>
              update([
                ...types,
                { name: "", count: types.length ? 1 : draft.count || 1 },
              ])
            }
          >
            <Plus size={14} />
            Add type
          </button>
          {!!types.length && (
            <small>
              {draft.count} per {units[draft.period]}
            </small>
          )}
        </div>
        {types.length > 1 && (
          <div className="rf-stack">
            <div>
              <b>Preferred order</b>
              <p>Choose types in order. Tap a step to remove it.</p>
            </div>
            {!!sequence.length && (
              <div className="rf-actions">
                {sequence.map((n, i) => (
                  <button
                    type="button"
                    className="rf-step"
                    key={i}
                    aria-label={"Remove step " + (i + 1) + " " + n}
                    onClick={() =>
                      update(
                        types,
                        sequence.filter((_, j) => i !== j),
                      )
                    }
                  >
                    {i + 1}. {n}
                    <X size={12} />
                  </button>
                ))}
              </div>
            )}
            <div className="rf-actions">
              {types.map(
                (t, i) =>
                  t.name.trim() && (
                    <button
                      type="button"
                      className="btn small"
                      key={i}
                      disabled={
                        sequence.filter((n) => n === t.name).length >= t.count
                      }
                      onClick={() => update(types, [...sequence, t.name])}
                    >
                      <Plus size={12} />
                      {t.name}
                    </button>
                  ),
              )}
              {!!sequence.length && (
                <button
                  type="button"
                  className="rf-link"
                  onClick={() => update(types, [])}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}

function Editor({
  initial,
  id,
  run,
  today,
  routines,
}: {
  initial: Definition;
  id?: string;
  run: Run;
  today: string;
  routines: Routine[];
}) {
  const [r, set] = useState<Definition>(() =>
    initial.placement
      ? {
          ...initial,
          minutes: initial.preferred ?? initial.minutes,
          minimum: initial.minimum ?? initial.minutes,
          preferred: undefined,
        }
      : initial,
  );
  const patch = (next: Partial<Definition>) => set({ ...r, ...next });
  const upcoming = initial.since > today;
  const earliest = upcoming ? initial.since : today;
  const [until, setUntil] = useState(periodFor(initial.period, earliest).last);
  const typeNames = r.subtypes?.map((t) => t.name.trim()) ?? [];
  const problem =
    r.count > 31
      ? "Use at most 31 sessions per " + units[r.period] + "."
      : new Set(typeNames).size < typeNames.length
        ? "Give each session type a different name."
        : r.placement && r.minimum && r.minutes && r.minimum > r.minutes
          ? "Minimum minutes must fit within the preferred duration."
          : "";
  const next = addDays(periodFor(initial.period, today).last, 1);
  const placement = r.placement;
  const dailyInside = placement && r.period === "daily";
  const siblings = (parent: Parent) =>
    routines.filter(
      (other) =>
        other.id !== id &&
        other.placement?.parent === parent &&
        (!other.until || other.until >= (id && !upcoming ? next : r.since)),
    );
  const sequence = placement && siblings(placement.parent);
  function place(value: string) {
    if (value === "standalone") {
      patch({ placement: undefined });
      return;
    }
    const parent = value as Parent;
    const journal = !id && initial.title === "Journaling";
    const reading = !id && initial.title === "Reading";
    const orders = siblings(parent).map((s) => s.placement!.order);
    const step =
      parent === "wind-down" && (journal ? 1 : reading ? 2 : undefined);
    const order =
      step && !orders.includes(step) ? step : Math.max(0, ...orders) + 1;
    const preferred =
      r.preferred ??
      (journal && !placement && r.minutes === 15 ? 30 : r.minutes);
    patch({
      placement: { mode: "nested", parent, order: Math.min(99, order) },
      minutes: preferred,
      preferred: undefined,
      minimum:
        r.minimum ??
        Math.min(preferred, journal ? 10 : reading ? 15 : preferred),
      carry: placement || id ? r.carry : false,
    });
  }
  return (
    <form
      className="rf-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const routine = {
          ...r,
          ...(placement && {
            time: undefined,
            preferred: r.minutes,
          }),
          title: r.title.trim(),
          subtypes: r.subtypes?.map((t) => ({ ...t, name: t.name.trim() })),
          sequence: r.sequence?.map((s) => s.trim()),
        };
        if (id) run({ action: "edit", routineId: id, routine }, true);
        else
          run(
            {
              action: "create",
              routine,
              plan:
                !placement &&
                (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                  "value",
                ) !== "link",
            },
            true,
          );
      }}
    >
      {id &&
        (upcoming ? (
          <p>
            These changes apply from the first session on or after{" "}
            {label(initial.since)}.
          </p>
        ) : (
          <p>
            Changes start {label(next)}. Your current {units[initial.period]}{" "}
            keeps its original goal.
          </p>
        ))}
      <div className="rf-pair rf-main">
        <label>
          Routine name
          <input
            required
            maxLength={100}
            value={r.title}
            placeholder="Name your routine"
            autoFocus={!r.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <CategoryField
          value={r.category}
          onChange={(category) => patch({ category })}
        />
      </div>
      <div className={placement ? "rf-pair rf-main" : "rf-stack"}>
        <label>
          Placement
          <select
            value={placement?.parent ?? "standalone"}
            onChange={(e) => place(e.target.value)}
          >
            <option value="standalone">Independent calendar block</option>
            <option value="wind-down">Inside Wind down</option>
            <option value="screen-free-morning">
              Inside Screen-free morning
            </option>
          </select>
        </label>
        {placement && (
          <NumberField
            title="Order in routine"
            max={99}
            value={placement.order || undefined}
            change={(order) =>
              patch({ placement: { ...placement, order: order ?? 0 } })
            }
          />
        )}
      </div>
      {placement && (
        <p>
          Lower numbers go first. Each activity can shorten to its minimum.
          {!!sequence?.length && placement.order > 0 && (
            <small>
              {[...sequence, r]
                .sort((a, b) => a.placement!.order - b.placement!.order)
                .map(
                  (s) => s.placement!.order + ". " + (s.title || "New routine"),
                )
                .join(" · ")}
            </small>
          )}
        </p>
      )}
      <div className={placement ? "rf-pair" : "rf-three"}>
        <label>
          Repeats
          <select
            value={r.period}
            onChange={(e) =>
              patch({ period: e.target.value as Routine["period"] })
            }
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        {typeNames.length ? (
          <label>
            Per {units[r.period]}
            <input readOnly value={r.count} title="Set by session types" />
          </label>
        ) : (
          <NumberField
            title={"Per " + units[r.period]}
            value={r.count || undefined}
            max={31}
            change={(v) => patch({ count: v ?? 0 })}
          />
        )}
        <NumberField
          title={placement ? "Preferred minutes" : "Minutes each"}
          value={r.minutes || undefined}
          change={(v) => patch({ minutes: v ?? 0 })}
        />
        {placement && (
          <NumberField
            title="Minimum minutes"
            max={r.minutes || 1440}
            value={r.minimum}
            change={(minimum) => patch({ minimum })}
          />
        )}
      </div>
      <div className="rf-pair">
        {!id && (
          <label>
            Start date
            <WhenField
              title="Start date"
              kind="date"
              required
              value={r.since}
              change={(since) => patch({ since })}
            />
          </label>
        )}
        {!placement && (
          <label>
            Preferred time
            <WhenField
              title="Preferred time"
              kind="time"
              value={clockText(r.time ?? null)}
              change={(v) => patch({ time: minutes(v) })}
              clear="Anytime"
            />
          </label>
        )}
        {id && !placement && (
          <label>
            Priority{priority(r.priority, (v) => patch({ priority: v }))}
          </label>
        )}
        {!dailyInside && (
          <label>
            Schedule
            <select
              value={r.strategy}
              onChange={(e) =>
                patch({ strategy: e.target.value as Routine["strategy"] })
              }
            >
              <option value="flexible">Flexible</option>
              <option value="front">Earlier first</option>
              <option value="even">Spread evenly</option>
            </select>
          </label>
        )}
        <label>
          Missed sessions
          <select
            value={r.carry ? "carry" : "expire"}
            onChange={(e) => patch({ carry: e.target.value === "carry" })}
          >
            <option value="expire">Expire each {units[r.period]}</option>
            <option value="carry">Keep for catch-up</option>
          </select>
        </label>
      </div>
      {!dailyInside && (
        <details>
          <summary>
            Scheduling preferences
            <ChevronDown size={15} />
          </summary>
          <div className="rf-stack">
            <div>
              <b>Preferred days</b>
              <p>Other days can work too. Leave all off for any day.</p>
            </div>
            <div className="rf-days">
              {days.map((name, i) => {
                const on = r.days?.includes(i) ?? false;
                return (
                  <button
                    type="button"
                    key={name}
                    aria-label={name}
                    aria-pressed={on}
                    onClick={() => {
                      const days = on
                        ? r.days!.filter((d) => d !== i)
                        : [...(r.days ?? []), i];
                      patch({ days: days.length ? days : undefined });
                    }}
                  >
                    {name.slice(0, 2)}
                  </button>
                );
              })}
            </div>
            {!id && !placement && (
              <label>
                Priority{priority(r.priority, (v) => patch({ priority: v }))}
              </label>
            )}
            {!placement && (
              <div className="rf-pair">
                <NumberField
                  title="Minimum minutes"
                  optional
                  max={r.minutes || 1440}
                  value={r.minimum}
                  change={(minimum) => patch({ minimum })}
                />
                <NumberField
                  title="Preferred minutes"
                  optional
                  min={r.minutes || 1}
                  value={r.preferred}
                  change={(preferred) => patch({ preferred })}
                />
              </div>
            )}
            <div className="rf-pair">
              <NumberField
                title="Days apart"
                optional
                min={0}
                max={31}
                value={r.spacing}
                change={(spacing) => patch({ spacing })}
              />
              {!placement && (
                <NumberField
                  title="Same type, days apart"
                  optional
                  min={0}
                  max={31}
                  value={r.recovery}
                  change={(recovery) => patch({ recovery })}
                />
              )}
            </div>
            <p>
              One day apart allows consecutive days. Two leaves a rest day.{" "}
              {placement
                ? "Desk spaces sessions as far apart as the period allows."
                : "Desk always respects the minimum gap and tries to leave extra recovery time between sessions of the same type."}
            </p>
          </div>
        </details>
      )}
      <Quotas draft={r} patch={patch} />
      {id ? (
        <details>
          <summary>
            Pause routine
            <ChevronDown size={15} />
          </summary>
          <div className="rf-stack">
            <p>
              Keep sessions through this date. Review any later blocks before
              removing them. Your completion history stays in place.
            </p>
            <label>
              Last day
              <WhenField
                kind="date"
                title="Last day"
                min={earliest}
                value={until}
                change={setUntil}
              />
            </label>
            <button
              type="button"
              className="btn small"
              disabled={!until}
              onClick={() =>
                run({ action: "pause", routineId: id, date: until }, true)
              }
            >
              Review pause
            </button>
          </div>
        </details>
      ) : (
        !placement && (
          <p>
            Already have blocks on your calendar? Save without planning, then
            open a session to link a block.
          </p>
        )
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="rf-foot">
        <button
          className="btn primary"
          type="submit"
          value="plan"
          disabled={!!problem}
        >
          {id ? "Review changes" : "Review plan"}
          <ArrowRight size={15} />
        </button>
        {!id && !placement && (
          <button
            className="rf-link"
            value="link"
            type="submit"
            disabled={!!problem}
          >
            Save without planning
          </button>
        )}
      </div>
    </form>
  );
}

function priority(
  value: Routine["priority"],
  change: (next: Routine["priority"]) => void,
) {
  return (
    <select
      value={value}
      onChange={(e) => change(e.target.value as Routine["priority"])}
    >
      <option value="high">High</option>
      <option value="normal">Normal</option>
      <option value="low">Low</option>
    </select>
  );
}

function allocation(o: Occurrence) {
  const n = o.nested;
  if (!n || n.start === null || n.end === null) return;
  return [
    o.routine.period !== "daily" && shortDay(n.date),
    nestedTime(n.start, n.end),
    duration(n.end - n.start),
  ]
    .filter(Boolean)
    .join(" · ");
}

function SessionRow({
  o,
  data,
  open,
  history = false,
  grouped = false,
}: {
  o: Occurrence;
  data: RoutineData;
  open: (o: Occurrence) => void;
  history?: boolean;
  grouped?: boolean;
}) {
  const { placement } = o.routine;
  const parent = placement && parentNames[placement.parent];
  const details = [
    o.completed && "Done " + label(o.completed.slice(0, 10)),
    parent && !grouped && (o.block ? "Outside " : "Inside ") + parent,
    o.block
      ? blockLabel(o.block, data)
      : placement
        ? allocation(o)
        : !o.completed && duration(o.routine.minutes),
    o.record?.misses?.length && "Missed × " + o.record.misses.length,
    o.record?.moves && "Moved × " + o.record.moves,
    grouped && o.routine.until && "Ends " + label(o.routine.until),
  ].filter(Boolean);
  return (
    <button
      className="rf-row"
      data-cat={o.routine.category}
      onClick={() => open(o)}
    >
      <span>
        <b>
          {history
            ? range(o)
            : grouped
              ? o.title
              : o.subtype || o.routine.title}
        </b>
        {history && o.subtype && " · " + o.subtype}
        <small>{details.join(" · ")}</small>
        {!grouped && o.nested?.issue && (
          <small className="rf-issue">{o.nested.issue}</small>
        )}
      </span>
      <span className="rf-state" data-state={o.status}>
        {o.nested?.issue && o.status === "unscheduled"
          ? "Doesn’t fit"
          : status[o.status]}
      </span>
      <ChevronRight size={15} />
    </button>
  );
}

function Session({
  o,
  clock,
  data,
  run,
  date,
}: Omit<Props, "save"> & { o: Occurrence; run: Run }) {
  const { routine: r, block, first, last, id } = o;
  const parent = r.placement && parentNames[r.placement.parent];
  const slot = allocation(o);
  const catchUp = last < clock.today && r.carry;
  const target = catchUp
    ? clock.today
    : date < first || date > last
      ? first
      : date;
  const earliest = first > clock.today ? first : clock.today;
  const defaultDay = block?.date ?? o.nested?.date ?? target;
  const [day, setDay] = useState(defaultDay < earliest ? earliest : defaultDay);
  const [start, setStart] = useState(block?.start ?? r.time);
  const [length, setLength] = useState(
    block ? block.end! - block.start! : r.minutes,
  );
  const [itemId, setItemId] = useState("");
  const [move, setMove] = useState(false);
  const done = o.status === "completed" || o.status === "skipped";
  const expired = o.status === "expired";
  const choices =
    parent || block || done || expired
      ? []
      : data.items
          .filter(
            (i) =>
              (i.kind === "task" || i.kind === "event") &&
              !i.taskId &&
              !i.targetId &&
              !i.seriesId &&
              !i.routineKey &&
              !i.timing &&
              i.google?.source !== "import" &&
              i.start !== null &&
              i.end !== null &&
              i.end > i.start &&
              i.date >= first &&
              i.date <= (catchUp ? clock.today : last),
          )
          .sort((a, b) => a.date.localeCompare(b.date) || a.start! - b.start!);
  return (
    <>
      <div className="rf-box" data-cat={r.category}>
        <b>{o.title}</b>
        <p>
          {status[o.status]} · For {range(o)}
        </p>
        {block && <p>{blockLabel(block, data)}</p>}
        {parent && (
          <p>
            {block ? "Outside " : "Inside "}
            {parent}
            {slot && " · " + slot}
          </p>
        )}
        {o.completed && <p>Completed {label(o.completed.slice(0, 10))}</p>}
        {!done && last < clock.today && (
          <small>
            Completing now records {label(clock.today)} as the actual completion
            date.
          </small>
        )}
        {o.record?.misses?.map((stamp, i) => (
          <small key={i}>
            Missed {label(stamp.slice(0, 10))} ·{" "}
            {time(minutes(stamp.slice(11))!)}
          </small>
        ))}
        {!!o.record?.moves && <small>Rescheduled × {o.record.moves}</small>}
      </div>
      {o.nested?.issue && <p className="rf-warning">{o.nested.issue}</p>}
      {done ? (
        <button className="btn" onClick={() => run({ action: "reopen", id })}>
          Reopen session
        </button>
      ) : (
        <>
          {(o.nested?.date ?? first) <= clock.today && (
            <button
              className="btn primary"
              onClick={() => run({ action: "complete", id })}
            >
              <Check size={16} />
              {catchUp ? "Complete catch-up today" : "Mark complete"}
            </button>
          )}
          {!expired && (
            <>
              <div className="rf-actions">
                {!parent && (
                  <button
                    className="btn small"
                    onClick={() =>
                      run(
                        {
                          action: "plan",
                          date: target,
                          routineId: r.id,
                          occurrenceId: id,
                          rebalance: !!block,
                        },
                        true,
                      )
                    }
                  >
                    <Clock3 size={14} /> Find time
                  </button>
                )}
                {block && (
                  <button
                    className="btn small"
                    onClick={() => run({ action: "unschedule", id })}
                  >
                    {parent ? "Return to " + parent : "Unschedule"}
                  </button>
                )}
                {(o.nested?.date ?? first) <= clock.today &&
                  (!o.record?.misses?.length ||
                    o.record.returnedToParent ||
                    block) && (
                    <button
                      className="btn small"
                      onClick={() => run({ action: "miss", id })}
                    >
                      Mark missed
                    </button>
                  )}
                <button
                  className="btn small"
                  onClick={() => run({ action: "skip", id })}
                >
                  Skip
                </button>
              </div>
              {!parent &&
                r.period !== "daily" &&
                first <= clock.today &&
                (block || !o.record?.misses?.length) && (
                  <button
                    className="rf-link"
                    onClick={() =>
                      run({ action: "miss", id, rebalance: true }, true)
                    }
                  >
                    <RefreshCw size={14} /> Mark missed &amp; review a new plan
                  </button>
                )}
              {block && !parent && (
                <small>
                  Unscheduling or marking missed releases the block and keeps
                  the session open. Skipping closes it.
                </small>
              )}
              {parent && !block && (
                <button
                  className="rf-link"
                  aria-expanded={move}
                  onClick={() => setMove(!move)}
                >
                  {move ? "Cancel move" : "Move outside " + parent}
                  <ChevronDown size={15} />
                </button>
              )}
              {(!parent || block || move) && (
                <form
                  className="rf-stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (start !== undefined)
                      run({
                        action: "move",
                        id,
                        date: day,
                        start,
                        end: start + length,
                      });
                  }}
                >
                  {parent && (
                    <p>
                      Only this session uses a separate calendar block. Choose a
                      free time outside protected hours.
                    </p>
                  )}
                  <div className="rf-three">
                    <label>
                      Date
                      <WhenField
                        kind="date"
                        title="Session date"
                        min={earliest}
                        max={r.carry ? undefined : last}
                        value={day}
                        change={setDay}
                        required
                      />
                    </label>
                    <label>
                      Start
                      <WhenField
                        kind="time"
                        title="Session start"
                        value={clockText(start ?? null)}
                        anchor={day}
                        change={(v) => setStart(minutes(v))}
                        required
                        placeholder="Start time"
                      />
                    </label>
                    <NumberField
                      title="Minutes"
                      min={r.minimum ?? 1}
                      value={length || undefined}
                      change={(v) => setLength(v ?? 0)}
                    />
                  </div>
                  <div className="rf-bar">
                    <small>
                      {start !== undefined &&
                        !!length &&
                        (start + length > 1440
                          ? "End by midnight"
                          : "Ends at " + time(start + length))}
                    </small>
                    <button className="btn" type="submit">
                      {block || parent ? "Move session" : "Schedule"}
                    </button>
                  </div>
                </form>
              )}
              {!!choices.length && (
                <div className="rf-stack rf-rule">
                  <label>
                    Use an existing block
                    <select
                      value={itemId}
                      onChange={(e) => setItemId(e.target.value)}
                    >
                      <option value="">Choose a calendar block</option>
                      {choices.map((i) => (
                        <option value={i.id} key={i.id}>
                          {i.title} · {blockLabel(i, data)}
                          {i.completed ? " · Done" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {itemId && (
                    <>
                      <p>
                        {choices.find((i) => i.id === itemId)?.kind === "event"
                          ? "This fixed event will become a movable routine session."
                          : "This block will become a movable routine session."}{" "}
                        Its title, time and source stay the same.
                      </p>
                      <button
                        className="btn"
                        onClick={() => run({ action: "adopt", id, itemId })}
                      >
                        Link block
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

// Keep the full quota breakdown for multi-session or longer periods.
function dailyParent(o: Occurrence) {
  return o.routine.period === "daily" && o.routine.count === 1
    ? o.nested?.parent
    : undefined;
}

function DailyProgress({
  rows,
  data,
  open,
  edit,
}: {
  rows: Occurrence[];
  data: RoutineData;
  open: (row: Occurrence) => void;
  edit: (routine: Routine) => void;
}) {
  const { parent, date, issue, remaining } = rows[0].nested!;
  const { start, end } = parentWindow(
    data.boundaries,
    date,
    parent,
    data.schedule,
  );
  return (
    <section className="rf-progress">
      <div className="rf-bar">
        <div>
          <b>{parentNames[parent]}</b>
          <small>
            {nestedTime(start, end)}
            {!issue &&
              remaining > 0 &&
              " · " + duration(remaining) + " unstructured"}
          </small>
        </div>
        <b>
          {rows.filter((o) => o.completed).length}/{rows.length} done
        </b>
      </div>
      {issue && <div className="rf-warning">{issue}</div>}
      <div>
        {rows.map((o) => (
          <div key={o.id} className="rf-bar rf-child">
            <SessionRow o={o} data={data} open={open} grouped />
            {!o.routine.until && (
              <IconBtn
                icon={Pencil}
                label={"Edit " + o.routine.title}
                onClick={() => edit(o.routine)}
              />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Progress({
  rows,
  data,
  edit,
  open,
  run,
  date,
}: {
  rows: Occurrence[];
  data: RoutineData;
  edit: () => void;
  open: (o: Occurrence) => void;
  run: Run;
  date: string;
}) {
  const r = rows[0].routine;
  const s = summarize(rows);
  return (
    <section className="rf-progress" data-cat={r.category}>
      <div className="rf-bar">
        <div>
          <b>{r.title}</b>
          <small>
            {r.category} · {range(rows[0])}
          </small>
        </div>
        <b>
          {s.completed}/{s.required} done
        </b>
        {!r.until && (
          <IconBtn icon={Pencil} label={"Edit " + r.title} onClick={edit} />
        )}
      </div>
      <div className="rf-meter" aria-hidden>
        {rows.map((o) => (
          <i key={o.id} data-state={o.status} />
        ))}
      </div>
      {!!r.subtypes?.length && (
        <p>
          {r.subtypes
            .map(
              (t) =>
                t.name +
                " " +
                rows.filter((o) => o.subtype === t.name && o.completed).length +
                "/" +
                rows.filter((o) => o.subtype === t.name).length,
            )
            .join(" · ")}
        </p>
      )}
      {!r.placement && (
        <div className="rf-stats">
          <span>
            <b>{duration(s.remainingMinutes)}</b>Remaining
          </span>
          <span>
            <b>{duration(s.scheduledMinutes)}</b>
            {s.scheduled} scheduled
          </span>
          <span>
            <b>{duration(s.unallocatedMinutes)}</b>
            {s.outstanding} unplanned
          </span>
        </div>
      )}
      <div>
        {rows.map((o) => (
          <SessionRow key={o.id} o={o} data={data} open={open} />
        ))}
      </div>
      {(!r.placement || r.until) && (
        <div className="rf-actions">
          {s.remainingMinutes > 0 && !r.placement && (
            <button
              className="btn small"
              onClick={() =>
                run(
                  { action: "plan", routineId: r.id, date, rebalance: true },
                  true,
                )
              }
            >
              <RefreshCw size={13} /> Rebalance{" "}
              {r.period === "monthly" ? "month" : "week"}
            </button>
          )}
          {r.until && <small>Ends {label(r.until)}</small>}
        </div>
      )}
    </section>
  );
}

function HistoryView({
  data,
  clock,
  open,
}: {
  data: RoutineData;
  clock: DeskClock;
  open: (o: Occurrence) => void;
}) {
  const [until, setUntil] = useState(addDays(clock.today, -1));
  const [count, setCount] = useState(30);
  const first = addDays(until, 1 - count);
  const rows = useMemo(
    () =>
      occurrences(data, first, until, clock)
        .filter((o) => o.last <= until)
        .reverse(),
    [data, clock, first, until],
  );
  return (
    <>
      <div className="rf-pair">
        <label>
          Show
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                {n} days
              </option>
            ))}
          </select>
        </label>
        <label>
          Through
          <WhenField
            kind="date"
            title="History through"
            value={until}
            change={(v) => v && setUntil(v)}
            max={addDays(clock.today, -1)}
            required
          />
        </label>
      </div>
      <p>
        Completion rates cover periods ending {shortDay(first)} –{" "}
        {shortDay(until)}. A catch-up counts toward the original period.
      </p>
      {!rows.length && <p>No periods ended in this range.</p>}
      {data.routines?.map((r) => {
        const group = rows.filter((o) => o.routine.id === r.id);
        if (!group.length) return null;
        const s = summarize(group);
        return (
          <details key={r.id} data-cat={r.category}>
            <summary>
              <span>
                <b>
                  {r.title} · {Math.round((100 * s.completed) / s.required)}%
                </b>
                <small>
                  {s.completed}/{s.required} done · {s.missed} missed ·{" "}
                  {s.rescheduled} moved
                </small>
                <small>
                  {s.skipped} skipped · {s.expired} expired
                  {r.carry
                    ? " · " + (s.outstanding + s.scheduled) + " to catch up"
                    : ""}
                </small>
              </span>
              <ChevronDown size={15} />
            </summary>
            {group.map((o) => (
              <SessionRow key={o.id} o={o} data={data} open={open} history />
            ))}
          </details>
        );
      })}
    </>
  );
}

function previewGroups(
  data: RoutineData,
  command: RoutineAction,
  clock: DeskClock,
) {
  if (command.action === "windDownPair")
    return nestedGroups(data, command.date, clock).filter(
      (g) => g.parent === "wind-down",
    );
  if (
    (command.action !== "create" && command.action !== "edit") ||
    !command.routine.placement
  )
    return;
  // An edit creates a new version after the current period.
  const r = data.routines!.at(-1)!;
  const last = periodFor(r.period, r.since).last;
  return nestedGroups(data, r.since, clock, last).filter((g) =>
    g.children.some((c) => c.id.startsWith(r.id + ":")),
  );
}

function InsidePreview({
  group,
  routines,
}: {
  group: NestedGroup;
  routines: Routine[];
}) {
  const { start, end, remaining, issue, children } = group;
  return (
    <section className="rf-progress">
      <div className="rf-bar">
        <div>
          <b>{parentNames[group.parent]}</b>
          <small>
            {label(group.date)} · {nestedTime(start, end)}
          </small>
        </div>
        <b>{duration(end - start)} protected</b>
      </div>
      <div className="rf-meter" aria-hidden>
        {children.map(
          (c) =>
            c.start !== null &&
            c.end !== null && (
              <i
                key={c.id}
                data-cat={c.category}
                data-state="scheduled"
                style={{ flex: c.end - c.start }}
              />
            ),
        )}
        {remaining > 0 && <i style={{ flex: remaining }} />}
      </div>
      {issue && <div className="rf-warning">{issue}</div>}
      <div>
        {children.map((c) => {
          const r = routines.find((r) => c.id.startsWith(r.id + ":"))!;
          return (
            <div className="rf-change rf-bar" data-cat={c.category} key={c.id}>
              <div>
                <b>{c.title}</b>
                <small>
                  {duration(r.preferred ?? r.minutes)} preferred ·{" "}
                  {duration(r.minimum ?? r.minutes)} minimum
                </small>
              </div>
              {c.start !== null && c.end !== null ? (
                <span>
                  {nestedTime(c.start, c.end)}
                  <small>{duration(c.end - c.start)} allocated</small>
                </span>
              ) : (
                <small>
                  {c.status === "unscheduled"
                    ? "Doesn’t fit"
                    : status[c.status]}
                </small>
              )}
            </div>
          );
        })}
      </div>
      <p>
        {!issue && duration(remaining) + " unstructured · "}No extra calendar
        time
      </p>
    </section>
  );
}

function Preview({
  preview,
  clock,
  apply,
  back,
}: {
  preview: Review;
  clock: DeskClock;
  apply: () => void;
  back: () => void;
}) {
  const { summary, changes, unplaced, command, data } = preview;
  const changed = changes.filter((c) => c.before || c.after);
  const canApply = command.action !== "plan" || changed.length > 0;
  const button =
    command.action === "pause"
      ? "Pause routine"
      : command.action === "edit"
        ? "Apply changes"
        : command.action === "create" &&
            !command.plan &&
            !command.routine.placement
          ? "Save routine"
          : "Apply plan";
  return (
    <>
      <div className="rf-box">
        <b>{summary}</b>
        {command.action === "windDownPair" && (
          <p>Daily from {label(command.date)} · Missed sessions expire</p>
        )}
        {command.action === "create" && (
          <p>
            {command.routine.count} per {units[command.routine.period]} ·{" "}
            {duration(command.routine.minutes)} each · From{" "}
            {label(command.routine.since)}
          </p>
        )}
        {command.action === "edit" && (
          <p>
            {command.routine.title} · {command.routine.count} per{" "}
            {units[command.routine.period]} ·{" "}
            {duration(command.routine.minutes)} each
          </p>
        )}
        {!!changed.length && (
          <p>
            {changed.length} calendar{" "}
            {changed.length === 1 ? "change" : "changes"}
          </p>
        )}
        {!canApply && !unplaced.length && <p>No calendar changes needed.</p>}
      </div>
      {preview.groups?.map((group) => (
        <InsidePreview
          key={group.date}
          group={group}
          routines={data.routines!}
        />
      ))}
      {!!unplaced.length && (
        <div className="rf-warning">
          <b>
            {unplaced.length}{" "}
            {unplaced.length === 1
              ? "session still needs"
              : "sessions still need"}{" "}
            time
          </b>
          {unplaced.map(({ id, reason }) => {
            const row = occurrenceById(data, id, clock);
            return (
              <p key={id}>
                {row && row.title + " · " + range(row) + " · "}
                {reason}
              </p>
            );
          })}
        </div>
      )}
      {!!changed.length && (
        <div>
          {changed.map(({ before, after, description }, i) => (
            <div
              key={i}
              className="rf-change"
              data-cat={(after ?? before)?.category}
            >
              {(before || after) && <b>{(after ?? before)!.title}</b>}
              {before && (
                <small>
                  <s>{blockLabel(before, data)}</s>
                </small>
              )}
              {after && <span>{blockLabel(after, data)}</span>}
              {description && description !== summary && (
                <small>{description}</small>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="rf-foot">
        <button className="rf-link" onClick={back}>
          {canApply ? "Cancel" : "Go back"}
        </button>
        {canApply && (
          <button className="btn primary" onClick={apply}>
            <Check size={16} />
            {button}
          </button>
        )}
      </div>
    </>
  );
}

export default function FlexibleRoutines({
  data,
  review,
  date: initialDate,
  clock,
  save,
}: Props) {
  const { names } = useCategories();
  const [date, setDate] = useState(initialDate);
  const [screen, setScreen] = useState<Screen>({ view: "home" });
  const [preview, setPreview] = useState<Review | undefined>(() => {
    if (!review) return;
    const command = { action: "plan" as const, date: initialDate };
    const seed = "preview";
    return { ...prepareRoutine(data, command, clock, seed), seed, command };
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const routines = data.routines ?? [];
  const startDate = date < clock.today ? clock.today : date;
  const category = (name: string) =>
    names.includes(name) ? name : (names[0] ?? name);
  const active = useMemo(
    () => occurrences(data, date, date, clock),
    [data, date, clock],
  );
  const paused = routines.filter(
    (r) =>
      r.since <= date &&
      (!r.until || date <= r.until) &&
      isPausedOn(data.schedule, date, r.id) &&
      !active.some((o) => o.routine.id === r.id),
  );
  const pending = useMemo(() => {
    if (!data.routines?.some((r) => r.carry)) return 0;
    return occurrences(
      data,
      addDays(clock.today, -30),
      addDays(clock.today, -1),
      clock,
    ).filter(
      (o) =>
        o.last < clock.today &&
        o.routine.carry &&
        o.status !== "completed" &&
        o.status !== "skipped",
    ).length;
  }, [data, clock]);
  const home = screen.view === "home";
  const templates = screen.view === "templates" || (home && !routines.length);
  const backTo = screen.view === "session" ? screen.from : "home";
  const current =
    screen.view === "session"
      ? occurrenceById(data, screen.row.id, clock)
      : undefined;
  function reset() {
    setNotice("");
    setError("");
    setPreview(undefined);
    root.current?.closest("dialog")?.scrollTo(0, 0);
    root.current?.focus({ preventScroll: true });
  }
  function go(next: Screen) {
    reset();
    setScreen(next);
  }
  function edit({ id, until, ...initial }: Routine) {
    go({ view: "edit", initial, id });
  }
  function open(row: Occurrence) {
    go({ view: "session", row, from: "home" });
  }
  function back() {
    if (!preview) return go({ view: backTo });
    if (screen.view === "edit" && "routine" in preview.command)
      setScreen({ ...screen, initial: preview.command.routine });
    reset();
  }
  function run(command: RoutineAction, review = false) {
    const seed = preview?.seed ?? crypto.randomUUID();
    try {
      const result = prepareRoutine(data, command, clock, seed);
      const groups = previewGroups(result.data, command, clock);
      const stale =
        preview &&
        JSON.stringify([preview.changes, preview.unplaced, preview.groups]) !==
          JSON.stringify([result.changes, result.unplaced, groups]);
      if (review || stale) {
        reset();
        if (stale)
          setError(
            "Your plan changed. Review the updated times before applying.",
          );
        setPreview({ ...result, command, seed, groups });
        return;
      }
      save(result.data, result.summary);
      go({ view: backTo });
      setNotice(result.summary);
      if (command.action === "create") setDate(command.routine.since);
      if (command.action === "windDownPair") setDate(command.date);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Couldn’t update this routine.",
      );
    }
  }
  return (
    <div
      ref={root}
      className="rf"
      tabIndex={-1}
      data-unsaved={
        !!preview || screen.view === "edit" || screen.view === "session"
      }
    >
      {(!home || preview) && (
        <button className="rf-link" onClick={back}>
          <ArrowLeft size={14} /> Back
        </button>
      )}
      <div
        className="rf-stack rf-screen"
        key={preview ? "review" : screen.view}
      >
        {error && <p role="alert">{error}</p>}
        {notice && (
          <p role="status">
            <Check size={14} />
            {notice}
          </p>
        )}
        {preview ? (
          <Preview
            preview={preview}
            clock={clock}
            apply={() => run(preview.command)}
            back={back}
          />
        ) : templates ? (
          <Templates
            routines={routines}
            date={startDate}
            pair={() =>
              run(
                {
                  action: "windDownPair",
                  date: startDate,
                  categories: [category("Personal"), category("Learning")],
                },
                true,
              )
            }
            select={(draft) =>
              go({
                view: "edit",
                initial: {
                  ...draft,
                  since: startDate,
                  category: category(draft.category),
                },
              })
            }
          />
        ) : screen.view === "edit" ? (
          <Editor
            routines={routines}
            initial={screen.initial}
            id={screen.id}
            today={clock.today}
            run={run}
          />
        ) : screen.view === "history" ? (
          <HistoryView
            data={data}
            clock={clock}
            open={(row) => go({ view: "session", row, from: "history" })}
          />
        ) : screen.view === "session" ? (
          current ? (
            <Session
              o={current}
              date={date}
              clock={clock}
              data={data}
              run={run}
            />
          ) : (
            <p>This session changed. Go back to see the latest plan.</p>
          )
        ) : (
          <>
            <div className="rf-bar">
              <WhenField
                kind="date"
                title="Routine date"
                value={date}
                change={(v) => v && setDate(v)}
                required
              />
              {date !== clock.today && (
                <button
                  className="rf-link"
                  onClick={() => setDate(clock.today)}
                >
                  Today
                </button>
              )}
              <button
                className="btn small"
                onClick={() => go({ view: "templates" })}
              >
                <Plus size={14} />
                New routine
              </button>
            </div>
            <div className="rf-bar">
              <button
                className="rf-link"
                onClick={() => go({ view: "history" })}
              >
                <History size={15} />
                History{pending ? " · " + pending + " to catch up (30d)" : ""}
              </button>
              {active.some((o) => !o.routine.placement) &&
                date >= clock.today && (
                  <button
                    className="btn small primary"
                    onClick={() => run({ action: "plan", date }, true)}
                  >
                    <CalendarPlus size={14} />
                    Find time
                  </button>
                )}
            </div>
            {paused.length > 0 ? (
              <p>
                {paused.map((r) => r.title).join(", ")} · Paused for vacation
              </p>
            ) : (
              !active.length && <p>No active routines on {label(date)}.</p>
            )}
            {(["screen-free-morning", "wind-down"] as const).map((parent) => {
              const rows = active
                .filter((o) => dailyParent(o) === parent)
                .sort(
                  (a, b) =>
                    a.nested!.order - b.nested!.order ||
                    a.routine.id.localeCompare(b.routine.id),
                );
              return rows.length ? (
                <DailyProgress
                  key={parent}
                  rows={rows}
                  data={data}
                  edit={edit}
                  open={open}
                />
              ) : null;
            })}
            {routines.map((r) => {
              const rows = active.filter((o) => o.routine.id === r.id);
              if (rows.length && dailyParent(rows[0])) return null;
              if (!rows.length)
                return (
                  r.since > date && (
                    <button
                      className="rf-row"
                      key={r.id}
                      onClick={() => setDate(r.since)}
                    >
                      <span>
                        <b>{r.title}</b>
                        <small>Starts {label(r.since)}</small>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  )
                );
              return (
                <Progress
                  key={r.id}
                  rows={rows}
                  data={data}
                  date={date}
                  run={run}
                  edit={() => edit(r)}
                  open={open}
                />
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
