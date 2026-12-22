import { useState } from "react";
import { ChevronDown, Plus, BookOpen } from "lucide-react";
import { addDays, label, monday, timeRange, type Item } from "../lib/planner";
import { targetProgress, type WeeklyTarget } from "../lib/taskPlan";
import type { Reading } from "../lib/extrasData";
import { useCategories } from "./TaskCategories";

import type { InboxTask } from "../lib/taskPlan";
export function InboxStrip({
  rows,
  plan,
}: {
  rows: InboxTask[];
  plan: (t: InboxTask) => void;
}) {
  if (!rows.length) return null;
  return (
    <details className="task-strip">
      <summary>Unscheduled · {rows.length}</summary>
      <div className="task-strip-body">
        <small>Tap to plan or drag onto the calendar.</small>
        {rows.slice(0, 12).map((row) => (
          <button
            key={row.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "copy";
              e.dataTransfer.setData("application/x-desk-task", row.id);
            }}
            onClick={() => plan(row)}
          >
            <b>{row.title}</b>
            <span>{row.due ? "Due " + label(row.due) : row.category}</span>
            <Plus size={14} />
          </button>
        ))}
      </div>
    </details>
  );
}
type Props = {
  items: Item[];
  date: string;
  targets: WeeklyTarget[];
  manage: () => void;
  plan: (target: WeeklyTarget) => void;
};
export function WeeklyStrip(p: Props) {
  const [open, setOpen] = useState(false);
  const active = p.targets.filter(
    (t) => !t.paused && t.since <= monday(p.date),
  );
  if (!active.length) return null;
  return (
    <div className="task-strip">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronDown size={13} />
        Weekly goals{" "}
        <span>
          {active
            .map((t) => {
              const { done } = targetProgress(t, p.items, p.date);
              return t.title + " " + done + "/" + t.count;
            })
            .join(" · ")}
        </span>
      </button>
      {open && (
        <div className="task-strip-body">
          {active.map((t) => {
            const { done, planned, left } = targetProgress(t, p.items, p.date);
            return (
              <button
                key={t.id}
                onClick={() => p.plan(t)}
                title={"Plan " + t.title}
              >
                <b>{t.title}</b>
                <span>
                  {done} done · {planned} planned · {left} left
                </span>
                <Plus size={14} />
              </button>
            );
          })}
          <button onClick={p.manage}>Manage weekly goals</button>
        </div>
      )}
    </div>
  );
}

export function WeeklyEditor({
  targets,
  date,
  items,
  plan,
  baseCategory,
  save,
  edit,
}: Omit<Props, "manage"> & {
  baseCategory: string;
  save: (list: WeeklyTarget[]) => void;
  edit: (item: Item) => void;
}) {
  const { names } = useCategories();
  const [draft, set] = useState<WeeklyTarget>({
    id: "",
    title: "",
    count: 3,
    category: baseCategory,
    since: monday(date),
  });
  const first = monday(date);
  return (
    <div className="task-lib">
      <p className="note">
        Pick the number of times you want to do something. Each Monday starts
        fresh. Only scheduled blocks use time.
      </p>
      <form
        className="lib-add"
        data-unsaved={
          !!draft.id ||
          !!draft.title ||
          draft.count !== 3 ||
          draft.category !== baseCategory
        }
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.title.trim()) return;
          const next = {
            ...draft,
            title: draft.title.trim(),
            id: draft.id || crypto.randomUUID(),
          };
          save(
            draft.id
              ? targets.map((t) => (t.id === draft.id ? next : t))
              : [...targets, next],
          );
          set({
            ...draft,
            id: "",
            title: "",
            count: 3,
            since: first,
            paused: false,
          });
        }}
      >
        <input
          aria-label="Weekly goal"
          placeholder="Gym, read, call family…"
          required
          value={draft.title}
          maxLength={120}
          onChange={(e) => set({ ...draft, title: e.target.value })}
        />
        <div className="lib-fields">
          <label>
            Times a week
            <input
              type="number"
              min={1}
              max={99}
              required
              value={draft.count || ""}
              onChange={(e) => set({ ...draft, count: Number(e.target.value) })}
            />
          </label>
          <label>
            Category
            <select
              value={draft.category}
              onChange={(e) => set({ ...draft, category: e.target.value })}
            >
              {Array.from(new Set([draft.category, ...names])).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <button className="btn primary" disabled={!draft.title.trim()}>
            {draft.id ? "Save" : "Add goal"}
          </button>
        </div>
        {draft.id && (
          <button
            type="button"
            className="btn small"
            onClick={() =>
              set({
                ...draft,
                id: "",
                title: "",
                count: 3,
                since: first,
                paused: false,
              })
            }
          >
            Cancel edit
          </button>
        )}
      </form>
      <b>
        {label(first)} – {label(addDays(first, 6))}
      </b>
      {targets.map((t) => {
        const { done, planned, left, weekItems } = targetProgress(
          t,
          items,
          date,
        );
        return (
          <div className="wk-card" key={t.id}>
            <strong>
              {t.title} · {done}/{t.count}
            </strong>
            <small>
              {t.paused
                ? "Paused"
                : t.since > first
                  ? "Starts " + label(t.since)
                  : planned + " planned · " + left + " left to plan"}
            </small>
            <div className="wk-actions">
              {!t.paused && t.since <= first && (
                <button className="btn small" onClick={() => plan(t)}>
                  Plan a session
                </button>
              )}
              <button className="btn small" onClick={() => set(t)}>
                Edit
              </button>
              <button
                className="btn small"
                onClick={() => {
                  save(
                    targets.map((r) =>
                      r.id === t.id ? { ...t, paused: !t.paused } : r,
                    ),
                  );
                  if (t.id === draft.id) set({ ...t, paused: !t.paused });
                }}
              >
                {t.paused ? "Resume" : "Pause"}
              </button>
              {t.paused && (
                <button
                  className="btn small"
                  onClick={() => {
                    save(targets.filter((r) => r.id !== t.id));
                    if (t.id === draft.id)
                      set({
                        ...draft,
                        id: "",
                        title: "",
                        since: first,
                        paused: false,
                      });
                  }}
                >
                  Remove goal
                </button>
              )}
            </div>
            {weekItems.map((i) => (
              <button className="choice" key={i.id} onClick={() => edit(i)}>
                {i.completed ? "✓ " : ""}
                {label(i.date)} · {timeRange(i, items)}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function WeeklySummary({
  targets,
  items,
  date,
  shelf,
  manage,
  read,
}: {
  targets: WeeklyTarget[];
  items: Item[];
  date: string;
  shelf: Reading[];
  manage: () => void;
  read: (id: string) => void;
}) {
  const start = monday(date),
    end = addDays(start, 7);
  const active = targets.filter((t) => !t.paused && t.since <= start);
  const links = new Map<string, number>();
  for (const i of items)
    if (i.shelfId && i.date >= start && i.date < end)
      links.set(i.shelfId, 1 + (links.get(i.shelfId) ?? 0));
  const linked = shelf.filter((r) => links.has(r.id));
  if (!active.length && !linked.length) return null;
  return (
    <section className="ex-paper wk-summary" aria-label="This week’s plans">
      <h2>This week’s plans</h2>
      {active.map((t) => {
        const { done, planned } = targetProgress(t, items, date);
        return (
          <button key={t.id} onClick={manage}>
            <b>{t.title}</b>
            <span>
              {done}/{t.count} done · {planned} planned
            </span>
          </button>
        );
      })}
      {linked.map((r) => (
        <button key={r.id} onClick={() => read(r.id)}>
          <BookOpen size={15} />
          <b>{r.title}</b>
          <span>
            {links.get(r.id)} linked · {r.status}
          </span>
        </button>
      ))}
      {linked.length > 0 && (
        <small>Linked items share the time of their calendar block.</small>
      )}
    </section>
  );
}
