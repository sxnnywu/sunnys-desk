import WhenField from "./WhenField";
import { useState, type ReactNode } from "react";
import {
  Archive,
  CalendarPlus,
  Check,
  Search,
  Trash2,
  Undo2,
} from "lucide-react";
import { label, timeRange, type Item } from "../lib/planner";
import {
  recover,
  storeAway,
  type Collections,
  type InboxTask,
} from "../lib/taskPlan";
import type { Reading } from "../lib/extrasData";
import { useCategories } from "./TaskCategories";
import { RowMotion } from "./RowMotion";

type Tab = "Inbox" | "Search" | "Archive" | "Trash";
type Plan = Collections & { items: Item[] };
type Props = {
  data: Plan;
  now: string;
  initial: Tab;
  baseCategory: string;
  shelf: Reading[];
  viewShelf: (id: string) => void;
  plan: (item: InboxTask) => void;
  edit: (row: Item) => void;
  change: (plan: Plan, message: string) => void;
};
const match = (q: string, ...fields: (string | undefined)[]) =>
  fields.join(" ").toLowerCase().includes(q);
const stamp = (date: string) =>
  label(date, { month: "short", day: "numeric", year: "numeric" });
function Row({
  title,
  info,
  children,
  open,
}: {
  title: string;
  info: string;
  children: ReactNode;
  open?: () => void;
}) {
  const name = (
    <>
      <strong>{title}</strong>
      <small>{info}</small>
    </>
  );
  return (
    <li>
      {open ? (
        <button type="button" className="lib-name" onClick={open}>
          {name}
        </button>
      ) : (
        <div className="lib-name">{name}</div>
      )}
      {children}
    </li>
  );
}
export default function TaskLibrary({
  data,
  initial,
  now,
  shelf,
  plan,
  edit,
  viewShelf,
  baseCategory,
  change,
}: Props) {
  const [tab, setTab] = useState(initial);
  const [query, queryChange] = useState("");
  const [limit, setLimit] = useState(35);
  const [draft, setDraft] = useState<InboxTask>();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [category, setCategory] = useState(baseCategory);
  const [notice, say] = useState("");
  const { names } = useCategories();
  const q = query.trim().toLowerCase();
  const { inbox = [], items, removed = [] } = data;
  function save(next: Plan, text: string) {
    if (next === data)
      return say("Another item already uses that ID. No changes made.");
    change(next, text);
    say(text);
  }
  function start(entry?: InboxTask) {
    setDraft(entry);
    setTitle(entry?.title ?? "");
    setDue(entry?.due ?? "");
    setCategory(entry?.category ?? baseCategory);
  }
  function away(id: string, place: "archive" | "trash") {
    save(
      storeAway(data, id, place, now),
      place === "trash" ? "Moved to trash" : "Archived",
    );
    if (draft?.id === id) start();
  }
  const controls = (id: string, title: string) => (
    <>
      <button
        title="Archive"
        aria-label={"Archive " + title}
        onClick={() => away(id, "archive")}
      >
        <Archive size={15} />
      </button>
      <button
        title="Move to trash"
        aria-label={"Move " + title + " to trash"}
        onClick={() => away(id, "trash")}
      >
        <Trash2 size={15} />
      </button>
    </>
  );
  const todo = inbox
    .filter((t) => match(q, t.title, t.category, t.due))
    .sort(
      (a, b) =>
        Number(!!a.completed) - Number(!!b.completed) ||
        (a.due ?? "z").localeCompare(b.due ?? "z"),
    );
  const scheduled =
    tab === "Search"
      ? items
          .filter(
            (i) =>
              i.kind !== "routine" &&
              match(q, i.title, i.category, i.date, i.due, i.companion),
          )
          .sort(
            (a, b) =>
              Math.abs(Date.parse(a.date) - Date.parse(now.slice(0, 10))) -
              Math.abs(Date.parse(b.date) - Date.parse(now.slice(0, 10))),
          )
      : [];
  const books =
    tab === "Search" && q
      ? shelf.filter((r) =>
          match(q, r.title, r.category, r.description, r.notes, ...r.tags),
        )
      : [];
  const hidden = removed.filter(
    (r) =>
      (r.place === "archive" ? "Archive" : "Trash") === tab &&
      [...r.tasks, r.inbox].some(
        (i) => i && match(q, i.title, i.category, i.due),
      ),
  );
  const showInbox = tab === "Inbox" || tab === "Search";
  const count = showInbox
    ? todo.length + scheduled.length + books.length
    : hidden.length;
  const results: ReactNode[] = [];
  // Interleave shelf hits before a large full-text planner result can obscure them.
  if (showInbox) {
    for (const t of todo.slice(0, limit))
      results.push(
        <Row
          key={t.id}
          title={t.title}
          info={[
            "Inbox",
            t.category,
            t.due ? "Due " + stamp(t.due) : "",
            t.completed ? "Completed" : "",
          ]
            .filter(Boolean)
            .join(" · ")}
          open={() => {
            setTab("Inbox");
            start(t);
          }}
        >
          <button
            aria-label={(t.completed ? "Reopen " : "Complete ") + t.title}
            aria-pressed={!!t.completed}
            onClick={() =>
              save(
                {
                  ...data,
                  inbox: inbox.map((i) =>
                    i.id !== t.id
                      ? i
                      : {
                          ...i,
                          completed: i.completed ? undefined : now,
                          inProgress: undefined,
                        },
                  ),
                },
                t.completed ? "Reopened" : "Completed",
              )
            }
          >
            <Check size={16} />
          </button>
          <button
            title="Schedule"
            aria-label={"Schedule " + t.title}
            onClick={() => plan(t)}
          >
            <CalendarPlus size={16} />
          </button>
          {controls(t.id, t.title)}
        </Row>,
      );
    for (const b of books.slice(0, limit))
      results.push(
        <Row
          key={"s-" + b.id}
          title={b.title}
          info={["Shelf", b.category, b.status].filter(Boolean).join(" · ")}
          open={() => viewShelf(b.id)}
        >
          {null}
        </Row>,
      );
    for (const t of scheduled.slice(0, limit))
      results.push(
        <Row
          key={t.id}
          title={t.title}
          info={[
            stamp(t.date),
            timeRange(t, items),
            t.category,
            t.completed ? "Completed" : "",
          ]
            .filter(Boolean)
            .join(" · ")}
          open={() => edit(t)}
        >
          {!t.seriesId &&
            !t.routineKey &&
            t.google?.source !== "import" &&
            !t.taskId &&
            t.kind === "task" &&
            controls(t.id, t.title)}
        </Row>,
      );
  } else {
    for (const r of hidden.slice(0, limit)) {
      const t = r.inbox ?? r.tasks[0];
      results.push(
        <Row
          key={r.id}
          title={t.title}
          info={
            (r.inbox ? "Inbox" : stamp(r.tasks[0].date)) +
            " · " +
            t.category +
            (r.tasks.length > 1 ? " · " + r.tasks.length + " sessions" : "")
          }
        >
          <button
            aria-label={"Restore " + t.title}
            onClick={() => save(recover(data, r.id), "Restored " + t.title)}
          >
            <Undo2 size={14} />
            Restore
          </button>
          {r.place === "archive" && (
            <button
              aria-label={"Move " + t.title + " to trash"}
              onClick={() =>
                save(
                  {
                    ...data,
                    removed: removed.map((x) =>
                      x.id === r.id ? { ...x, place: "trash" } : x,
                    ),
                  },
                  "Moved to trash",
                )
              }
            >
              <Trash2 size={15} />
            </button>
          )}
        </Row>,
      );
    }
  }
  return (
    <div
      className="task-lib"
      data-unsaved={!!draft || !!title || !!due || category !== baseCategory}
    >
      <div className="lib-tabs">
        {(["Inbox", "Search", "Archive", "Trash"] as Tab[]).map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t);
              queryChange("");
              setLimit(35);
              say("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Inbox" && (
        <form
          className="lib-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            const next: InboxTask = {
              ...draft,
              id: draft?.id ?? crypto.randomUUID(),
              title: title.trim(),
              due: due || undefined,
              category,
              kind: "task",
            };
            save(
              {
                ...data,
                inbox: draft
                  ? inbox.map((i) => (i.id === draft.id ? next : i))
                  : [next, ...inbox],
              },
              draft ? "Changes saved" : "Added to inbox",
            );
            start();
            queryChange("");
            e.currentTarget.querySelector("input")?.focus();
          }}
        >
          <input
            aria-label="Inbox task"
            placeholder="Something for later…"
            autoFocus
            maxLength={240}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <div className="lib-fields">
            <label>
              Due · optional
              <WhenField
                kind="date"
                title="Inbox deadline"
                value={due}
                change={setDue}
                placeholder="No deadline"
                clear={due ? "Clear" : undefined}
              />
            </label>
            <label>
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {Array.from(new Set([category, ...names])).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <button className="btn primary" disabled={!title.trim()}>
              {draft ? "Save" : "Add"}
            </button>
          </div>
          {draft && (
            <button type="button" className="btn small" onClick={() => start()}>
              Cancel edit
            </button>
          )}
        </form>
      )}
      <label className="lib-find">
        <Search size={16} />
        <input
          type="search"
          aria-label="Search desk"
          autoFocus={initial === "Search"}
          placeholder={
            tab === "Search"
              ? "Tasks, events, shelf…"
              : "Search " + tab.toLowerCase()
          }
          value={query}
          onChange={(e) => {
            queryChange(e.target.value);
            setLimit(35);
          }}
        />
      </label>
      <small role="status">
        {notice ||
          (tab === "Inbox"
            ? "Tap a title to edit or the calendar to schedule."
            : tab === "Search"
              ? "Search your planner and shelf. Try a category, title or date."
              : "Restore a task to its original place.")}
      </small>
      <RowMotion
        className="lib-list"
        watch={[tab, query, data, limit]}
        selector="li"
        resize
      >
        <ul>{results}</ul>
      </RowMotion>
      {!count && (
        <p className="note">{q ? "No matches." : tab + " is empty."}</p>
      )}
      {count > results.length && (
        <button className="btn" onClick={() => setLimit(limit + 35)}>
          Show more
        </button>
      )}
    </div>
  );
}
