"use client";

import WhenField from "./WhenField";
import { ZoneSelect } from "./ScheduleSettings";
import {
  anchorItem,
  localAt,
  projectItem,
  toInstant,
  zoneOn,
  type Schedule,
} from "../lib/schedule";
import { clockText as clock, endMinute } from "../lib/picker";
import { useId, useState, useLayoutEffect, useRef } from "react";
import {
  ChevronDown,
  CircleCheck,
  Clock3,
  Earth,
  LockKeyhole,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  capacity,
  addDays,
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
import { CategoryField, useCategories } from "./TaskCategories";
import { RowMotion } from "./RowMotion";
import QuickTask from "./QuickTask";
import { parseQuickTask, type QuickPatch } from "../lib/quickTask";
import {
  repeatFor,
  isPaused,
  repeatProblem,
  seriesProblem,
  nextDates,
  type Series,
  type RepeatAction,
  type RepeatRule,
  type RepeatScope,
} from "../lib/recurrence";
import Repeat from "./Repeat";
import type { TaskEditor } from "./themes";
import "./edit.css";

import type { Reading } from "../lib/extrasData";
import type { WeeklyTarget } from "../lib/taskPlan";
export type PlanOptions = {
  inbox: boolean;
  additional: Item[];
  goalCount?: number;
  release: boolean;
};
type Props = {
  schedule?: Schedule;
  shelf: Reading[];
  targets: WeeklyTarget[];
  routineProblem?: (candidate: Item) => string;
  archive?: (item: Item) => void;
  item: Item;
  series: Series[];
  itemsFor: (date: string) => Item[];
  onAction: (action: RepeatAction) => void;
  focusTime?: boolean;
  fields?: EditorFields;
  setFields: (fields: EditorFields) => void;
  fresh: boolean;
  save: (
    item: Item,
    rule?: RepeatRule,
    scope?: RepeatScope,
    more?: boolean,
    options?: PlanOptions,
  ) => void;
  remove: (item: Item) => void;
  variant?: TaskEditor;
  close: () => void;
};

const kinds = [
  { id: "task", name: "Task", Icon: CircleCheck },
  { id: "event", name: "Fixed event", Icon: LockKeyhole },
  { id: "flex", name: "Flexible", Icon: Clock3 },
] as const;

function minutes(value: string) {
  const [h, m] = value.split(":").map(Number);
  return value ? h * 60 + m : null;
}

function dayOffset(date: string, other: string) {
  return (Date.parse(other) - Date.parse(date)) / 86_400_000;
}

function Adjust({
  field,
  canGoEarlier,
  canGoLater,
  move,
}: {
  field: "Date" | "Start" | "End";
  canGoEarlier: boolean;
  canGoLater: boolean;
  move: (delta: number) => void;
}) {
  const day = field === "Date";
  const step = day ? 1 : 15;
  const amount = day ? "1 day" : "15 minutes";
  return (
    <div className="ei-adjust" data-field={field}>
      <button
        type="button"
        aria-label={`${field} ${amount} earlier`}
        disabled={!canGoEarlier}
        onClick={() => move(-step)}
      >
        {day ? "−1d" : "−15m"}
      </button>
      <button
        type="button"
        aria-label={`${field} ${amount} later`}
        disabled={!canGoLater}
        onClick={() => move(step)}
      >
        {day ? "+1d" : "+15m"}
      </button>
    </div>
  );
}

export type EditorFields = ReturnType<typeof fieldsFor>;

function fieldsFor(item: Item, series: Series[]) {
  return {
    title: item.title,
    shelfId: item.shelfId ?? "",
    inbox: false,
    targetId: item.targetId ?? "",
    weeklyCount: undefined as string | undefined,
    release: false,
    additional: [] as Item[],
    rule: repeatFor(series, item),
    scope: "one" as RepeatScope,
    kind: item.kind,
    category: item.category,
    date: item.date,
    from: clock(item.start),
    to: clock(item.end),
    zone: item.timing?.zone as string | undefined,
    arrivalZone: item.timing?.endZone ?? "",
    arrivalOffset:
      item.timing?.endZone && item.end !== null
        ? Math.floor(item.end / 1440)
        : undefined,
    reviewZone: item.reviewZone,
    due: item.due ?? "",
    done: !!item.completed,
    inProgress: !!item.inProgress,
    reserved: String(
      item.minutes ??
        (item.start !== null && item.end !== null ? item.end - item.start : 20),
    ),
  };
}

export default function EditItem({
  schedule,
  shelf,
  targets,
  routineProblem,
  archive,
  item,
  series,
  itemsFor,
  focusTime,
  onAction,
  fields = fieldsFor(item, series),
  setFields,
  fresh,
  save,
  remove,
  variant,
  close,
}: Props) {
  const inline = variant === "inline";
  const quick = variant === "quick";
  const panel = variant === "panel";
  const { names } = useCategories();
  const { title, kind, category, date, from, to, due, done, reserved } = fields;
  const { rule, scope, inProgress } = fields;
  const update = (patch: Partial<EditorFields>) =>
    setFields({ ...fields, ...patch });
  const changeKind = (kind: Item["kind"]) =>
    update({ kind, inbox: false, weeklyCount: undefined });
  const endHint = useId();
  const [bookQuery, setBookQuery] = useState("");
  const [details, setDetails] = useState(!quick || !!item.reviewZone);
  const [zonesOpen, setZonesOpen] = useState(
    !!item.reviewZone || !!item.timing?.endZone,
  );
  const [more, setMore] = useState(
    !inline || !!due || !!item.source || !!inProgress,
  );
  const [literal, setLiteral] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [deleting, setDeleting] = useState(false);
  const addAnother = useRef(false);
  useLayoutEffect(() => {
    if (inline && !deleting) form.current?.scrollIntoView({ block: "nearest" });
  }, [inline, deleting]);

  function applyQuick(patch: QuickPatch) {
    const next: Partial<EditorFields> = { title: patch.title };
    if (patch.date) next.date = patch.date;
    if (patch.category) next.category = patch.category;
    if (patch.minutes) {
      next.kind = "flex";
      next.reserved = String(patch.minutes);
      next.from = "";
      next.to = "";
    } else if (patch.start !== undefined) {
      if (patch.end !== undefined && patch.end > 1440 && canChangeKind) {
        next.kind = "event";
        next.inbox = false;
        next.weeklyCount = undefined;
      }
      next.from = clock(patch.start);
      next.to = clock(patch.end ?? null);
    }
    setLiteral(true);
    update(next);
    form.current?.querySelector<HTMLInputElement>(".qt input")?.focus();
  }
  const suggestion =
    quick && !literal && !item.routineKey && title !== item.title
      ? parseQuickTask(title, date, names)
      : null;

  const start = minutes(from);
  const dateValid =
    /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date));
  const allowOvernight = kind === "event";
  const canSetZone = !item.routineKey && (kind === "task" || kind === "event");
  const zone = canSetZone
    ? (fields.zone ??
      (schedule && fresh && allowOvernight && dateValid
        ? zoneOn(schedule, date, start ?? undefined)
        : ""))
    : "";
  const arrivalZone =
    zone && allowOvernight && fields.arrivalZone !== zone
      ? fields.arrivalZone
      : "";
  const clockEnd = minutes(to);
  // An arrival clock can be earlier than departure on the same date.
  const arrivalOffset =
    fields.arrivalOffset ??
    (arrivalZone &&
    dateValid &&
    start !== null &&
    clockEnd !== null &&
    toInstant(date, clockEnd, arrivalZone) <= toInstant(date, start, zone)
      ? 1
      : 0);
  const end =
    clockEnd === null
      ? null
      : arrivalZone
        ? clockEnd + arrivalOffset * 1440
        : endMinute(start, clockEnd, allowOvernight);
  const automatic = start !== null && end === null;
  const flex = kind === "flex";
  const book = shelf.find((r) => r.id === fields.shelfId);
  const linked = !!item.taskId;
  const canChangeKind =
    !item.routineKey && !linked && !fields.additional.length;
  const switchToEvent = canChangeKind && (
    <button
      type="button"
      className="ei-override"
      onClick={() => changeKind("event")}
    >
      switch to a fixed event
    </button>
  );
  const canInbox =
    kind === "task" &&
    !item.routineKey &&
    !linked &&
    !item.seriesId &&
    !rule &&
    !item.google &&
    !fields.targetId &&
    fields.weeklyCount === undefined &&
    !fields.additional.length;
  const inbox = canInbox && fields.inbox;
  const source: Item = {
    ...item,
    title: title.trim(),
    missed: item.targetId && !fields.targetId ? undefined : item.missed,
    shelfId: fields.shelfId || undefined,
    companion: book
      ? title.trim() === book.title
        ? undefined
        : book.title
      : item.shelfId
        ? undefined
        : item.companion,
    targetId:
      kind === "task" && !rule ? fields.targetId || undefined : undefined,
    kind,
    category,
    date,
    start,
    end,
    timing:
      zone && start !== null && !inbox
        ? { zone, endZone: arrivalZone || undefined }
        : undefined,
    reviewZone: fields.reviewZone,
    short: title.trim() === item.title ? item.short : undefined,
    due: kind === "task" && due ? due : undefined,
    inProgress: kind === "task" && !done && inProgress ? true : undefined,
    completed:
      kind === "task" && done
        ? item.completed || TODAY + "T" + clock(NOW)
        : undefined,
    minutes: flex ? Number(reserved) : undefined,
  };
  // Preserve the original instant on title-only edits, including the second
  // occurrence of a repeated hour when daylight saving time ends.
  const keepInstant =
    item.timing?.instant &&
    source.timing?.zone === item.timing.zone &&
    source.timing.endZone === item.timing.endZone &&
    date === item.date &&
    start === item.start &&
    end === item.end;
  const draft = keepInstant
    ? { ...source, timing: item.timing }
    : dateValid && source.timing
      ? anchorItem(source)
      : source;
  const shown =
    dateValid && draft.timing ? projectItem(draft, schedule) : draft;
  const length =
    draft.timing?.instant && draft.timing.endInstant
      ? (Date.parse(draft.timing.endInstant) -
          Date.parse(draft.timing.instant)) /
        60000
      : start !== null && end !== null
        ? end - start
        : 0;

  // Keep the entered wall clock untouched until this particular meeting
  // has been identified as Pacific, or already adjusted for Eastern time.
  const pacific = "America/Los_Angeles";
  const asPacific = (minute: number) =>
    localAt(toInstant(date, minute, "America/Toronto"), pacific);
  const fromEastern =
    fields.reviewZone && start !== null && dateValid
      ? asPacific(start)
      : undefined;
  const zoneEditor = canSetZone &&
    !inbox &&
    (start !== null || allowOvernight) && (
      <details
        className="ss-event"
        open={zonesOpen}
        onToggle={(e) => setZonesOpen(e.currentTarget.open)}
      >
        <summary title="Time zone">
          <Earth size={14} aria-hidden />
          {fields.reviewZone
            ? "Review Pacific time"
            : zone
              ? zone + (arrivalZone ? " → " + arrivalZone : "")
              : "Floating · Local time"}
          <ChevronDown size={14} aria-hidden />
        </summary>
        {zonesOpen && (
          <div>
            {fromEastern && start !== null && (
              <div className="ss-review">
                <p className="ss-help">
                  Which clock did you use when entering this meeting? Both
                  options save it in Pacific time.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    update({ zone: pacific, reviewZone: undefined })
                  }
                >
                  {time(start)} Pacific
                </button>
                <button
                  type="button"
                  onClick={() =>
                    update({
                      zone: pacific,
                      reviewZone: undefined,
                      date: fromEastern.date,
                      from: clock(fromEastern.minute),
                      to: end === null ? "" : clock(asPacific(end).minute),
                    })
                  }
                >
                  {time(start)} Eastern · {time(fromEastern.minute)} Pacific
                </button>
              </div>
            )}
            <ZoneSelect
              title="Start time zone"
              value={zone}
              change={(zone) =>
                update({
                  zone,
                  reviewZone: undefined,
                  arrivalZone: zone ? fields.arrivalZone : "",
                  arrivalOffset: undefined,
                })
              }
            >
              <option value="">Floating · Local time</option>
            </ZoneSelect>
            {zone && allowOvernight && (
              <ZoneSelect
                title="Arrival time zone"
                value={arrivalZone}
                change={(arrivalZone) =>
                  update({ arrivalZone, arrivalOffset: undefined })
                }
              >
                <option value="">Same as start</option>
              </ZoneSelect>
            )}
            {arrivalZone && dateValid && (
              <label>
                Arrival date
                <WhenField
                  title="Arrival date"
                  kind="date"
                  value={addDays(date, arrivalOffset)}
                  required
                  min={addDays(date, -1)}
                  max={addDays(date, 2)}
                  change={(next) =>
                    update({
                      arrivalOffset: next ? dayOffset(date, next) : undefined,
                    })
                  }
                />
              </label>
            )}
            <p className="ss-help">
              {zone
                ? arrivalZone
                  ? "Enter departure and arrival in each airport’s local time."
                  : "Enter times in the selected zone. The calendar converts them when you travel."
                : "This stays at the same local time wherever you are."}
            </p>
          </div>
        )}
      </details>
    );

  function afterMinutes(at: number, span: number) {
    if (zone && dateValid && allowOvernight) {
      const instant = Date.parse(toInstant(date, at, zone)) + span * 60000;
      const arrival = localAt(
        new Date(instant).toISOString(),
        arrivalZone || zone,
      );
      return {
        to: clock(arrival.minute),
        arrivalOffset: arrivalZone ? dayOffset(date, arrival.date) : undefined,
      };
    }
    return { to: !allowOvernight && at + span > 1440 ? "" : clock(at + span) };
  }

  // Carry a chosen duration when moving a block. A blank end stays automatic.
  function changeStart(value: string, span = length) {
    const next = minutes(value);
    // Keep an explicit end when the end is entered first.
    if (next === null) return update({ from: "", to: "" });
    if (span <= 0) return update({ from: value });
    update({ from: value, ...afterMinutes(next, span) });
  }

  const nextDay =
    allowOvernight &&
    end !== null &&
    (end >= 1440 || !!arrivalZone) &&
    dateValid;
  const nextDayHint = nextDay && (
    <small id={endHint} className="ss-help" role="status">
      {arrivalZone ? "Arrives" : "Ends next day"} ·{" "}
      {label(addDays(date, Math.floor(end / 1440)))} at {time(clockEnd!)} ·{" "}
      {duration(length)}
    </small>
  );
  const problem =
    item.routineKey && (start === null || end === null)
      ? "Set both times or remove the block to plan this session later."
      : item.routineKey && routineProblem
        ? routineProblem(draft)
        : fields.additional.some(
              (i) =>
                !i.date ||
                i.start === null ||
                (i.end !== null && i.end <= i.start),
            )
          ? "Check the date and times for each session."
          : fields.additional.length && start === null
            ? "Choose a start time for the first session."
            : !dateValid
              ? "Choose a date."
              : start === null && end !== null
                ? "Add a start time or clear the end."
                : arrivalZone && end !== null && (length <= 0 || length >= 1440)
                  ? "Check the arrival date and time. The flight must arrive within 24 hours after departure."
                  : allowOvernight &&
                      end !== null &&
                      (length === 0 || length >= 1440)
                    ? "Choose a different end time. Events must be under 24 hours."
                    : end !== null && length <= 0
                      ? "Choose an end after the start, up to midnight."
                      : flex &&
                          (!Number.isInteger(Number(reserved)) ||
                            Number(reserved) <= 0 ||
                            Number(reserved) > 1440)
                        ? "Reserve between 1 and 1,440 minutes."
                        : "";
  const items = dateValid ? itemsFor(shown.date) : [];
  function conflictItems(candidate: Item, current = itemsFor(candidate.date)) {
    if (candidate.end === null || candidate.end <= 1440) return current;
    const following = addDays(candidate.date, 1);
    // itemsFor can already contain the next day. Replace it to include
    // that day's routine and recurrence projections once across week edges.
    return [
      ...current.filter((i) => i.date !== following),
      ...itemsFor(following).filter((i) => i.date === following),
    ];
  }
  const others = linked
    ? items.filter((i) => i.id !== item.id && i.taskId === item.taskId)
    : [];
  const stop = effectiveEnd(draft, items);
  const placed = start !== null && stop !== null ? stop - start : 0;
  const appliesRule = !item.seriesId || scope === "following";
  const scopeError = seriesProblem(series, draft, scope, items);
  const recurrenceError =
    scopeError || (appliesRule ? repeatProblem(rule, date) : "");
  const agenda = !problem && !inbox ? conflictItems(shown, items) : items;
  const overlaps = problem || inbox ? [] : conflicts(agenda, shown);
  const sessionClashes = problem
    ? []
    : fields.additional.flatMap((row) =>
        conflicts(
          [
            ...itemsFor(row.date).filter((i) => i.id !== item.id),
            shown,
            ...fields.additional,
          ],
          row,
        ),
      );
  const proposed = overlaps.length
    ? [...agenda.filter((i) => i.id !== item.id), shown]
    : [];
  const upcoming =
    !problem &&
    !recurrenceError &&
    appliesRule &&
    rule &&
    !isPaused(series, item) &&
    start !== null
      ? nextDates(
          rule,
          date,
          3,
          series.find((s) => s.id === item.seriesId),
          item.occurrence,
        ).flatMap((day) => {
          const row = { ...source, date: day };
          const candidate = row.timing
            ? projectItem(anchorItem(row), schedule)
            : row;
          return conflicts(conflictItems(candidate), candidate).filter(
            (other) =>
              !item.seriesId ||
              other.seriesId !== item.seriesId ||
              !!other.completed ||
              other.exception,
          );
        })
      : [];
  // A manually scheduled fixed event may overlap a protected routine.
  // Keep the conflict visible without moving the routine or its activities.
  const original = items.find((i) => i.id === item.id);
  // Compare with the saved slot since a drag pre-fills the proposed times.
  const rescheduled =
    fresh ||
    !original ||
    kind !== original.kind ||
    shown.date !== original.date ||
    shown.start !== original.start ||
    shown.end !== original.end;
  const protectedConflict =
    kind !== "event" &&
    [...(rescheduled ? overlaps : []), ...sessionClashes, ...upcoming].find(
      (i) => i.nesting,
    );
  const ready =
    draft.title && !problem && !protectedConflict && !recurrenceError;
  const span = length > 0 ? length : flex ? Number(reserved) : 30;
  const gaps =
    panel &&
    dateValid &&
    !automatic &&
    span > 0 &&
    !arrivalZone &&
    shown.start === start &&
    shown.date === date
      ? capacity(
          items.filter((i) => i.id !== item.id),
          date,
        )
          .gaps.filter(
            (gap) => gap.end - gap.start >= span && gap.start !== start,
          )
          .slice(0, 4)
      : [];

  const content = deleting ? (
    <div
      className="ei"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          setDeleting(false);
        }
      }}
    >
      <p>
        Delete <strong>{item.title}</strong> from {label(item.date)}?
        {item.routineKey &&
          " This frees the time and keeps the session in Flexible routines."}
        {item.seriesId &&
          " You can remove this occurrence or stop future repeats too. Completed history and other individual changes are kept."}
      </p>
      <div className="ei-actions">
        <button
          type="button"
          className="btn"
          autoFocus
          onClick={() => setDeleting(false)}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          onClick={() => remove(item)}
        >
          {item.routineKey
            ? "Remove block"
            : item.seriesId
              ? "Delete this one"
              : "Delete item"}
        </button>
        {item.seriesId && !item.completed && (
          <button
            type="button"
            className="btn"
            onClick={() => onAction("delete")}
          >
            Delete this and following
          </button>
        )}
      </div>
    </div>
  ) : (
    <form
      className="ei"
      data-editor={variant}
      ref={form}
      aria-label={fresh ? "Add item" : "Edit item"}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.defaultPrevented) return;
        if (
          e.key === "Enter" &&
          (e.metaKey || e.ctrlKey || (inline && e.shiftKey))
        ) {
          e.preventDefault();
          if (e.repeat) return;
          addAnother.current = inline && e.shiftKey;
          e.currentTarget.requestSubmit();
          addAnother.current = false;
        }
        if (inline && e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (suggestion) return applyQuick(suggestion);
        if (ready)
          save(draft, rule, scope, addAnother.current, {
            inbox,
            additional: fields.additional,
            goalCount:
              fields.weeklyCount === undefined
                ? undefined
                : Number(fields.weeklyCount),
            release: done && fields.release,
          });
      }}
    >
      {quick ? (
        <>
          <QuickTask
            title={title}
            setTitle={(title) => {
              setLiteral(false);
              update({ title });
            }}
            patch={suggestion}
            keep={() => setLiteral(true)}
            fresh={fresh}
          />
          {!suggestion && (
            <div className="ei-summary">
              <button
                type="button"
                className="ei-tag"
                data-cat={category}
                onClick={() => setDetails(true)}
              >
                {category}
              </button>
              <span>
                {dateValid ? label(date) : "Pick a day"} ·{" "}
                {start !== null
                  ? timeRange(draft, items)
                  : flex
                    ? duration(Number(reserved)) + " flexible"
                    : "Anytime"}
              </span>
              <button
                type="button"
                className="ei-more"
                aria-expanded={details}
                onClick={() => setDetails(!details)}
              >
                Details <ChevronDown size={14} />
              </button>
            </div>
          )}
          {!details && !suggestion && nextDayHint}
        </>
      ) : (
        <label className="ei-title">
          Title
          <input
            autoFocus={!inline || !focusTime}
            required
            value={title}
            placeholder="What’s on your mind?"
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
      )}
      {details && (
        <>
          {item.routineKey ? (
            <p className="ei-explain">
              Flexible routine · Changes apply to this session only.
            </p>
          ) : (
            <div className="ei-kinds" role="group" aria-label="Item type">
              {kinds.map(({ id, name, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={kind === id}
                  disabled={id !== "task" && !canChangeKind}
                  onClick={() => changeKind(id)}
                >
                  <Icon size={15} />
                  {name}
                </button>
              ))}
            </div>
          )}
          {variant && !item.routineKey && (
            <p className="ei-explain">
              {flex
                ? "Set aside minutes for this day. Pick a slot whenever you like."
                : kind === "event"
                  ? arrivalZone
                    ? "Use the local clock at each airport."
                    : "An end time earlier than the start means the next day."
                  : start === null
                    ? "Leave times blank for a to-do, or pick a slot to schedule it."
                    : "A time block you can check off. Its deadline is separate."}
            </p>
          )}
          {canInbox && (
            <label className="ei-check">
              <input
                type="checkbox"
                checked={inbox}
                onChange={(e) => {
                  update({ inbox: e.target.checked });
                  if (e.target.checked) setMore(true);
                }}
              />
              Keep in inbox without a work date
            </label>
          )}
          <div className="ei-pair ei-adjustable">
            {!inbox && (
              <label>
                Date
                <WhenField
                  kind="date"
                  title="Date"
                  required
                  value={date}
                  change={(date) => update({ date })}
                />
              </label>
            )}
            <CategoryField
              value={category}
              onChange={(category) => update({ category })}
            />
            {!inbox && dateValid && (
              <Adjust
                field="Date"
                canGoEarlier={date > "1900-01-01"}
                canGoLater={date < "2100-12-31"}
                move={(days) => update({ date: addDays(date, days) })}
              />
            )}
          </div>
          {flex && (
            <div className="ei-pair">
              <label>
                Reserved minutes
                <input
                  type="number"
                  required
                  min={1}
                  max={1440}
                  value={reserved}
                  onChange={(e) => update({ reserved: e.target.value })}
                />
              </label>
              <p>
                {placed > 0
                  ? duration(Math.max(0, Number(reserved) - placed)) +
                    " left to place."
                  : "Leave both times blank to keep this flexible."}
              </p>
            </div>
          )}
          {!inbox && (
            <>
              <div>
                <div className="ei-pair ei-adjustable">
                  <label>
                    Start
                    <WhenField
                      kind="time"
                      title="Start"
                      autoFocus={inline && focusTime}
                      value={from}
                      anchor={date}
                      change={changeStart}
                      clear={from ? "Clear time" : undefined}
                    />
                  </label>
                  <label>
                    End
                    <WhenField
                      kind="time"
                      title="End"
                      value={to}
                      after={arrivalZone ? undefined : start}
                      allowOvernight={allowOvernight}
                      anchor={date}
                      placeholder={
                        automatic && stop !== null
                          ? time(stop) + " · Auto"
                          : "Auto end"
                      }
                      hint={automatic || nextDay ? endHint : undefined}
                      change={(to) => update({ to })}
                      clear={to ? "Auto end" : undefined}
                    />
                  </label>
                  {start !== null && (
                    <Adjust
                      field="Start"
                      canGoEarlier={start >= 15}
                      canGoLater={
                        start + 15 < 1440 &&
                        (allowOvernight || (end ?? start) + 15 <= 1440)
                      }
                      move={(delta) => changeStart(clock(start + delta))}
                    />
                  )}
                  {end !== null && (
                    <Adjust
                      field="End"
                      canGoEarlier={
                        arrivalZone ? length > 15 : end - 15 > (start ?? -1)
                      }
                      canGoLater={
                        allowOvernight && start !== null
                          ? length + 15 < 1440
                          : end + 15 <= (start ? 1440 : 1439)
                      }
                      move={(delta) =>
                        update({
                          to: clock(end + delta),
                          arrivalOffset: arrivalZone
                            ? Math.floor((end + delta) / 1440)
                            : undefined,
                        })
                      }
                    />
                  )}
                </div>
                {nextDayHint}
                {automatic && (
                  <small id={endHint} role="status">
                    {stop === null
                      ? "The end stays open until you add a later item that day."
                      : "Ends at " + time(stop) + " when the next item starts."}
                  </small>
                )}
                {(from || to) && (
                  <div className="ei-durations">
                    {start !== null && (
                      <button
                        type="button"
                        aria-pressed={automatic}
                        onClick={() => update({ to: "" })}
                      >
                        Auto end
                      </button>
                    )}
                    {start !== null &&
                      [15, 30, 60, 120].map((n) => (
                        <button
                          type="button"
                          key={n}
                          aria-pressed={length === n}
                          onClick={() => update(afterMinutes(start, n))}
                          disabled={!allowOvernight && start + n > 1440}
                        >
                          {duration(n)}
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => update({ from: "", to: "" })}
                    >
                      <X size={13} />
                      Clear time
                    </button>
                  </div>
                )}
              </div>
              {zoneEditor}
              {panel && !problem && gaps.length > 0 && (
                <div className="ei-gaps">
                  <span>
                    <Clock3 size={15} /> Open slots · {duration(span)}
                  </span>
                  <div>
                    {gaps.map((gap) => (
                      <button
                        type="button"
                        key={gap.start}
                        onClick={() => changeStart(clock(gap.start), span)}
                      >
                        {time(gap.start)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!item.routineKey &&
                !linked &&
                !fields.additional.length &&
                !fields.targetId && (
                  <Repeat
                    weeklyCount={fields.weeklyCount}
                    onWeekly={
                      kind === "task" && !item.seriesId
                        ? () => update({ weeklyCount: "3", rule: undefined })
                        : undefined
                    }
                    original={item}
                    series={series}
                    date={date}
                    kind={kind}
                    rule={rule}
                    onChange={(rule) =>
                      update({ rule, weeklyCount: undefined })
                    }
                    existing={!!item.seriesId}
                    scope={scope}
                    onScope={(scope) =>
                      update({ scope, rule: repeatFor(series, item) })
                    }
                    paused={isPaused(series, item)}
                    onAction={onAction}
                    completed={!!item.completed}
                  />
                )}
              {fields.weeklyCount !== undefined && (
                <label>
                  Times a week
                  <input
                    required
                    type="number"
                    min={1}
                    max={99}
                    value={fields.weeklyCount}
                    onChange={(e) => update({ weeklyCount: e.target.value })}
                  />
                  <small>
                    This task counts as your first plan. Choose the other days
                    whenever you like.
                  </small>
                </label>
              )}
              {kind === "task" &&
                !item.routineKey &&
                !item.seriesId &&
                !rule &&
                fields.weeklyCount === undefined &&
                !fields.additional.length &&
                !linked &&
                (targets.length > 0 || fields.targetId) && (
                  <label>
                    Weekly goal
                    <select
                      aria-label="Weekly goal"
                      value={fields.targetId}
                      onChange={(e) => update({ targetId: e.target.value })}
                    >
                      <option value="">None</option>
                      {targets
                        .filter((t) => !t.paused || t.id === fields.targetId)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              {kind === "task" &&
                !item.routineKey &&
                !rule &&
                !item.seriesId &&
                !fields.targetId &&
                fields.weeklyCount === undefined && (
                  <details
                    className="plan-details"
                    open={
                      !!item.taskId || fields.additional.length > 0 || undefined
                    }
                  >
                    <summary>
                      Work sessions{linked ? " · " + (1 + others.length) : ""}
                    </summary>
                    <small>
                      One task, one deadline and one checkmark. Drag a block to
                      move just that session.{" "}
                      {zone && "New sessions use local time."}
                    </small>
                    {others.map((i) => (
                      <p key={i.id}>
                        {label(i.date)} · {timeRange(i, items)}
                      </p>
                    ))}
                    {fields.additional.map((row, index) => {
                      const patch = (p: Partial<Item>) =>
                        update({
                          additional: fields.additional.map((other) =>
                            other.id === row.id ? { ...other, ...p } : other,
                          ),
                        });
                      return (
                        <div className="plan-session" key={row.id}>
                          <label>
                            Day
                            <WhenField
                              kind="date"
                              title={"Session " + (index + 2) + " date"}
                              required
                              value={row.date}
                              change={(date) => patch({ date })}
                            />
                          </label>
                          <label>
                            Start
                            <WhenField
                              kind="time"
                              title={"Session " + (index + 2) + " start"}
                              required
                              value={clock(row.start)}
                              anchor={row.date}
                              change={(s) => patch({ start: minutes(s) })}
                            />
                          </label>
                          <label>
                            End
                            <WhenField
                              kind="time"
                              title={"Session " + (index + 2) + " end"}
                              value={clock(row.end)}
                              after={row.start}
                              anchor={row.date}
                              placeholder="Auto end"
                              clear={row.end !== null ? "Auto end" : undefined}
                              change={(s) =>
                                patch({
                                  end: s === "00:00" ? 1440 : minutes(s),
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            className="ei-more"
                            aria-label="Remove new session"
                            onClick={() =>
                              update({
                                additional: fields.additional.filter(
                                  (i) => i.id !== row.id,
                                ),
                              })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                    <button
                      className="ei-more"
                      type="button"
                      disabled={!dateValid}
                      onClick={() =>
                        update({
                          additional: [
                            ...fields.additional,
                            {
                              id: crypto.randomUUID(),
                              kind: "task",
                              title: draft.title,
                              category,
                              date: addDays(
                                fields.additional.at(-1)?.date || date,
                                1,
                              ),
                              start,
                              end,
                            },
                          ],
                        })
                      }
                    >
                      + Add session
                    </button>
                    {!!sessionClashes.length && (
                      <p className="ei-notice">
                        Another session overlaps{" "}
                        {sessionClashes.map((i) => i.title).join(", ")}.
                      </p>
                    )}
                    {done &&
                      others.some(
                        (i) =>
                          i.date > TODAY ||
                          (i.date === TODAY && (i.start ?? 0) > NOW),
                      ) && (
                        <label className="ei-check">
                          <input
                            type="checkbox"
                            checked={fields.release}
                            onChange={(e) =>
                              update({ release: e.target.checked })
                            }
                          />
                          Release the other future sessions
                        </label>
                      )}
                  </details>
                )}
            </>
          )}
          {(shelf.length > 0 || item.shelfId) && (
            <details className="plan-details">
              <summary>
                {book ? "Shelf · " + book.title : "Link a shelf item"}
              </summary>
              <input
                type="search"
                value={bookQuery}
                aria-label="Find shelf item"
                placeholder="Find a book or episode…"
                onChange={(e) => setBookQuery(e.target.value)}
              />
              <select
                aria-label="Shelf item"
                value={fields.shelfId}
                onChange={(e) => update({ shelfId: e.target.value })}
              >
                <option value="">No shelf item</option>
                {book && <option value={book.id}>{book.title}</option>}
                {shelf
                  .filter(
                    (r) =>
                      r.id !== book?.id &&
                      [r.title, r.creator, r.series]
                        .join(" ")
                        .toLowerCase()
                        .includes(bookQuery.toLowerCase()),
                  )
                  .slice(0, 30)
                  .map((r) => (
                    <option value={r.id} key={r.id}>
                      {r.title} · {r.kind}
                    </option>
                  ))}
              </select>
              <small>
                {book?.resume
                  ? "Continue from " + book.resume
                  : "Shares this block’s time."}
              </small>
            </details>
          )}
          {kind === "task" && inline && !more && (
            <button
              className="ei-more"
              type="button"
              onClick={() => setMore(true)}
            >
              Due date &amp; completion <ChevronDown size={14} />
            </button>
          )}
          {kind === "task" && more && (
            <div className="ei-pair">
              <label>
                Due date <small>Optional</small>
                <WhenField
                  kind="date"
                  title="Due date"
                  value={due}
                  anchor={date}
                  change={(due) => update({ due })}
                  clear={due ? "Clear" : undefined}
                  placeholder="No deadline"
                />
              </label>
              <label>
                Status
                <span className="ei-select">
                  <select
                    aria-label="Status"
                    value={
                      done
                        ? "completed"
                        : inProgress
                          ? "in-progress"
                          : "not-started"
                    }
                    onChange={(e) =>
                      update({
                        done: e.target.value === "completed",
                        inProgress: e.target.value === "in-progress",
                      })
                    }
                  >
                    <option value="not-started">Not started</option>
                    <option value="in-progress">In progress</option>
                    <option value="completed">Completed</option>
                  </select>
                  <ChevronDown size={14} aria-hidden />
                </span>
              </label>
            </div>
          )}
        </>
      )}
      {item.source?.notes && (
        <details className="ei-source">
          <summary>Notes from Notion</summary>
          <p>{item.source.notes}</p>
        </details>
      )}
      {item.kind === "task" &&
        kind !== "task" &&
        (item.completed || item.due) && (
          <p className="ei-notice">
            Changing the task type clears its{" "}
            {[item.due && "deadline", item.completed && "completion"]
              .filter(Boolean)
              .join(" and ")}
            .
          </p>
        )}
      {scopeError && (
        <p role="alert" className="ei-notice">
          {scopeError}
        </p>
      )}
      {problem && (
        <p className="ei-notice" role="alert">
          {problem}
          {!allowOvernight && length < 0 && switchToEvent && (
            <> For an overnight plan, {switchToEvent}.</>
          )}
        </p>
      )}
      {protectedConflict && (
        <p className="ei-notice" role="alert">
          {protectedConflict.title} is protected.{" "}
          {switchToEvent ? (
            <>Choose another time or {switchToEvent} to keep this time.</>
          ) : (
            "Choose another time or add an activity inside it in Flexible routines."
          )}
        </p>
      )}
      {!problem && !protectedConflict && overlaps.length > 0 && (
        <div className="ei-notice" role="status">
          <strong>
            <TriangleAlert size={15} /> Overlapping plans
          </strong>
          {overlaps.map((i) => (
            <p key={i.date + i.id}>
              {i.date !== shown.date && label(i.date) + " · "}
              {i.title} · {timeRange(i, proposed)}
            </p>
          ))}
          <p>Other plans will stay in place.</p>
        </div>
      )}
      {upcoming.length > 0 && (
        <div role="status" className="ei-notice">
          <strong>
            <TriangleAlert size={15} />
            Overlaps on upcoming dates
          </strong>
          {upcoming.map((i) => (
            <p key={i.date + i.id}>
              {label(i.date)} · {i.title} · {time(i.start!)}
            </p>
          ))}
          <p>Other plans will stay in place.</p>
        </div>
      )}
      <div className="ei-actions">
        {!fresh && !(item.routineKey && item.completed) && (
          <button
            className="ei-delete"
            type="button"
            onClick={() => setDeleting(true)}
          >
            <Trash2 size={15} /> {item.routineKey ? "Remove block" : "Delete"}
          </button>
        )}
        {archive &&
          !item.routineKey &&
          !fresh &&
          !item.seriesId &&
          item.kind === "task" &&
          !item.google && (
            <button
              type="button"
              className="ei-more"
              onClick={() => archive(item)}
            >
              {item.taskId ? "Archive task & sessions" : "Archive"}
            </button>
          )}
        {inline && fresh && (
          <button
            type="button"
            className="ei-more"
            disabled={!ready}
            title="Shift + Enter"
            onClick={() => {
              addAnother.current = true;
              form.current?.requestSubmit();
              addAnother.current = false;
            }}
          >
            Add &amp; next
          </button>
        )}
        {inline && (
          <button className="ei-cancel" type="button" onClick={close}>
            Cancel
          </button>
        )}
        <button
          className="btn primary"
          type="submit"
          disabled={!ready && !suggestion}
        >
          {suggestion
            ? "Apply details ↵"
            : inbox
              ? "Save to inbox"
              : protectedConflict
                ? "Choose another time"
                : overlaps.length || sessionClashes.length || upcoming.length
                  ? "Save with overlap"
                  : fresh
                    ? "Add item"
                    : "Save changes"}
        </button>
      </div>
    </form>
  );
  if (panel) return content;
  return (
    <RowMotion
      className="editor-content"
      watch={[
        kind,
        deleting,
        details,
        more,
        rule?.frequency,
        scope,
        automatic,
        inbox,
        fields.additional,
        fields.weeklyCount,
      ]}
      resize
    >
      {content}
    </RowMotion>
  );
}
