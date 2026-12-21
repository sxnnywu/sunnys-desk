"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarPlus, Check, Link2, Unlink, X } from "lucide-react";
import type { Reading } from "../lib/extrasData";
import { label, time, TODAY, type Item } from "../lib/planner";
import { previewShelfImport } from "../lib/shelf";

// The card's progress action edits just the bookmark. Opening its title
// still exposes the complete record, including notes and status.
export function SavePlace({
  entry,
  close,
  save,
  edit,
}: {
  entry: Reading;
  close: () => void;
  save: (next: Reading) => void;
  edit: (next: Reading) => void;
}) {
  const [resume, setResume] = useState(entry.resume ?? "");
  const [episode, setEpisode] = useState(entry.episode ?? "");
  const next = {
    ...entry,
    resume: resume.trim() || undefined,
    episode: episode.trim() || undefined,
  };
  const audio = entry.kind === "Podcast" || entry.kind === "Video";
  return (
    <ShelfDialog name="Save your place" close={close}>
      <b className="ex-wrap">{entry.title}</b>
      <form
        className="ex-form"
        onSubmit={(e) => {
          e.preventDefault();
          save(next);
        }}
      >
        {(audio || entry.episode) && (
          <label>
            Episode
            <input
              value={episode}
              maxLength={160}
              placeholder="Name or number"
              onChange={(e) => setEpisode(e.target.value)}
            />
          </label>
        )}
        <label>
          Where to pick up
          <input
            value={resume}
            maxLength={240}
            placeholder={
              audio
                ? "Timestamp, e.g. 12:40"
                : entry.kind === "Book"
                  ? "Page or chapter"
                  : "Next step"
            }
            onChange={(e) => setResume(e.target.value)}
          />
        </label>
        <div className="ex-save">
          <button type="button" className="ex-ghost" onClick={() => edit(next)}>
            All details
          </button>
          <button className="ex-btn" type="submit">
            Save place
          </button>
        </div>
      </form>
    </ShelfDialog>
  );
}

function ShelfDialog({
  name,
  close,
  children,
}: {
  name: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="ex-dialog ex-library-dialog"
      ref={dialog}
      onCancel={close}
      aria-label={name}
    >
      <div className="ex-form" data-unsaved="true">
        <div className="ex-between">
          <h2>{name}</h2>
          <button
            type="button"
            className="ex-close"
            aria-label="Close"
            onClick={close}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type BatchProps = {
  entries: Reading[];
  formats: string[];
  initialText: string;
  budget?: number;
  save: (rows: Reading[]) => void;
  close: () => void;
};

export function PasteShelf({
  entries,
  formats,
  initialText,
  budget,
  save,
  close,
}: BatchProps) {
  const [text, setText] = useState(initialText);
  const [kind, setKind] = useState<Reading["kind"]>("Book");
  const [status, setStatus] = useState<"Saved" | "Continue">("Saved");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const rows = useMemo(
    () => previewShelfImport(text, entries, kind, status),
    [text, entries, kind, status],
  );
  const additions = rows.flatMap((r) => (r.item ? [r.item] : []));
  const skipped = rows.length - additions.length;
  // Include generated IDs and leave room for the desk version and any
  // default collections added on the first save.
  const tooLarge =
    budget !== undefined &&
    new TextEncoder().encode(JSON.stringify(additions)).length +
      additions.length * 46 +
      1024 >
      budget;
  return (
    <ShelfDialog name="Paste a list" close={close}>
      <p>
        One title or link per line. From a spreadsheet, paste up to three
        columns in order — title, creator, link.
      </p>
      <div className="ex-grid">
        <label>
          Format
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Reading["kind"])}
          >
            {formats.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="Saved">Saved for later</option>
            <option value="Continue">In progress</option>
          </select>
        </label>
      </div>
      <label>
        Titles or links
        <textarea
          rows={5}
          placeholder={
            kind === "Podcast"
              ? "A history of sound\nThe weekly interview"
              : "The secret garden\nLittle women"
          }
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setErrorsOnly(false);
          }}
        />
      </label>
      {rows.length > 0 && (
        <>
          <div className="ex-between">
            <b role="status">
              {additions.length} ready · {skipped} skipped
            </b>
            {skipped > 0 && (
              <button
                className="ex-text"
                aria-pressed={errorsOnly}
                onClick={() => setErrorsOnly(!errorsOnly)}
              >
                {errorsOnly ? "Show all" : "Review skipped"}
              </button>
            )}
          </div>
          {rows.length > 500 ? (
            <p role="alert">
              Paste up to 500 rows at a time. Your list is still above.
            </p>
          ) : (
            <>
              <ol aria-label="Import preview" className="ex-preview-list">
                {rows
                  .filter((r) => !(errorsOnly && skipped) || r.issue)
                  .map((r) => (
                    <li
                      key={r.line}
                      value={r.line}
                      className={r.issue ? "ex-skipped" : ""}
                    >
                      <span>
                        {r.name}
                        {r.item?.creator && " · " + r.item.creator}
                      </span>
                      {r.issue ? (
                        <small>{r.issue}</small>
                      ) : (
                        <Check size={15} aria-label="Ready" />
                      )}
                    </li>
                  ))}
              </ol>
              {tooLarge && (
                <p role="alert">
                  These items exceed the available space in your desk. Try a
                  smaller list.
                </p>
              )}
            </>
          )}
        </>
      )}
      <div className="ex-save">
        <button className="ex-ghost" onClick={close}>
          Cancel
        </button>
        <button
          className="ex-btn"
          disabled={!additions.length || rows.length > 500 || tooLarge}
          onClick={() =>
            save(
              additions.map((item) => ({ ...item, id: crypto.randomUUID() })),
            )
          }
        >
          Add {additions.length || ""}{" "}
          {additions.length === 1 ? "item" : "items"}
        </button>
      </div>
    </ShelfDialog>
  );
}

type LinkProps = {
  entry: Reading;
  items: Item[];
  plan?: (reading: Reading) => void;
  link?: (item: Item, reading?: Reading) => void;
  close: () => void;
};
const when = (item: Item) =>
  (item.date === TODAY
    ? "Today"
    : label(item.date, {
        weekday: "short",
        month: "short",
        day: "numeric",
        ...(item.date.slice(0, 4) !== TODAY.slice(0, 4) && { year: "numeric" }),
      })) + (item.start !== null ? " · " + time(item.start) : "");

export function PlanShelf({ entry, items, plan, link, close }: LinkProps) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const linked = items.filter((i) => i.shelfId === entry.id);
  const choices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter(
        (i) =>
          i.kind !== "routine" &&
          i.google?.source !== "import" &&
          !i.shelfId &&
          (q
            ? [i.title, i.category, i.date, when(i)]
                .join(" ")
                .toLowerCase()
                .includes(q)
            : i.date >= TODAY && !i.completed),
      )
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || (a.start ?? 1440) - (b.start ?? 1440),
      );
  }, [items, query]);
  const row = (item: Item, remove: boolean) => (
    <li key={item.id}>
      <span>
        <b>{item.title}</b>
        <small>
          {when(item)}
          {!remove && item.companion && " · " + item.companion}
        </small>
      </span>
      <button
        className="ex-text"
        aria-label={(remove ? "Unlink " : "Link ") + item.title}
        onClick={() => {
          link?.(item, remove ? undefined : entry);
          close();
        }}
      >
        {remove ? (
          <>
            <Unlink size={15} />
            Unlink
          </>
        ) : (
          <>
            <Link2 size={15} />
            Link
          </>
        )}
      </button>
    </li>
  );
  return (
    <ShelfDialog name="Plan from shelf" close={close}>
      <b className="ex-wrap">{entry.title}</b>
      {plan && (
        <button
          className="ex-btn"
          onClick={() => {
            close();
            plan(entry);
          }}
        >
          <CalendarPlus size={16} />
          Plan a new session
        </button>
      )}
      {link && (
        <>
          {!!linked.length && (
            <>
              <small>Linked plans</small>
              <ul className="ex-preview-list">
                {linked.map((i) => row(i, true))}
              </ul>
            </>
          )}
          <p>
            Link to an existing plan to share its time. A walk with a podcast
            still counts as one block.
          </p>
          <label>
            Find a plan
            <input
              type="search"
              placeholder="Search all dates and titles"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(20);
              }}
            />
          </label>
          {choices.length ? (
            <ul className="ex-preview-list" aria-label="Available plans">
              {choices.slice(0, limit).map((i) => row(i, false))}
              {choices.length > limit && (
                <li>
                  <button
                    className="ex-text"
                    onClick={() => setLimit(limit + 20)}
                  >
                    Show more
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <p>No matching plans. Try a title, category or date.</p>
          )}
        </>
      )}
    </ShelfDialog>
  );
}
