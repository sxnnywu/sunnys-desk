"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CalendarPlus, Check, Link2, Unlink, X } from "lucide-react";
import type { Reading } from "../lib/extrasData";
import { label, time, TODAY, type Item } from "../lib/planner";
import { categories, shelfStatuses, type CreateInput } from "../lib/shelf";
import { previewShelfImport } from "../lib/shelfImport";

export function ShelfDialog({
  name,
  close,
  editing = true,
  children,
}: {
  name: string;
  close: () => void;
  editing?: boolean;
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
      <div className="ex-form" data-unsaved={editing}>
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
  initialText: string;
  budget?: number;
  save: (rows: CreateInput[]) => void;
  close: () => void;
};

export function PasteShelf({
  entries,
  initialText,
  budget,
  save,
  close,
}: BatchProps) {
  const [text, setText] = useState(initialText);
  const [category, setCategory] = useState<Reading["category"]>();
  const [error, fail] = useState("");
  const [status, setStatus] = useState<Reading["status"]>("Saved");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const rows = useMemo(
    () => previewShelfImport(text, entries, category, status),
    [text, entries, category, status],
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
        columns in order — title, details, link.
      </p>
      <div className="ex-grid">
        <label>
          Category
          <select
            value={category ?? ""}
            onChange={(e) => {
              const next = (e.target.value || undefined) as Reading["category"];
              setCategory(next);
              if (!shelfStatuses(next).includes(status)) setStatus("Saved");
            }}
          >
            <option value="">No category</option>
            {categories.map((k) => (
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
            {shelfStatuses(category).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Titles or links
        <textarea
          rows={5}
          placeholder={
            category === "Podcasts"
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
                      <span>{r.name}</span>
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
      {error && <p role="alert">{error}</p>}
      <div className="ex-save">
        <button className="ex-ghost" onClick={close}>
          Cancel
        </button>
        <button
          className="ex-btn"
          disabled={!additions.length || rows.length > 500 || tooLarge}
          onClick={() => {
            try {
              save(additions);
            } catch (error) {
              fail((error as Error).message);
            }
          }}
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
