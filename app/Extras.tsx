"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  FileText,
  Headphones,
  Link2,
  Pencil,
  Play,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  DEMO_TODAY,
  TODAY,
  NOW,
  time,
  duration,
  label,
  addDays,
  type Item,
} from "../lib/planner";
import "./extras.css";

export type Activity = {
  id: string;
  date: string;
  title: string;
  start: number;
  minutes: number;
  companion?: string;
  itemId?: string;
};
export const sampleLogs: Activity[] = [
  {
    id: "l3",
    itemId: "walk",
    date: DEMO_TODAY,
    title: "Walk",
    start: 855,
    minutes: 45,
    companion: "Podcast",
  },
  {
    id: "l2",
    itemId: "design",
    date: DEMO_TODAY,
    title: "Design review",
    start: 600,
    minutes: 120,
  },
  {
    id: "l1",
    itemId: "workout",
    date: DEMO_TODAY,
    title: "Morning workout",
    start: 480,
    minutes: 60,
  },
];
type LogActions = {
  logs: Activity[];
  log: (entry: Activity) => void;
  removeLog: (id: string) => void;
};
export type ExtrasData = {
  shelf: Reading[];
  money: MoneyData;
  snapshots: { date: string; count: number }[];
  logView: "Activity" | "Money";
};
export const emptyExtras: ExtrasData = {
  shelf: [],
  money: { entries: [], labels: { Expense: [], Income: [] } },
  snapshots: [],
  logView: "Activity",
};
type ExtraStore = {
  live: boolean;
  extras?: ExtrasData;
  saveExtras: (next: ExtrasData) => void;
};
type Props = LogActions &
  ExtraStore & {
    page: "Shelf" | "Logs" | "Insights";
    items: Item[];
  };

const shortDate = (date: string) =>
  label(date, {
    month: "short",
    day: "numeric",
    year: date.slice(0, 4) === TODAY.slice(0, 4) ? undefined : "numeric",
  });
const dayName = (date: string) => (date === TODAY ? "Today" : shortDate(date));
const clockInput = (mins: number) =>
  [Math.floor(mins / 60), mins % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
const dayOrder = (a: { date: string }, b: { date: string }) =>
  b.date.localeCompare(a.date);
const newId = () => crypto.randomUUID();

// Keep the original browser keys for the demo. Personal records use only
// the same store as the planner, including on their first, empty render.
function useExtra<K extends keyof ExtrasData>(
  { live, extras = emptyExtras, saveExtras }: ExtraStore,
  key: K,
) {
  const storageKey = "sunnys-desk:" + (key === "logView" ? "logs-view" : key);
  const [sample, setSample] = useState<ExtrasData[K]>(() =>
    live ? emptyExtras[key] : demoExtras[key],
  );
  useEffect(() => {
    if (live) return;
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored !== null) setSample(JSON.parse(stored));
    } catch {
      /* Leave the sample usable without browser storage. */
    }
  }, [storageKey, live]);
  function save(next: ExtrasData[K]) {
    if (live) {
      saveExtras({ ...extras, [key]: next });
      return;
    }
    setSample(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Session only. */
    }
  }
  return [live ? (extras[key] ?? emptyExtras[key]) : sample, save] as const;
}

function Switch<T extends string>({
  choices,
  selected,
  change,
  name,
}: {
  choices: readonly T[];
  selected: T;
  change: (choice: T) => void;
  name: string;
}) {
  return (
    <div className="ex-switch" role="group" aria-label={name}>
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={selected === choice}
          onClick={() => change(choice)}
        >
          {choice}
        </button>
      ))}
    </div>
  );
}

function Heading({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children?: ReactNode;
}) {
  return (
    <div className="ex-heading">
      <div>
        <h1>{title}</h1>
        <p>{caption}</p>
      </div>
      {children}
    </div>
  );
}

function DateField({
  value,
  change,
}: {
  value: string;
  change: (date: string) => void;
}) {
  return (
    <label>
      Date
      <input
        type="date"
        value={value}
        max={TODAY}
        required
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}

function Save({
  editing,
  cancel,
  children,
}: {
  editing: boolean;
  cancel: () => void;
  children: ReactNode;
}) {
  return (
    <div className="ex-save">
      {editing && (
        <button className="ex-ghost" type="button" onClick={cancel}>
          Cancel
        </button>
      )}
      <button className="ex-btn" type="submit">
        {editing ? (
          <>
            <Check size={17} />
            Save changes
          </>
        ) : (
          <>
            <Plus size={17} />
            {children}
          </>
        )}
      </button>
    </div>
  );
}

function RowActions({
  name,
  edit,
  remove,
}: {
  name: string;
  edit: () => void;
  remove: () => void;
}) {
  return (
    <div className="ex-actions">
      <button aria-label={"Edit " + name} onClick={edit}>
        <Pencil size={15} />
      </button>
      <button aria-label={"Delete " + name} onClick={remove}>
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function Feedback({ message, undo }: { message: string; undo?: () => void }) {
  return (
    <div className="ex-feedback" role="status">
      <span>{message}</span>
      {undo && (
        <button onClick={undo}>
          <Undo2 size={14} />
          Undo
        </button>
      )}
    </div>
  );
}

const media = {
  Book: BookOpen,
  Question: CircleHelp,
  Article: FileText,
  Podcast: Headphones,
  Video: Play,
  Link: Link2,
  Note: StickyNote,
};
type Reading = {
  id: string;
  title: string;
  kind: keyof typeof media;
  status: "Continue" | "Saved" | "Finished" | "Dropped";
  resume?: string;
  note?: string;
};
const starters: Reading[] = [
  {
    id: "book",
    title: "Pride and Prejudice",
    kind: "Book",
    status: "Continue",
    resume: "Jane Austen · Chapter 8",
  },
  {
    id: "idea",
    title: "What does an AI model remember?",
    kind: "Question",
    status: "Continue",
    resume: "Look up context windows",
  },
  {
    id: "psych",
    title: "Why some habits stick",
    kind: "Article",
    status: "Continue",
    resume: "Section 2 · Cues",
  },
  {
    id: "pod",
    title: "A brief history of colour",
    kind: "Podcast",
    status: "Saved",
    resume: "For my next walk",
  },
  {
    id: "book2",
    title: "A Room of One’s Own",
    kind: "Book",
    status: "Saved",
    resume: "Virginia Woolf",
  },
  {
    id: "film",
    title: "How film scores tell a story",
    kind: "Video",
    status: "Saved",
  },
];

function EditReading({
  entry,
  save,
  close,
}: {
  entry: Reading;
  save: (reading: Reading) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState(entry);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="ex-dialog"
      onCancel={close}
      aria-label="Shelf item"
    >
      <form
        className="ex-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim()) save({ ...draft, title: draft.title.trim() });
        }}
      >
        <div className="ex-between">
          <h2>Shelf item</h2>
          <button
            className="ex-close"
            type="button"
            onClick={close}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <label>
          Title or link
          <input
            required
            value={draft.title}
            onChange={(e) => set({ ...draft, title: e.target.value })}
          />
        </label>
        {/^https?:\/\//i.test(draft.title) && (
          <a href={draft.title} target="_blank" rel="noreferrer">
            Open link ↗
          </a>
        )}
        <div className="ex-grid">
          <label>
            Format
            <select
              value={draft.kind}
              onChange={(e) =>
                set({ ...draft, kind: e.target.value as Reading["kind"] })
              }
            >
              {Object.keys(media).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              value={draft.status}
              onChange={(e) =>
                set({ ...draft, status: e.target.value as Reading["status"] })
              }
            >
              {["Continue", "Saved", "Finished", "Dropped"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Where to pick up
          <input
            value={draft.resume || ""}
            placeholder="Chapter, timestamp or next step"
            onChange={(e) => set({ ...draft, resume: e.target.value })}
          />
        </label>
        <label>
          Takeaway
          <textarea
            rows={3}
            value={draft.note || ""}
            placeholder="What changed my mind?"
            onChange={(e) => set({ ...draft, note: e.target.value })}
          />
        </label>
        <Save editing cancel={close}>
          Save
        </Save>
      </form>
    </dialog>
  );
}

function Shelf(store: ExtraStore) {
  const [entries, write] = useExtra(store, "shelf");
  const [draft, setDraft] = useState<Reading>();
  const [title, setTitle] = useState("");
  const [tab, setTab] = useState<"Saved" | "Finished" | "Dropped">("Saved");
  const reading = entries.filter((a) => a.status === "Continue");
  const rest = entries.filter((a) => a.status === tab);
  function update(next: Reading) {
    write(entries.map((r) => (r.id === next.id ? next : r)));
    if (next.status !== "Continue") setTab(next.status);
    setDraft(undefined);
  }
  return (
    <>
      <Heading
        title="Learning shelf"
        caption={
          entries.length === 0
            ? "Save books, links and questions to come back to."
            : reading.length +
              " in progress · " +
              entries.filter((a) => a.status === "Saved").length +
              " saved for later"
        }
      >
        <form
          className="ex-capture"
          onSubmit={(e) => {
            e.preventDefault();
            const text = title.trim();
            if (!text) return;
            const kind = /^https?:\/\//i.test(text)
              ? "Link"
              : text.endsWith("?")
                ? "Question"
                : "Note";
            write([
              { id: newId(), title: text, kind, status: "Saved" },
              ...entries,
            ]);
            setTitle("");
            setTab("Saved");
          }}
        >
          <input
            aria-label="Title, link or idea"
            placeholder="Save a title, link or idea…"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <button className="ex-btn" type="submit">
            <Plus size={17} />
            Save
          </button>
        </form>
      </Heading>
      {!entries.length ? (
        <div className="ex-paper ex-empty">
          <BookOpen size={25} />
          <h2>Your shelf is empty</h2>
          <p>Add a title or paste a link above to get started.</p>
        </div>
      ) : (
        <>
          <h2>Continue</h2>
          <div className="ex-shelf">
            {reading.map((r, i) => {
              const Icon = media[r.kind];
              return (
                <article className="ex-paper ex-book" key={r.id}>
                  <button className="ex-book-open" onClick={() => setDraft(r)}>
                    <span className={"ex-cover ex-tone" + (i % 3)}>
                      <Icon strokeWidth={1.5} size={30} />
                    </span>
                    <span>
                      <small>{r.kind}</small>
                      <strong>{r.title}</strong>
                      <span>{r.resume}</span>
                    </span>
                  </button>
                  <div className="ex-between">
                    <button onClick={() => setDraft(r)}>
                      <Pencil size={14} />
                      Update
                    </button>
                    <button
                      onClick={() => update({ ...r, status: "Finished" })}
                    >
                      <Check size={16} />
                      Finish
                    </button>
                  </div>
                </article>
              );
            })}
            {!reading.length && (
              <p>Choose something below when you’re ready.</p>
            )}
          </div>
          <div className="ex-paper ex-list">
            <Switch
              choices={["Saved", "Finished", "Dropped"]}
              selected={tab}
              change={setTab}
              name="Shelf view"
            />
            {rest.map((r) => {
              const Icon = media[r.kind];
              return (
                <div key={r.id} className="ex-row">
                  <button className="ex-select" onClick={() => setDraft(r)}>
                    <Icon size={20} />
                    <span>
                      <b>{r.title}</b>
                      <small>
                        {r.kind}
                        {r.resume && " · " + r.resume}
                      </small>
                    </span>
                  </button>
                  <button
                    className="ex-text"
                    onClick={() => update({ ...r, status: "Continue" })}
                  >
                    {tab === "Saved" ? "Start" : "Resume"}
                    <ChevronRight size={15} />
                  </button>
                </div>
              );
            })}
            {!rest.length && <p>Nothing here yet.</p>}
          </div>
          {draft && (
            <EditReading
              entry={draft}
              save={update}
              close={() => setDraft(undefined)}
            />
          )}
        </>
      )}
    </>
  );
}

type Flow = "Expense" | "Income";
type Transaction = {
  id: string;
  date: string;
  type: Flow;
  cents: number;
  label: string;
};
type MoneyData = { entries: Transaction[]; labels: Record<Flow, string[]> };
const exampleMoney: MoneyData = {
  entries: [
    {
      id: "m1",
      date: DEMO_TODAY,
      type: "Expense",
      label: "Eating out",
      cents: 620,
    },
    {
      id: "m2",
      date: addDays(DEMO_TODAY, -2),
      type: "Expense",
      label: "Clothes",
      cents: 3900,
    },
    {
      id: "m3",
      date: addDays(DEMO_TODAY, -3),
      type: "Income",
      label: "Internship",
      cents: 48000,
    },
  ],
  labels: {
    Expense: ["Groceries", "Eating out", "Clothes", "Rent", "Other"],
    Income: ["Internship", "Content", "Other"],
  },
};
const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
function Money(store: ExtraStore) {
  const [data, save] = useExtra(store, "money");
  const [editing, setEditing] = useState("");
  const [type, setType] = useState<Flow>("Expense");
  const [amount, setAmount] = useState("");
  const [selected, select] = useState<string>();
  const category = selected ?? data.labels[type][0] ?? "";
  const [custom, setCustom] = useState("");
  const [date, setDate] = useState(TODAY);
  const [previous, setPrevious] = useState<{
    data: MoneyData;
    message: string;
  }>();
  const amountInput = useRef<HTMLInputElement>(null);
  const field = type === "Income" ? "Source" : "Category";

  function reset() {
    setEditing("");
    setAmount("");
    setDate(TODAY);
    setCustom("");
    select(undefined);
  }
  function edit(entry: Transaction) {
    setEditing(entry.id);
    setDate(entry.date);
    setAmount((entry.cents / 100).toFixed(2));
    setType(entry.type);
    select(entry.label);
    setCustom("");
    amountInput.current?.focus();
  }
  return (
    <div className="ex-columns">
      <form
        className="ex-paper ex-form"
        onSubmit={(e) => {
          e.preventDefault();
          const name = category || custom.trim();
          const cents = Math.round(Number(amount) * 100);
          if (!name || cents <= 0 || !Number.isSafeInteger(cents)) return;
          const existing = data.labels[type].find(
            (l) => l.toLowerCase() === name.toLowerCase(),
          );
          const labels = existing
            ? data.labels
            : { ...data.labels, [type]: [...data.labels[type], name] };
          const entry = {
            id: editing || newId(),
            date,
            cents,
            type,
            label: existing || name,
          };
          const entries = editing
            ? data.entries.map((a) => (a.id === editing ? entry : a))
            : [entry, ...data.entries];
          setPrevious({
            data,
            message: type + (editing ? " updated" : " added"),
          });
          save({ entries, labels });
          reset();
        }}
      >
        <h2>{editing ? "Edit transaction" : "New transaction"}</h2>
        <Switch
          choices={["Expense", "Income"]}
          selected={type}
          change={(next) => {
            setType(next);
            select(undefined);
            setCustom("");
          }}
          name="Transaction type"
        />
        <label>
          Amount ($)
          <input
            ref={amountInput}
            type="number"
            min="0.01"
            step="0.01"
            max="999999999.99"
            inputMode="decimal"
            required
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        {!!data.labels[type].length && (
          <label>
            {field}
            <select value={category} onChange={(e) => select(e.target.value)}>
              {data.labels[type].map((k) => (
                <option key={k}>{k}</option>
              ))}
              <option value="">+ New {field.toLowerCase()}</option>
            </select>
          </label>
        )}
        {!category && (
          <label>
            New {field.toLowerCase()}
            <input
              required
              pattern=".*\S.*"
              maxLength={40}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          </label>
        )}
        <DateField value={date} change={setDate} />
        <Save editing={!!editing} cancel={reset}>
          Add {type.toLowerCase()}
        </Save>
      </form>
      <section className="ex-paper ex-list">
        <div className="ex-between">
          <h2>Transactions</h2>
          <small>USD</small>
        </div>
        {previous && (
          <Feedback
            message={previous.message}
            undo={() => {
              save(previous.data);
              setPrevious(undefined);
              reset();
            }}
          />
        )}
        {[...data.entries].sort(dayOrder).map((entry) => {
          const credit = entry.type === "Income";
          const Icon = credit ? ArrowDownLeft : ArrowUpRight;
          return (
            <div key={entry.id} className="ex-row">
              <button className="ex-select" onClick={() => edit(entry)}>
                <span
                  className={credit ? "ex-round ex-tone2" : "ex-round ex-tone1"}
                >
                  <Icon size={18} />
                </span>
                <span>
                  <b>{entry.label}</b>
                  <small>
                    {dayName(entry.date)} · {entry.type}
                  </small>
                </span>
              </button>
              <b className="ex-price">
                {credit ? "+" : "−"}
                {dollars.format(entry.cents / 100)}
              </b>
              <RowActions
                name={entry.label}
                edit={() => edit(entry)}
                remove={() => {
                  setPrevious({ data, message: entry.type + " deleted" });
                  save({
                    ...data,
                    entries: data.entries.filter((a) => a.id !== entry.id),
                  });
                  if (editing === entry.id) reset();
                }}
              />
            </div>
          );
        })}
        {!data.entries.length && <p>No transactions yet.</p>}
      </section>
    </div>
  );
}

type QuickProps = Pick<Props, "items" | "log" | "live">;

export function QuickLog(props: QuickProps) {
  return (
    <div className="ex-page ex-quick">
      <ActivityForm key={props.live ? "personal" : "demo"} {...props} />
    </div>
  );
}

function ActivityForm({
  items,
  log,
  live,
  editing,
  cancel,
}: QuickProps & { editing?: Activity; cancel?: () => void }) {
  const [title, setTitle] = useState(editing?.title || "");
  const [date, setDate] = useState(
    editing?.date || (NOW === 0 ? addDays(TODAY, -1) : TODAY),
  );
  const [minutes, setMinutes] = useState(
    String(editing?.minutes ?? Math.min(10, NOW || 10)),
  );
  const [start, setStart] = useState(editing ? clockInput(editing.start) : "");
  const [companion, setCompanion] = useState(editing?.companion || "");
  const [itemId, link] = useState(editing?.itemId || "");
  const field = useRef<HTMLInputElement>(null);
  const options = items.filter((i) => i.date === date && i.kind !== "routine");
  const cutoff = date === TODAY ? NOW : 1440;
  const startTime = start || clockInput(Math.max(0, cutoff - Number(minutes)));
  const [hh, mm] = startTime.split(":").map(Number);
  const from = hh * 60 + mm;
  const tooLate = from + Number(minutes) > cutoff;

  function preset(name: string, mins: number, also = "") {
    setTitle(name);
    setMinutes(String(mins));
    setDate(TODAY);
    setCompanion(also);
    setStart("");
    link("");
    field.current?.focus();
  }
  return (
    <form
      className={cancel ? "ex-paper ex-form" : "ex-form"}
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || tooLate) return;
        const entry = {
          id: editing?.id || newId(),
          title: title.trim(),
          start: from,
          date,
          minutes: Number(minutes),
          itemId: itemId || undefined,
          companion: companion.trim() || undefined,
        };
        log(entry);
      }}
    >
      {(cancel || !live) && (
        <div className="ex-between">
          {cancel && <h2>{editing ? "Edit activity" : "Log time"}</h2>}
          {!live && !editing && (
            <button
              className="ex-text"
              type="button"
              onClick={() => preset("X replies", 10)}
            >
              <Sparkles size={14} />X replies · 10m
            </button>
          )}
          {!live && !cancel && (
            <button
              className="ex-text"
              type="button"
              onClick={() => preset("Walk", 30, "Podcast")}
            >
              <Headphones size={14} />
              Walk + podcast · 30m
            </button>
          )}
        </div>
      )}
      <label>
        Activity
        <input
          ref={field}
          autoFocus={!!editing || !cancel}
          required
          value={title}
          placeholder="What did you do?"
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="ex-grid">
        <label>
          Minutes
          <input
            required
            type="number"
            inputMode="numeric"
            min="1"
            max="1440"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <label>
          Start time
          <input
            required
            type="time"
            value={startTime}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
      </div>
      <DateField
        value={date}
        change={(d) => {
          setDate(d);
          link("");
        }}
      />
      {tooLate && (
        <p role="alert">
          Choose a time that ends by {cutoff === NOW ? time(NOW) : "midnight"}.
        </p>
      )}
      <label>
        At the same time (optional)
        <input
          value={companion}
          placeholder={live ? "Another activity" : "e.g. Podcast"}
          onChange={(e) => setCompanion(e.target.value)}
        />
      </label>
      {!!companion.trim() && (
        <small>
          The two activities share {duration(Number(minutes))} of elapsed time.
        </small>
      )}
      <label>
        Link to plan
        <select value={itemId} onChange={(e) => link(e.target.value)}>
          <option value="">Unplanned</option>
          {options.map((i) => (
            <option key={i.id} value={i.id}>
              {i.title}
            </option>
          ))}
        </select>
      </label>
      <Save editing={!!editing} cancel={() => cancel?.()}>
        Log activity
      </Save>
    </form>
  );
}

function ActivityLog({
  live,
  items,
  logs,
  log,
  removeLog,
}: LogActions & QuickProps) {
  const [editing, setEditing] = useState<Activity>();
  const [revision, setRevision] = useState(0);
  function reset() {
    setEditing(undefined);
    setRevision((n) => n + 1);
  }
  return (
    <div className="ex-columns">
      <ActivityForm
        key={editing?.id || revision}
        live={live}
        items={items}
        editing={editing}
        cancel={reset}
        log={(entry) => {
          log(entry);
          reset();
        }}
      />
      <section className="ex-paper ex-list">
        <div className="ex-between">
          <h2>Recent activity</h2>
          <small>
            {duration(elapsed(logs.filter((l) => l.date === TODAY)))} today
          </small>
        </div>
        {[...logs]
          .sort((a, b) => dayOrder(a, b) || b.start - a.start)
          .map((entry) => (
            <div key={entry.id} className="ex-row">
              <button className="ex-select" onClick={() => setEditing(entry)}>
                <span className="ex-round ex-tone0">
                  <Clock3 size={18} />
                </span>
                <span>
                  <b>
                    {entry.title}
                    {entry.companion && " + " + entry.companion}
                  </b>
                  <small>
                    {dayName(entry.date)} · {time(entry.start)}
                    {!entry.itemId && " · Unplanned"}
                  </small>
                </span>
              </button>
              <b>{duration(entry.minutes)}</b>
              <RowActions
                name={entry.title}
                edit={() => setEditing(entry)}
                remove={() => {
                  removeLog(entry.id);
                  if (editing?.id === entry.id) reset();
                }}
              />
            </div>
          ))}
        {!logs.length && <p>No time logged yet.</p>}
      </section>
    </div>
  );
}

function Logs(props: Props) {
  const [view, setView] = useExtra(props, "logView");
  return (
    <>
      <Heading
        title="Logs"
        caption={label(TODAY, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })}
      >
        <Switch
          choices={["Activity", "Money"]}
          selected={view}
          change={setView}
          name="Log type"
        />
      </Heading>
      {view === "Activity" ? <ActivityLog {...props} /> : <Money {...props} />}
    </>
  );
}

// Sweep a single day's time ranges. Overlapping logs only extend the elapsed
// time at their trailing edge, even when their topic labels differ.
function elapsed(intervals: { start: number; minutes: number }[]) {
  let end = 0;
  return [...intervals]
    .sort((a, b) => a.start - b.start)
    .reduce((sum, r) => {
      const until = r.start + r.minutes;
      const extra = Math.max(0, until - Math.max(end, r.start));
      end = Math.max(end, until);
      return sum + extra;
    }, 0);
}

const demoExtras: ExtrasData = {
  shelf: starters,
  money: exampleMoney,
  logView: "Activity",
  snapshots: [722, 743, 774, 802, 816].map((count, i) => ({
    date: addDays(DEMO_TODAY, (i - 4) * 7),
    count,
  })),
};
function Followers(store: ExtraStore) {
  const [history, save] = useExtra(store, "snapshots");
  const recent = history.slice(-5);
  const latest = recent.at(-1);
  const [count, setCount] = useState("");
  const [notice, setNotice] = useState(false);
  const ceiling = Math.max(1, ...recent.map((s) => s.count));
  return (
    <section className="ex-paper ex-stats">
      <h2>X followers</h2>
      <p>
        {store.live
          ? latest
            ? "Most recent counts"
            : "Enter today’s count to start a history."
          : "Manual snapshots · Sample data"}
      </p>
      {latest && (
        <div className="ex-bars">
          {recent.map((s) => (
            <div key={s.date}>
              <b>{s.count.toLocaleString("en-US")}</b>
              <span style={{ height: (s.count / ceiling) * 110 }} />
              <small>{shortDate(s.date)}</small>
            </div>
          ))}
        </div>
      )}
      <form
        className="ex-capture"
        onSubmit={(e) => {
          e.preventDefault();
          save(
            [
              ...history.filter((s) => s.date !== TODAY),
              { date: TODAY, count: Number(count) },
            ].sort((a, b) => a.date.localeCompare(b.date)),
          );
          setCount("");
          setNotice(true);
        }}
      >
        <input
          required
          aria-label="Today's follower count"
          type="number"
          min="0"
          max="9999999999"
          inputMode="numeric"
          value={count}
          onChange={(e) => {
            setCount(e.target.value);
            setNotice(false);
          }}
          placeholder={
            latest?.date === TODAY ? "Today · " + latest.count : "Today’s count"
          }
        />
        <button className="ex-btn" type="submit">
          {notice ? (
            <>
              <Check size={15} />
              Saved
            </>
          ) : latest?.date === TODAY ? (
            "Update today"
          ) : (
            "Save count"
          )}
        </button>
      </form>
    </section>
  );
}

function Insights(props: Props) {
  const { items, logs } = props;
  const today = logs.filter((l) => l.date === TODAY);
  const actual = elapsed(today);
  const planned = elapsed(
    items.flatMap((i) =>
      i.date === TODAY &&
      i.kind !== "routine" &&
      i.start != null &&
      i.start < NOW &&
      i.end != null
        ? [{ start: i.start, minutes: Math.min(NOW, i.end) - i.start }]
        : [],
    ),
  );
  const extra = elapsed(today.filter((l) => !l.itemId));
  const names = [
    ...new Set(
      today.flatMap((l) => (l.companion ? [l.title, l.companion] : [l.title])),
    ),
  ];
  const topics = names
    .map((name) => ({
      name,
      mins: elapsed(
        today.filter((l) => l.title === name || l.companion === name),
      ),
    }))
    .sort((a, b) => b.mins - a.mins);
  const minutes = (n: number) => (today.length ? duration(n) : "—");
  return (
    <>
      <Heading
        title="Insights"
        caption={label(TODAY) + " · Through " + time(NOW)}
      />
      <div className="ex-shelf">
        {[
          [
            "Planned time",
            duration(planned),
            "Scheduled blocks so far, excluding routines",
          ],
          ["Time logged", minutes(actual), "Overlapping minutes count once"],
          ["Unplanned time", minutes(extra), "Logs without a linked plan"],
        ].map(([name, value, detail], i) => (
          <div className="ex-paper ex-number" key={name}>
            <span className={"ex-round ex-tone" + i}>
              {i === 0 ? <Clock3 /> : i === 1 ? <Check /> : <Sparkles />}
            </span>
            <b>{name}</b>
            <strong>{value}</strong>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      <div className="ex-breakdown">
        <section className="ex-paper ex-stats">
          <h2>Where did my time go?</h2>
          {!!topics.length && (
            <p>Each activity includes its share of overlapping time.</p>
          )}
          {topics.map(({ name, mins }, i) => (
            <div className="ex-topic" key={name}>
              <div className="ex-between">
                <b>{name}</b>
                <span>{duration(mins)}</span>
              </div>
              <div>
                <span
                  className={"ex-tone" + (i % 3)}
                  style={{ width: (mins / actual) * 100 + "%" }}
                />
              </div>
            </div>
          ))}
          {topics.length ? (
            <div className="ex-between ex-sum">
              <b>Unique time</b>
              <b>{duration(actual)}</b>
            </div>
          ) : (
            <p>Log an activity to see your time here.</p>
          )}
        </section>
        <Followers {...props} />
      </div>
    </>
  );
}

export default function Extras(props: Props) {
  return (
    <div className="ex-page" key={props.live ? "personal" : "demo"}>
      {props.page === "Shelf" ? (
        <Shelf {...props} />
      ) : props.page === "Logs" ? (
        <Logs {...props} />
      ) : (
        <Insights {...props} />
      )}
    </div>
  );
}
