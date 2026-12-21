"use client";

import WhenField from "./WhenField";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CalendarPlus,
  ClipboardList,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Footprints,
  FileText,
  Headphones,
  Link2,
  Pencil,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  StickyNote,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { TODAY, time, duration, label, type Item } from "../lib/planner";
import { meals, type Activity } from "../lib/logs";
import {
  defaultMoney,
  type ExtrasData,
  type Flow,
  type MoneyData,
  type Reading,
  type Transaction,
} from "../lib/extrasData";
import {
  safeShelfUrl,
  searchShelf,
  shelfCaptureError,
  shelfTitle,
  suggestLearningItems,
} from "../lib/shelf";
import { PasteShelf, PlanShelf, SavePlace } from "./ShelfDialogs";
export { emptyExtras, type ExtrasData } from "../lib/extrasData";
import { useExtra, type ExtraStore } from "./useShelf";
export { useExtra } from "./useShelf";
import { PlannerInsights } from "./PlannerInsights";
import { Presence } from "./Presence";
import { RowMotion } from "./RowMotion";
import "./extras.css";

const logViews = ["Money", "Meals", "Activity"] as const;
type LogActions = {
  items: Item[];
  logs: Activity[];
  log: (entry: Activity) => void;
  removeLog: (id: string) => void;
};
type Props = LogActions &
  ExtraStore & {
    page: "Shelf" | "Logs" | "Insights";
    categories: string[];
    weeklyGoals?: ReactNode;
    onPlanShelf?: (reading: Reading) => void;
    onLinkShelf?: (item: Item, reading?: Reading) => void;
    shelfBudget?: number;
    openShelfId?: string;
    onShelfOpened?: () => void;
  };

const shortDate = (date: string) =>
  label(date, {
    month: "short",
    day: "numeric",
    year: date.slice(0, 4) === TODAY.slice(0, 4) ? undefined : "numeric",
  });
const dayName = (date: string) => (date === TODAY ? "Today" : shortDate(date));
const dayOrder = (a: { date: string }, b: { date: string }) =>
  b.date.localeCompare(a.date);
const newId = () => crypto.randomUUID();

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
  caption?: string;
  children?: ReactNode;
}) {
  return (
    <div className="ex-heading">
      <div>
        <h1>{title}</h1>
        {caption && <p>{caption}</p>}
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
      <WhenField
        kind="date"
        title="Date"
        value={value}
        max={TODAY}
        required
        change={change}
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
function readingDraft(text: string): Reading {
  const url = safeShelfUrl(text);
  return {
    id: "",
    title: shelfTitle(url ? undefined : text, url),
    url,
    kind: url ? "Link" : text.endsWith("?") ? "Question" : "Note",
    status: "Saved",
  };
}

function ShelfLink({ item }: { item: Reading }) {
  // Older entries stored a pasted link in their title.
  const url = safeShelfUrl(item.url ?? item.title);
  return url ? (
    <a
      className="ex-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={"Open link for " + item.title}
      title={url}
    >
      Open <ArrowUpRight size={15} />
    </a>
  ) : null;
}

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
  const [draft, set] = useState(() => {
    const url = !entry.url && safeShelfUrl(entry.title);
    return url ? { ...entry, title: shelfTitle(undefined, url), url } : entry;
  });
  const [error, setError] = useState("");
  const editing = !!entry.id;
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
        data-unsaved="true"
        onSubmit={(e) => {
          e.preventDefault();
          const url = safeShelfUrl(draft.url);
          if (draft.url?.trim() && !url) {
            setError("Use a full http or https link without sign-in details.");
            return;
          }
          const title = shelfTitle(draft.title, url);
          if (!title) {
            setError("Add a title or a link.");
            return;
          }
          save({
            ...draft,
            title,
            url,
            creator: draft.creator?.trim() || undefined,
            series: draft.series?.trim() || undefined,
            episode: draft.episode?.trim() || undefined,
            context: draft.context?.trim() || undefined,
            resume: draft.resume?.trim() || undefined,
            note: draft.note?.trim() || undefined,
          });
        }}
      >
        <div className="ex-between">
          <h2>{editing ? "Shelf item" : "Add to shelf"}</h2>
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
          Title
          <input
            placeholder="Title or idea"
            maxLength={240}
            value={draft.title}
            onChange={(e) => {
              setError("");
              set({ ...draft, title: e.target.value });
            }}
          />
        </label>
        <div className="ex-url">
          <label>
            Link
            <input
              type="url"
              placeholder="https://…"
              maxLength={2048}
              value={draft.url ?? ""}
              onChange={(e) => {
                setError("");
                set({ ...draft, url: e.target.value });
              }}
            />
          </label>
          <ShelfLink item={draft} />
        </div>
        {error && <p role="alert">{error}</p>}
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
          {draft.kind === "Book"
            ? "Author"
            : draft.kind === "Podcast"
              ? "Host or creator"
              : "Creator"}
          <input
            maxLength={160}
            value={draft.creator || ""}
            placeholder="Optional"
            onChange={(e) => set({ ...draft, creator: e.target.value })}
          />
        </label>
        {(draft.kind === "Podcast" ||
          draft.kind === "Video" ||
          draft.series ||
          draft.episode) && (
          <div className="ex-grid">
            <label>
              Series
              <input
                maxLength={160}
                value={draft.series || ""}
                placeholder="Show or series"
                onChange={(e) => set({ ...draft, series: e.target.value })}
              />
            </label>
            <label>
              Episode
              <input
                maxLength={160}
                value={draft.episode || ""}
                placeholder="Name or number"
                onChange={(e) => set({ ...draft, episode: e.target.value })}
              />
            </label>
          </div>
        )}
        <div className="ex-grid ex-metadata">
          <label>
            Minutes
            <input
              type="number"
              min={1}
              max={1440}
              step={1}
              inputMode="numeric"
              placeholder="Optional"
              value={draft.minutes ?? ""}
              onChange={(e) =>
                set({
                  ...draft,
                  minutes: e.target.value ? Number(e.target.value) : undefined,
                })
              }
            />
          </label>
          <label>
            Context
            <input
              placeholder="On a walk, at my desk…"
              value={draft.context ?? ""}
              maxLength={80}
              onChange={(e) => set({ ...draft, context: e.target.value })}
            />
          </label>
        </div>
        <label>
          Where to pick up
          <input
            maxLength={240}
            value={draft.resume || ""}
            placeholder="Chapter, timestamp or next step"
            onChange={(e) => set({ ...draft, resume: e.target.value })}
          />
        </label>
        <label>
          Takeaway
          <textarea
            rows={2}
            maxLength={2000}
            value={draft.note || ""}
            placeholder="What changed my mind?"
            onChange={(e) => set({ ...draft, note: e.target.value })}
          />
        </label>
        <Save editing={editing} cancel={close}>
          Save item
        </Save>
      </form>
    </dialog>
  );
}

const pageSize = 30;
const shelfViews = ["Saved", "Continue", "Finished", "Dropped", "All"] as const;
type ShelfView = (typeof shelfViews)[number];
function shelfByline(r: Reading) {
  // Distinguish pasted links from the same site before they get a title.
  // Keep query parameters out of the row and prefer the owner's wording.
  const url = r.url && safeShelfUrl(r.url);
  const path =
    url && r.title === shelfTitle(undefined, url)
      ? new URL(url).pathname.slice(1, 81)
      : undefined;
  return [r.episode, r.resume, r.creator, r.series, r.context, path]
    .filter(Boolean)
    .join(" · ");
}
function Shelf(store: Props) {
  const [entries, write] = useExtra(store, "shelf");
  const library = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Reading>();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [finding, setFinding] = useState(false);
  const [minutes, setMinutes] = useState("20");
  const [context, setContext] = useState("");
  const [tab, setTab] = useState<ShelfView>("Saved");
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<Reading["kind"]>();
  const [limit, setLimit] = useState(pageSize);
  const [pasted, setPasted] = useState<string>();
  const [planning, setPlanning] = useState<Reading>();
  const [progress, setProgress] = useState<Reading>();
  const [batch, setBatch] = useState<{
    before: Reading[];
    after: Reading[];
    count: number;
  }>();
  const { openShelfId, onShelfOpened } = store;
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!openShelfId) {
      opened.current = undefined;
      return;
    }
    if (opened.current === openShelfId) return;
    const selected = entries.find((r) => r.id === openShelfId);
    if (selected) {
      opened.current = openShelfId;
      setDraft(selected);
      onShelfOpened?.();
    }
  }, [openShelfId, entries, onShelfOpened]);
  const reading = useMemo(
    () => entries.filter((a) => a.status === "Continue"),
    [entries],
  );
  const saved = useMemo(
    () => entries.filter((a) => a.status === "Saved").length,
    [entries],
  );
  const rest = useMemo(
    () =>
      searchShelf(entries, {
        status: tab,
        kind: format,
        query,
        limit: entries.length,
      }),
    [entries, tab, format, query],
  );
  const linked = useMemo(
    () => new Set(store.items.map((item) => item.shelfId).filter(Boolean)),
    [store.items],
  );
  function planButton(r: Reading, compact = false) {
    if (!store.onLinkShelf && !store.onPlanShelf) return null;
    const existing = linked.has(r.id);
    return (
      <button
        className="ex-text ex-plan"
        aria-label={"Plan " + r.title}
        title={existing ? "View linked plans" : "Plan from shelf"}
        onClick={() => {
          // Linking an imported record means removing the whole batch could
          // leave a planner block pointing to a missing book or podcast.
          setBatch(undefined);
          setPlanning(r);
        }}
      >
        {existing ? <Link2 size={16} /> : <CalendarPlus size={16} />}
        {!compact && (existing ? "Linked" : "Plan")}
      </button>
    );
  }
  function showView(view: ShelfView) {
    setTab(view);
    setLimit(pageSize);
  }
  function reveal(next: Reading["status"]) {
    setQuery("");
    setFormat(undefined);
    showView(next === "Continue" ? "Saved" : next);
    setFinding(false);
  }
  const validMinutes =
    !minutes ||
    (Number(minutes) >= 1 &&
      Number(minutes) <= 1440 &&
      Number.isInteger(Number(minutes)));
  const cards = finding
    ? validMinutes
      ? suggestLearningItems(entries, {
          minutes: minutes ? Number(minutes) : undefined,
          context: context.trim() || undefined,
        })
      : []
    : reading.slice(0, 3);
  function update(next: Reading) {
    const item = {
      ...next,
      id: next.id || newId(),
      finishedOn:
        next.status === "Finished" ? (next.finishedOn ?? TODAY) : undefined,
    };
    if (!next.id || next.status === "Continue")
      write([item, ...entries.filter((r) => r.id !== item.id)]);
    else write(entries.map((r) => (r.id === next.id ? item : r)));
    if (!next.id) {
      setTitle("");
      setError("");
    }
    if (
      !next.id ||
      entries.find((r) => r.id === next.id)?.status !== next.status
    )
      reveal(next.status);
    setBatch(undefined);
    setProgress(undefined);
    setFinding(false);
    setDraft(undefined);
  }
  function capture(details: boolean) {
    const text = title.trim();
    const next = readingDraft(text);
    const issue = shelfCaptureError(text);
    if (issue) {
      setError(issue);
      return;
    }
    if (details) setDraft(next);
    else if (text) update(next);
  }
  return (
    <>
      <Heading
        title="Learning shelf"
        caption={
          entries.length === 0
            ? "Save books, links and questions to come back to."
            : reading.length + " in progress · " + saved + " saved for later"
        }
      >
        <form
          className="ex-shelf-entry"
          data-unsaved={!!title || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            capture(false);
          }}
        >
          <div className="ex-capture">
            <input
              aria-label="Title, link or idea"
              placeholder="Title, link or idea…"
              value={title}
              maxLength={2048}
              onPaste={(e) => {
                const value = e.clipboardData.getData("text/plain");
                if (/[\n\r]/.test(value.trim()) || value.includes("\t")) {
                  e.preventDefault();
                  setPasted(value);
                }
              }}
              onChange={(e) => {
                setTitle(e.target.value);
                setError("");
              }}
              required
            />
            <button
              className="ex-ghost"
              title="Add details"
              aria-label="Add details"
              type="button"
              onClick={() => capture(true)}
            >
              <SlidersHorizontal size={17} />
            </button>
            <button className="ex-btn" type="submit">
              <Plus size={17} />
              Save
            </button>
          </div>
          <button
            type="button"
            className="ex-text ex-paste"
            onClick={() => setPasted("")}
          >
            <ClipboardList size={15} />
            Paste a list
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      </Heading>
      {batch && batch.after === entries && (
        <div className="ex-imported">
          <Feedback
            message={
              batch.count +
              " " +
              (batch.count === 1 ? "item" : "items") +
              " added"
            }
            undo={() => {
              write(batch.before);
              setBatch(undefined);
            }}
          />
        </div>
      )}
      {!entries.length ? (
        <div className="ex-paper ex-empty">
          <BookOpen size={25} />
          <h2>Your shelf is empty</h2>
          <p>Add a title or paste a link above to get started.</p>
        </div>
      ) : (
        <>
          <div className="ex-between">
            <div className="ex-active-heading">
              <h2>{finding ? "Ideas for now" : "Continue"}</h2>
              {!finding && reading.length > 3 && (
                <button
                  className="ex-text"
                  onClick={() => {
                    setQuery("");
                    setFormat(undefined);
                    showView("Continue");
                    library.current?.scrollIntoView({
                      block: "start",
                      behavior: matchMedia("(prefers-reduced-motion: reduce)")
                        .matches
                        ? "instant"
                        : "smooth",
                    });
                  }}
                >
                  View all {reading.length}
                  <ChevronRight size={14} />
                </button>
              )}
            </div>
            <button
              className="ex-text ex-find"
              aria-expanded={finding}
              onClick={() => setFinding(!finding)}
            >
              {finding ? (
                <>
                  <X size={15} /> Leave open
                </>
              ) : (
                <>
                  <Sparkles size={16} /> Find a fit
                </>
              )}
            </button>
          </div>
          <RowMotion className="ex-discover" watch={[finding]} resize>
            {finding && (
              <div className="ex-grid ex-form ex-metadata">
                <label>
                  Minutes free
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    step={1}
                    inputMode="numeric"
                    placeholder="Any"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                  />
                </label>
                <label>
                  Context
                  <input
                    placeholder="On a walk, phone-free…"
                    value={context}
                    maxLength={80}
                    onChange={(e) => setContext(e.target.value)}
                  />
                </label>
              </div>
            )}
          </RowMotion>
          <RowMotion
            className="ex-shelf"
            watch={[entries, finding, minutes, context]}
            selector=".ex-book"
            resize
          >
            {cards.map((r, i) => {
              const Icon = media[r.kind];
              return (
                <article className="ex-paper ex-book" key={r.id}>
                  <button className="ex-book-open" onClick={() => setDraft(r)}>
                    <span className={"ex-cover ex-tone" + (i % 3)}>
                      <Icon strokeWidth={1.5} size={30} />
                    </span>
                    <span>
                      <small>
                        {r.kind}
                        {r.minutes
                          ? " · " + duration(r.minutes)
                          : finding
                            ? " · No estimate"
                            : ""}
                      </small>
                      <strong>{r.title}</strong>
                      {shelfByline(r) && <span>{shelfByline(r)}</span>}
                    </span>
                  </button>
                  <div className="ex-between">
                    <button
                      onClick={() =>
                        r.status === "Saved" ? setDraft(r) : setProgress(r)
                      }
                    >
                      <Pencil size={14} />
                      {r.status === "Saved" ? "Edit" : "Update"}
                    </button>
                    <ShelfLink item={r} />
                    {planButton(r)}
                    {r.status === "Saved" ? (
                      <button
                        onClick={() => update({ ...r, status: "Continue" })}
                      >
                        <Play size={15} /> Start
                      </button>
                    ) : (
                      <button
                        onClick={() => update({ ...r, status: "Finished" })}
                      >
                        <Check size={16} />
                        Finish
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            {!cards.length && (
              <p role="status">
                {!finding
                  ? "Choose something below when you’re ready."
                  : !validMinutes
                    ? "Enter 1 to 1,440 minutes."
                    : "Nothing fits yet. Try another context or leave this time open."}
              </p>
            )}
          </RowMotion>
          <RowMotion
            className="ex-paper ex-list ex-library"
            watch={[entries, tab, format, limit]}
            selector=".ex-row"
            resize
          >
            <div className="ex-library-controls" ref={library}>
              <div className="ex-library-tools">
                <h2>Library</h2>
                <div className="ex-search">
                  <Search size={16} />
                  <input
                    type="search"
                    aria-label="Search shelf"
                    placeholder="Titles, creators, notes…"
                    value={query}
                    onChange={(e) => {
                      if (!query && e.target.value) setTab("All");
                      setQuery(e.target.value);
                      setLimit(pageSize);
                    }}
                  />
                </div>
                <select
                  aria-label="Filter shelf by format"
                  value={format ?? ""}
                  onChange={(e) => {
                    setFormat((e.target.value as Reading["kind"]) || undefined);
                    setLimit(pageSize);
                  }}
                >
                  <option value="">All formats</option>
                  {Object.keys(media).map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div className="ex-between">
                <Switch
                  choices={shelfViews}
                  selected={tab}
                  change={showView}
                  name="Shelf view"
                />
                <small aria-live="polite">
                  {rest.length} {rest.length === 1 ? "item" : "items"}
                </small>
              </div>
            </div>
            {rest.slice(0, limit).map((r) => {
              const Icon = media[r.kind];
              return (
                <div key={r.id} className="ex-row">
                  <button className="ex-select" onClick={() => setDraft(r)}>
                    <Icon size={20} />
                    <span>
                      <b>{r.title}</b>
                      <small>
                        {r.kind}
                        {tab === "All" && " · " + r.status}
                        {r.minutes && " · " + duration(r.minutes)}
                        {shelfByline(r) && " · " + shelfByline(r)}
                        {r.finishedOn && " · Finished " + dayName(r.finishedOn)}
                      </small>
                      {r.status === "Finished" && r.note && (
                        <small className="ex-note">{r.note}</small>
                      )}
                    </span>
                  </button>
                  <ShelfLink item={r} />
                  {planButton(r, true)}
                  <button
                    className="ex-text"
                    onClick={() =>
                      r.status === "Continue"
                        ? setProgress(r)
                        : update({ ...r, status: "Continue" })
                    }
                  >
                    {r.status === "Saved"
                      ? "Start"
                      : r.status === "Continue"
                        ? "Update"
                        : "Resume"}
                    <ChevronRight size={15} />
                  </button>
                </div>
              );
            })}
            {rest.length > limit && (
              <button
                className="ex-text ex-more"
                onClick={() => setLimit(limit + pageSize)}
              >
                Show {Math.min(rest.length - limit, pageSize)} more
                <ChevronDown size={15} />
              </button>
            )}
            {!rest.length && (
              <p>
                {query || format
                  ? "No matching items. Try another search or format."
                  : "Nothing here yet."}
              </p>
            )}
          </RowMotion>
        </>
      )}
      <Presence>
        {pasted !== undefined && (
          <PasteShelf
            entries={entries}
            formats={Object.keys(media)}
            initialText={pasted}
            budget={store.shelfBudget}
            close={() => setPasted(undefined)}
            save={(rows) => {
              const after = [...rows, ...entries];
              write(after);
              setBatch({ before: entries, after, count: rows.length });
              reveal(rows[0].status);
              setPasted(undefined);
            }}
          />
        )}
      </Presence>
      <Presence>
        {progress && (
          <SavePlace
            entry={progress}
            close={() => setProgress(undefined)}
            save={update}
            edit={(entry) => {
              setProgress(undefined);
              setDraft(entry);
            }}
          />
        )}
      </Presence>
      <Presence>
        {planning && (
          <PlanShelf
            entry={planning}
            items={store.items}
            plan={store.onPlanShelf}
            link={store.onLinkShelf}
            close={() => setPlanning(undefined)}
          />
        )}
      </Presence>
      <Presence>
        {draft && (
          <EditReading
            entry={draft}
            save={update}
            close={() => setDraft(undefined)}
          />
        )}
      </Presence>
    </>
  );
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
type QuickMoney = { onMoneyAdded?: (message: string) => void };
function Money(store: ExtraStore & QuickMoney) {
  const [data, save] = useExtra(store, "money");
  const [editing, setEditing] = useState("");
  const [type, setType] = useState<Flow>("Expense");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [selected, select] = useState<string>();
  // Older live desks started with empty arrays. Keep any custom labels.
  const choices = data.labels[type].length
    ? data.labels[type]
    : defaultMoney.labels[type];
  const category = selected ?? choices[0];
  const [custom, setCustom] = useState("");
  const [date, setDate] = useState(TODAY);
  const [previous, setPrevious] = useState<{
    data: MoneyData;
    applied: MoneyData;
    message: string;
  }>();
  const amountInput = useRef<HTMLInputElement>(null);
  const field = type === "Income" ? "Source" : "Category";

  function reset() {
    setEditing("");
    setAmount("");
    setNote("");
    setDate(TODAY);
    setCustom("");
    select(undefined);
  }
  function edit(entry: Transaction) {
    setEditing(entry.id);
    setDate(entry.date);
    setAmount((entry.cents / 100).toFixed(2));
    setNote(entry.note ?? "");
    setType(entry.type);
    select(entry.label);
    setCustom("");
    amountInput.current?.focus();
  }
  const form = (
    <form
      className={store.onMoneyAdded ? "ex-form" : "ex-paper ex-form"}
      data-unsaved={
        !!(
          editing ||
          amount ||
          note ||
          custom ||
          selected != null ||
          date !== TODAY
        ) || undefined
      }
      onSubmit={(e) => {
        e.preventDefault();
        const name = category || custom.trim();
        const cents = Math.round(Number(amount) * 100);
        if (!name || cents <= 0 || !Number.isSafeInteger(cents)) return;
        const existing = choices.find(
          (l) => l.toLowerCase() === name.toLowerCase(),
        );
        const labels = {
          ...data.labels,
          [type]: existing ? choices : [...choices, name],
        };
        const entry = {
          id: editing || newId(),
          date,
          cents,
          type,
          label: existing || name,
          note: note.trim() || undefined,
        };
        const entries = editing
          ? data.entries.map((a) => (a.id === editing ? entry : a))
          : [entry, ...data.entries];
        const applied = { ...data, entries, labels };
        const message = type + (editing ? " updated" : " added");
        setPrevious({ data, applied, message });
        save(applied);
        reset();
        store.onMoneyAdded?.(message);
      }}
    >
      {!store.onMoneyAdded && (
        <h2 key={editing}>
          {editing ? "Edit transaction" : "New transaction"}
        </h2>
      )}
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
          autoFocus={!!store.onMoneyAdded}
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
      <label key={field} className="ex-changing">
        {field}
        <select value={category} onChange={(e) => select(e.target.value)}>
          {choices.map((k) => (
            <option key={k}>{k}</option>
          ))}
          {category && !choices.includes(category) && (
            <option>{category}</option>
          )}
          <option value="">+ New {field.toLowerCase()}</option>
        </select>
      </label>
      {!category && (
        <label className="ex-changing">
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
      <label>
        Note (optional)
        <input
          value={note}
          maxLength={240}
          placeholder={
            type === "Expense" ? "What was it for?" : "Where did it come from?"
          }
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <Save editing={!!editing} cancel={reset}>
        Add {type.toLowerCase()}
      </Save>
    </form>
  );
  if (store.onMoneyAdded) return form;
  return (
    <div className="ex-columns">
      {form}
      <RowMotion
        as="section"
        className="ex-paper ex-list"
        watch={[data.entries]}
        selector=".ex-row"
        resize
      >
        <div className="ex-between">
          <h2>Transactions</h2>
          <small>USD</small>
        </div>
        {previous?.applied === data && (
          <Feedback
            key={previous.message}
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
            <div
              key={entry.id}
              className="ex-row"
              data-editing={entry.id === editing}
            >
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
                  {entry.note && (
                    <small className="ex-note">{entry.note}</small>
                  )}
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
                  const applied = {
                    ...data,
                    entries: data.entries.filter((a) => a.id !== entry.id),
                  };
                  setPrevious({
                    data,
                    applied,
                    message: entry.type + " deleted",
                  });
                  save(applied);
                  if (editing === entry.id) reset();
                }}
              />
            </div>
          );
        })}
        {!data.entries.length && <p>No transactions yet.</p>}
      </RowMotion>
    </div>
  );
}

export function QuickLog(
  props: ExtraStore & Required<QuickMoney> & JournalData,
) {
  const [view, setView] = useExtra(props, "logView");
  return (
    <RowMotion className="ex-page ex-quick" watch={[view]} resize>
      <Switch
        choices={logViews}
        selected={view}
        change={setView}
        name="Log type"
      />
      {view === "Money" ? (
        <Money {...props} />
      ) : (
        <QuickEntry key={view} view={view} {...props} />
      )}
    </RowMotion>
  );
}

type Journal = { view: "Meals" | "Activity" };
type JournalData = Pick<LogActions, "log" | "logs" | "items">;

function QuickEntry(props: JournalData & Journal) {
  const [editing, edit] = useState<Activity>();
  return (
    <EntryForm
      key={editing?.id ?? "new"}
      {...props}
      editing={editing}
      edit={edit}
      cancel={editing ? () => edit(undefined) : undefined}
    />
  );
}

function canLink(item: Item) {
  return item.kind !== "routine" && item.google?.source !== "import";
}

const nutrients = [
  ["calories", "Calories", "kcal"],
  ["protein", "Protein (g)", "g protein"],
  ["carbs", "Carbs (g)", "g carbs"],
  ["fat", "Fat (g)", "g fat"],
] as const;
type Nutrition = Pick<Activity, (typeof nutrients)[number][0]>;
function nutrientSummary(values: Nutrition) {
  return nutrients
    .flatMap(([key, , unit]) =>
      values[key] == null ? [] : [values[key] + " " + unit],
    )
    .join(" · ");
}

function EntryForm({
  view,
  log,
  logs,
  items,
  edit,
  editing,
  cancel,
}: Journal &
  JournalData & {
    edit: (entry: Activity) => void;
    editing?: Activity;
    cancel?: () => void;
  }) {
  const isMeal = view === "Meals";
  const noun = isMeal ? "meal" : "activity";
  const [title, setTitle] = useState(editing?.title ?? "");
  const [date, setDate] = useState(editing?.date ?? TODAY);
  const [itemId, setItemId] = useState(editing?.itemId ?? "");
  const plans = useMemo(
    () =>
      items
        .filter((item) => item.date === date && canLink(item))
        .sort((a, b) => (a.start ?? 1440) - (b.start ?? 1440)),
    [items, date],
  );
  // A moved or archived block can still be unlinked when editing its log.
  const outsideDay = itemId && !plans.some((item) => item.id === itemId);
  const duplicate =
    itemId &&
    logs.find(
      (entry) =>
        entry.id !== editing?.id &&
        entry.itemId === itemId &&
        !!entry.meal === isMeal,
    );
  const [meal, setMeal] = useState(editing?.meal ?? "Meal");
  const [note, setNote] = useState(editing?.note ?? "");
  const [nutrition, setNutrition] = useState<Nutrition>({
    calories: editing?.calories,
    protein: editing?.protein,
    carbs: editing?.carbs,
    fat: editing?.fat,
  });
  const summary = nutrientSummary(nutrition);
  const [expanded, expand] = useState(!!summary);
  const fields = useRef<HTMLDivElement>(null);
  return (
    <form
      className={cancel ? "ex-paper ex-form" : "ex-form"}
      data-unsaved={
        !!(
          editing ||
          itemId ||
          title ||
          note ||
          summary ||
          date !== TODAY ||
          meal !== "Meal"
        ) || undefined
      }
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || duplicate) return;
        log({
          ...editing,
          id: editing?.id ?? newId(),
          itemId: itemId || undefined,
          title: title.trim(),
          date,
          meal: isMeal ? meal : undefined,
          note: note.trim() || undefined,
          ...(isMeal && nutrition),
        });
      }}
    >
      {cancel && (
        <h2>
          {editing ? "Edit " : "New "}
          {noun}
        </h2>
      )}
      <label>
        {isMeal ? "Meal" : "Activity"}
        <input
          autoFocus={!!editing || !cancel}
          required
          pattern=".*\S.*"
          maxLength={240}
          value={title}
          placeholder={isMeal ? "What did you eat?" : "What did you do?"}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className={isMeal ? "ex-grid" : undefined}>
        {isMeal && (
          <label>
            Meal type
            <select
              value={meal}
              onChange={(e) => setMeal(e.target.value as typeof meal)}
            >
              {meals.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        <DateField
          value={date}
          change={(next) => {
            setDate(next);
            setItemId("");
          }}
        />
      </div>
      {(plans.length > 0 || itemId) && (
        <label>
          Planner block (optional)
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">No link</option>
            {outsideDay && (
              <option value={itemId}>Original block · moved or removed</option>
            )}
            {plans.map((item) => (
              <option key={item.id} value={item.id}>
                {item.start == null ? "Anytime" : time(item.start)} ·{" "}
                {item.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Notes (optional)
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {isMeal && (
        <RowMotion className="ex-nutrition" watch={[expanded]} resize>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => {
              if (expanded) {
                const invalid =
                  fields.current?.querySelector<HTMLInputElement>(
                    "input:invalid",
                  );
                if (invalid) {
                  invalid.reportValidity();
                  return;
                }
              }
              expand(!expanded);
            }}
          >
            Nutrition (optional)
            <ChevronDown size={16} />
          </button>
          {expanded ? (
            <div ref={fields} className="ex-grid ex-changing">
              {nutrients.map(([key, name]) => (
                <label key={key}>
                  {name}
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max={key === "calories" ? 100000 : 10000}
                    step={0.1}
                    value={nutrition[key] ?? ""}
                    placeholder="—"
                    onChange={(e) =>
                      setNutrition({
                        ...nutrition,
                        [key]: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          ) : (
            summary && <small>{summary}</small>
          )}
        </RowMotion>
      )}
      {duplicate ? (
        <div role="status">
          <p>Already linked to “{duplicate.title}”.</p>
          <button
            className="ex-text"
            type="button"
            onClick={() => edit(duplicate)}
          >
            <Pencil size={14} /> Edit existing {noun}
          </button>
        </div>
      ) : (
        <Save editing={!!editing} cancel={() => cancel?.()}>
          Log {noun}
        </Save>
      )}
    </form>
  );
}

function JournalLog({
  view,
  items,
  logs,
  log,
  removeLog,
}: LogActions & Journal) {
  const [editing, setEditing] = useState<Activity>();
  const [revision, setRevision] = useState(0);
  const isMeal = view === "Meals";
  const Icon = isMeal ? Utensils : Footprints;
  const entries = logs.filter((l) => !!l.meal === isMeal).sort(dayOrder);
  const planTitles = useMemo(
    () => new Map(items.filter(canLink).map((item) => [item.id, item.title])),
    [items],
  );
  function reset() {
    setEditing(undefined);
    setRevision((n) => n + 1);
  }
  return (
    <div className="ex-columns">
      <EntryForm
        key={editing?.id || revision}
        view={view}
        items={items}
        logs={logs}
        edit={setEditing}
        editing={editing}
        cancel={reset}
        log={(entry) => {
          log(entry);
          reset();
        }}
      />
      <RowMotion
        as="section"
        className="ex-paper ex-list"
        watch={[logs]}
        selector=".ex-row"
        resize
      >
        <div className="ex-between">
          <h2>Recent {view.toLowerCase()}</h2>
        </div>
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="ex-row"
            data-editing={entry.id === editing?.id}
          >
            <button className="ex-select" onClick={() => setEditing(entry)}>
              <span
                className={"ex-round " + (isMeal ? "ex-tone1" : "ex-tone2")}
              >
                <Icon size={18} />
              </span>
              <span>
                <b>
                  {entry.title}
                  {entry.companion && " + " + entry.companion}
                </b>
                <small>
                  {dayName(entry.date)}
                  {entry.meal && entry.meal !== "Meal" && " · " + entry.meal}
                  {entry.start != null && " · " + time(entry.start)}
                  {entry.minutes != null && " · " + duration(entry.minutes)}
                </small>
                {isMeal && nutrientSummary(entry) && (
                  <small>{nutrientSummary(entry)}</small>
                )}
                {entry.itemId && planTitles.has(entry.itemId) && (
                  <small>Planned · {planTitles.get(entry.itemId)}</small>
                )}
                {entry.note && <small className="ex-note">{entry.note}</small>}
              </span>
            </button>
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
        {!entries.length && <p>No {view.toLowerCase()} yet.</p>}
      </RowMotion>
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
          choices={logViews}
          selected={view}
          change={setView}
          name="Log type"
        />
      </Heading>
      {view === "Money" ? (
        <Money {...props} />
      ) : (
        <JournalLog key={view} view={view} {...props} />
      )}
    </>
  );
}

function Followers({
  live,
  history,
  save,
}: {
  live: boolean;
  history: ExtrasData["snapshots"];
  save: (next: ExtrasData["snapshots"]) => void;
}) {
  const recent = history.slice(-5);
  const latest = recent.at(-1);
  const [count, setCount] = useState("");
  const [notice, setNotice] = useState(false);
  const ceiling = Math.max(1, ...recent.map((s) => s.count));
  return (
    <section className="ex-paper ex-stats">
      <h2>X followers</h2>
      <p>
        {live
          ? latest
            ? "Most recent counts"
            : "Enter today’s count to start a history."
          : "Manual snapshots · Sample data"}
      </p>
      {latest && (
        <div className="ex-bars">
          {recent.map((s) => (
            <div key={s.date}>
              <b key={s.count}>{s.count.toLocaleString("en-US")}</b>
              <span style={{ height: (s.count / ceiling) * 110 }} />
              <small>{shortDate(s.date)}</small>
            </div>
          ))}
        </div>
      )}
      <form
        className="ex-capture"
        data-unsaved={!!count || undefined}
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
  const [money] = useExtra(props, "money");
  const [shelf] = useExtra(props, "shelf");
  const [snapshots, saveSnapshots] = useExtra(props, "snapshots");
  const [goals, saveGoals] = useExtra(props, "goals");
  return (
    <>
      <Heading title="Insights" />
      <PlannerInsights
        items={props.items}
        weeklyGoals={props.weeklyGoals}
        categories={props.categories}
        logs={props.logs}
        money={money}
        shelf={shelf}
        snapshots={snapshots}
        goals={goals}
        saveGoals={saveGoals}
      >
        <Followers live={props.live} history={snapshots} save={saveSnapshots} />
      </PlannerInsights>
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
