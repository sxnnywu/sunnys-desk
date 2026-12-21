import { Check, CircleAlert, Moon, Sunrise } from "lucide-react";
import { duration, label, time, TODAY, type Item } from "../lib/planner";
import {
  nestedSegments,
  type NestedChild,
  type NestedGroup,
} from "../lib/nested";
import "./nestedRoutines.css";

type Toggle = (id: string) => void;

function progress(group: NestedGroup) {
  return (
    group.children.filter((c) => c.status === "completed").length +
    "/" +
    group.children.length
  );
}

// A night can appear in two columns. Show untimed sessions and preserved
// completions outside the new boundary only once, on the starting side.
function visibleChildren(group: NestedGroup, item?: Item) {
  if (!item || (group.date === item.date && group.end <= 1440))
    return group.children;
  const segments = new Map(nestedSegments(item).map((c) => [c.id, c]));
  const first = group.date === item.date || group.start >= 1440;
  return group.children.flatMap((child) => {
    const part = segments.get(child.id);
    if (part) return [part];
    const outside =
      child.start === null ||
      child.end === null ||
      child.start >= group.end ||
      child.end <= group.start;
    return first && outside ? [child] : [];
  });
}

const states = {
  scheduled: "",
  completed: "Done",
  missed: "Missed",
  expired: "Expired",
  in_progress: "Now",
  skipped: "Skipped",
  unscheduled: "No slot",
};

function details(child: NestedChild) {
  const { start, end, status } = child;
  const state = states[status];
  if (start === null || end === null) return state;
  const from = time(start),
    to = time(end);
  const range =
    (from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from) + "–" + to;
  return [range, duration(end - start), state].filter(Boolean).join(" · ");
}

function Session({
  child,
  date,
  weekDate,
  toggle,
}: {
  child: NestedChild;
  date: string;
  weekDate?: string;
  toggle?: Toggle;
}) {
  const done = child.status === "completed";
  const future = date > TODAY;
  const info = details(child);
  const action = done || child.status === "skipped" ? "Reopen " : "Complete ";
  return (
    <button
      type="button"
      role="checkbox"
      className="nr-session"
      data-cat={child.category}
      aria-label={
        action + child.title + (weekDate ? " on " + label(weekDate) : "")
      }
      aria-description={[
        child.category,
        info,
        future && "Available on " + label(date),
      ]
        .filter(Boolean)
        .join(" · ")}
      aria-checked={done}
      disabled={!toggle || future}
      title={
        weekDate
          ? undefined
          : child.title + " · " + child.category + " · " + info
      }
      onClick={() => toggle?.(child.id)}
    >
      <span className="nr-check">
        <Check size={12} strokeWidth={3} aria-hidden />
      </span>
      <span className="nr-name">{child.title}</span>
      {weekDate ? (
        child.start !== null && (
          <span className="nr-at" aria-hidden>
            {time(child.start)}
          </span>
        )
      ) : (
        <span className="nr-details">{info}</span>
      )}
    </button>
  );
}

export function NestedList({
  group,
  item,
  toggle,
  preview,
}: {
  group?: NestedGroup;
  item?: Item;
  toggle?: Toggle;
  preview?: boolean;
}) {
  if (!group?.children.length) return null;
  const rows = visibleChildren(group, item);
  const complete = progress(group);
  const parent =
    group.parent === "wind-down" ? "Wind-down" : "Screen-free morning";
  const free = !item
    ? group.remaining
    : Math.max(
        0,
        item.end! -
          item.start! -
          nestedSegments(item).reduce((n, c) => n + c.end - c.start, 0),
      );
  return (
    <div className="nr-list" role="group" aria-label={parent + " sessions"}>
      <div className="nr-summary" aria-live="polite">
        {preview && "Preview · "}
        {complete} done
        {!group.issue && free > 0 && " · " + duration(free) + " unstructured"}
      </div>
      {group.issue && (
        <div className="nr-issue" role="status">
          <CircleAlert size={14} /> {group.issue}
        </div>
      )}
      {rows.map((child) => (
        <Session
          key={child.id}
          child={child}
          date={group.date}
          toggle={preview ? undefined : toggle}
        />
      ))}
    </div>
  );
}

// The parent button is behind, never wrapped around, the individual
// checkboxes. Compact or future cells open the full list in Daily routines.
export function NestedWeek({
  item,
  group,
  warnings,
  open,
  toggle,
}: {
  item: Item;
  group: NestedGroup;
  warnings: boolean;
  open: () => void;
  toggle?: Toggle;
}) {
  const rows = visibleChildren(group, item);
  const count = group.children.length;
  const done = group.children.filter((c) => c.status === "completed").length;
  const hint = group.issue
    ? "Check timing"
    : done === count
      ? "All done"
      : done
        ? done + " of " + count + " done"
        : rows.length === 1
          ? rows[0].title
          : count + " activities";
  const summary = [
    item.title + " · " + time(item.start!) + " – " + time(item.end!),
    progress(group) + " done",
    group.issue,
    ...rows.map((child) => child.title + " · " + details(child)),
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <div
      className="nr-stack"
      data-rows={rows.length}
      data-parent={group.parent}
    >
      <button
        className="nr-open"
        type="button"
        aria-label={"Open " + item.title + " on " + label(item.date)}
        aria-description={summary}
        onClick={open}
      >
        <span className="nr-heading">
          {group.parent === "wind-down" ? (
            <Moon size={11} aria-hidden />
          ) : (
            <Sunrise size={11} aria-hidden />
          )}
          <span className="nr-title">{item.title}</span>
          {(group.issue || warnings) && (
            <CircleAlert className="nr-warning" size={11} aria-hidden />
          )}
        </span>
        <span className="nr-hint">{hint}</span>
      </button>
      <div className="nr-slots">
        {rows.map((child) => (
          <div className="nr-cell" key={child.id} data-cat={child.category}>
            <Session
              child={child}
              date={group.date}
              weekDate={item.date}
              toggle={toggle}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
