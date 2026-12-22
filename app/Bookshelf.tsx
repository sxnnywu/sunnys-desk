"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  History,
  NotebookPen,
  PencilLine,
  Plus,
  Search,
  X,
} from "lucide-react";
import { searchShelf, type Patch, type Reading } from "../lib/shelf";
import { BookCoverPicker, BookJacket } from "./BookJacket";
import { BookPlaceholder } from "./BookPlaceholder";
import "./bookshelf.css";

type Props = {
  books: Reading[];
  add: (title: string) => boolean;
  update: (item: Reading, patch: Patch) => boolean;
  edit: (item: Reading, focusNotes?: boolean) => void;
};

const headings = {
  current: "Currently reading",
  queue: "Up next",
  tbr: "To be read",
};
type Rail = keyof typeof headings;
type Browser = "search" | "queue" | "tbr" | "finished";
type Selection = { id: string; notes: boolean };

function BookStack() {
  return (
    <svg
      className="bs-stack"
      viewBox="0 0 70 60"
      stroke="#4c4238"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden
    >
      <path d="M3 52q32 2 61 0" strokeWidth="1.35" />
      <path d="M8 41h46q5 5 0 11H8q-7-6 0-11Z" fill="#c5dcbe" />
      <path d="M54 44H14q-3 2 0 5h40" fill="#fffdf3" strokeWidth="1.15" />
      <path d="M12 31h43q9 4 2 10H12q3-5 0-10" fill="#cbb4ec" />
      <path d="M14 34h37q4 2 0 4H14" fill="#fffcf5" strokeWidth="1.1" />
      <path d="m41 36 1 10 3-3 4 2-1-9Z" fill="#e68766" strokeWidth="1.2" />
      <g transform="translate(0 1) rotate(-11 43 31)">
        <path d="M9 13h40q-4 6 0 11H9q-9-6 0-11Z" fill="#ffcf75" />
        <path d="M47 16H13q-4 2 0 5h34" fill="#fff9ed" strokeWidth="1.1" />
      </g>
      <path
        d="M53 10v9m-4-4 8-1m-35-3-3-5m11 4 1-5m24 18 5-2"
        strokeWidth="1.45"
      />
    </svg>
  );
}

// Share one observer across a dialog, including later pages and search results.
// Native image lazy loading alone can fetch several screens past the viewport.
export function createGridObserver() {
  let observer: IntersectionObserver;
  const pending = new Map<Element, () => void>();
  return (button: Element, load: () => void) => {
    if (typeof IntersectionObserver === "undefined") {
      load();
      return;
    }
    observer ??= new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          if (isIntersecting) pending.get(target)?.();
      },
      { root: button.closest("dialog"), rootMargin: "150px 0px" },
    );
    pending.set(button, load);
    observer.observe(button);
    return () => {
      observer.unobserve(button);
      pending.delete(button);
    };
  };
}

function Volume({
  item,
  open,
  observe,
  children,
}: {
  item: Reading;
  open: () => void;
  observe?: ReturnType<typeof createGridObserver>;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(!observe);
  useEffect(() => {
    if (observe && !ready) return observe(ref.current!, () => setReady(true));
  }, [observe, ready]);
  return (
    <button
      ref={ref}
      className="bs-volume"
      aria-label={item.title}
      title={item.title}
      onClick={open}
    >
      {ready ? (
        <BookJacket item={item} />
      ) : (
        <span className="bj-jacket" aria-hidden="true">
          <BookPlaceholder title={item.title} />
        </span>
      )}
      {children}
    </button>
  );
}

function BookRail({
  rail,
  items,
  anchor,
  select,
  turn,
  browse,
  finish,
  add,
}: {
  rail: Rail;
  items: Reading[];
  anchor?: string;
  select: (id: string, notes?: boolean) => void;
  turn: (id: string) => void;
  browse: (view: Browser) => void;
  finish: (item: Reading) => void;
  add: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // Begin with only the four shared slots. A warm index can start downloads
  // before we measure the actual desk width, including the phone preview.
  const [columns, setColumns] = useState(4);
  useLayoutEffect(() => {
    if (rail !== "tbr") return;
    const desk = strip.current!.closest(".desk") ?? document.documentElement;
    // The app's phone preview can have a different width than the viewport.
    const resize = () => setColumns(desk.clientWidth <= 760 ? 4 : 7);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(desk);
    return () => observer.disconnect();
  }, [rail]);

  const current = rail === "current";
  const size = current ? 1 : rail === "queue" ? 3 : columns;
  const pages = Math.ceil(items.length / size);
  // Anchor pages to an item so additions at the front don't disturb a reader.
  const page = Math.max(
    0,
    Math.floor(items.findIndex((x) => x.id === anchor) / size),
  );
  const visible = items.slice(page * size, (page + 1) * size);
  function move(delta: number) {
    if (pages < 2) return;
    turn(items[((page + delta + pages) % pages) * size].id);
  }
  const touch = useRef<{ x: number; y: number } | null>(null);
  const title = headings[rail];
  const reading = visible[0];
  const thought = reading?.notes?.trim().split("\n").at(-1)?.trim();
  return (
    <section className={"bs-" + rail} aria-label={title}>
      <div className="bs-line">
        <h2>{title}</h2>
        {!current && <span className="bs-count">{items.length}</span>}
        <span className="bs-spacer" />
        {!current && items.length > 0 && (
          <button
            className="bs-quiet"
            aria-label={"See all · " + title}
            onClick={() => browse(rail)}
          >
            See all <ArrowUpRight size={15} />
          </button>
        )}
        {pages > 1 && (
          <div className="bs-pager">
            <span
              className={current ? undefined : "sr-only"}
              aria-live="polite"
            >
              {page + 1} / {pages}
            </span>
            <button aria-label={"Previous · " + title} onClick={() => move(-1)}>
              <ChevronLeft size={16} />
            </button>
            <button aria-label={"Next · " + title} onClick={() => move(1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <div
        ref={strip}
        className="bs-strip"
        onTouchStart={({ touches }) => {
          touch.current =
            touches.length === 1
              ? { x: touches[0].clientX, y: touches[0].clientY }
              : null;
        }}
        onTouchCancel={() => {
          touch.current = null;
        }}
        onTouchEnd={({ changedTouches }) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = changedTouches[0].clientX - start.x;
          const dy = changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > Math.max(38, 1.3 * Math.abs(dy)))
            move(dx < 0 ? 1 : -1);
        }}
      >
        {!visible.length && (
          <button
            className="bs-empty"
            onClick={rail === "tbr" ? add : () => browse("search")}
          >
            {current
              ? "Pick a book to start"
              : rail === "queue"
                ? "Choose what to read next"
                : "Add a book to your TBR"}
            <ArrowUpRight size={17} />
          </button>
        )}
        {visible.map((item, i) => (
          <Volume key={item.id} item={item} open={() => select(item.id)}>
            {current && <span className="bs-ribbon" />}
            {rail === "queue" && (
              <span className="bs-index">{page * size + i + 1}</span>
            )}
          </Volume>
        ))}
        {current && reading && (
          <div className="bs-note">
            <div className="bs-byline">
              <NotebookPen size={15} />
              {thought ? "From your notes" : "Reading now"}
            </div>
            <p>{thought ? "“" + thought + "”" : reading.title}</p>
            <div className="bs-note-actions">
              <button onClick={() => select(reading.id, true)}>
                <PencilLine size={15} />
                Add note
              </button>
              <button onClick={() => finish(reading)}>
                <Check size={15} />
                Finish
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function BookDialog({
  title,
  children,
  dirty = false,
  wide = false,
  close,
}: {
  title: string;
  children: ReactNode;
  dirty?: boolean;
  wide?: boolean;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    node.querySelector<HTMLElement>("[data-focus]")?.focus();
    return () => node.close();
  }, []);
  function cancel() {
    if (dirty) setConfirm(!confirm);
    else close();
  }
  return (
    <dialog
      className="ex-dialog bs-dialog"
      ref={ref}
      aria-label={title}
      data-wide={wide}
      data-unsaved={dirty}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      {confirm && (
        <div>
          <h3>Discard your edits?</h3>
          <div className="bs-actions">
            <button className="ex-ghost" autoFocus onClick={cancel}>
              Keep editing
            </button>
            <button className="ex-btn" onClick={close}>
              Discard edits
            </button>
          </div>
        </div>
      )}
      <div hidden={confirm}>
        <div className="bs-dialog-head">
          <h3>{title}</h3>
          <button className="ex-close" aria-label="Close" onClick={cancel}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function AddBook({ add, close }: Pick<Props, "add"> & { close: () => void }) {
  const [value, setValue] = useState("");
  const [failed, retry] = useState(false);
  return (
    <BookDialog title="Add a book" dirty={!!value.trim()} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return;
          if (add(value.trim())) close();
          else retry(true);
        }}
      >
        <label>
          Book title
          <input
            data-focus
            required
            maxLength={240}
            autoComplete="off"
            placeholder="Type a title"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              retry(false);
            }}
          />
        </label>
        {failed && (
          <p role="alert">Couldn’t save this title. Check it and try again.</p>
        )}
        <button type="submit" className="ex-btn" disabled={!value.trim()}>
          Add to TBR <CornerDownLeft size={17} />
        </button>
      </form>
    </BookDialog>
  );
}

function BrowseBooks({
  view,
  items,
  select,
  close,
}: {
  view: Browser;
  items: Reading[];
  select: (id: string) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(35);
  const observe = useMemo(createGridObserver, []);
  const results = useMemo(
    () =>
      view === "search" ? searchShelf(items, { status: "All", query }) : items,
    [items, view, query],
  );
  return (
    <BookDialog
      title={
        view === "search"
          ? "Find a book"
          : view === "finished"
            ? "Finished books"
            : headings[view]
      }
      close={close}
      wide
    >
      {view === "search" && (
        <input
          data-focus
          type="search"
          maxLength={240}
          aria-label="Search titles and notes"
          placeholder="Search titles and notes"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(35);
          }}
        />
      )}
      {results.length === 0 && <p>No matching books.</p>}
      <div className="bs-grid">
        {results.slice(0, limit).map((item) => (
          <Volume
            key={item.id}
            item={item}
            open={() => select(item.id)}
            observe={observe}
          >
            {view === "search" && (
              <span className="bs-status">{item.status}</span>
            )}
          </Volume>
        ))}
      </div>
      {results.length > limit && (
        <button className="ex-ghost" onClick={() => setLimit(limit + 35)}>
          Show {Math.min(results.length - limit, 35)} more
        </button>
      )}
    </BookDialog>
  );
}

const moves = {
  Finished: "Finish",
  "Up next": "Add to Up next",
  "In progress": "Start reading",
  Saved: "Move to TBR",
};
function BookDetails({
  item,
  queue,
  focusNotes,
  close,
  edit,
  update,
}: {
  item: Reading;
  queue: Reading[];
  focusNotes: boolean;
  close: () => void;
} & Pick<Props, "edit" | "update">) {
  const [draft, setDraft] = useState<string>();
  const [appendLine, setAppendLine] = useState(focusNotes);
  const [failed, setFailed] = useState(false);
  const notes = useRef<HTMLTextAreaElement>(null);
  const original = item.notes ?? "";
  const initial =
    focusNotes &&
    original &&
    original.length < 50_000 &&
    !original.endsWith("\n")
      ? original + "\n"
      : original;
  const dirty = draft !== undefined;
  useEffect(() => {
    if (focusNotes && notes.current) {
      const field = notes.current;
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollTop = field.scrollHeight;
    }
  }, [focusNotes]);
  const destinations: Array<keyof typeof moves> =
    item.status === "In progress"
      ? ["Finished", "Up next", "Saved"]
      : item.status === "Up next"
        ? ["In progress", "Saved", "Finished"]
        : item.status === "Saved"
          ? ["Up next", "In progress", "Finished"]
          : ["In progress", "Saved", "Up next"];
  const pos = queue.findIndex((r) => r.id === item.id);
  function submit(patch: Patch) {
    if (dirty) patch.notes = draft?.trim() ? draft : null;
    if (!update(item, patch)) setFailed(true);
    else if (patch.queuePosition) {
      setDraft(undefined);
      setFailed(false);
    } else close();
  }
  return (
    <BookDialog title={item.title} dirty={dirty} close={close}>
      <div className="bs-hint">
        {item.status}
        {pos >= 0 && " · " + (pos + 1) + " of " + queue.length}
      </div>
      <div className="bs-actions">
        {destinations.map((status, i) => (
          <button
            key={status}
            className={i === 0 ? "ex-btn" : "ex-ghost"}
            onClick={() => submit({ status })}
          >
            {moves[status]}
          </button>
        ))}
      </div>
      {pos >= 0 && queue.length > 1 && (
        <div className="bs-actions">
          {/* The queue includes other media, so move to the neighbouring book’s actual global position. */}
          {pos > 0 && (
            <button
              className="bs-quiet"
              onClick={() =>
                submit({ queuePosition: queue[pos - 1].queuePosition })
              }
            >
              <ArrowLeft size={16} />
              Earlier
            </button>
          )}
          {pos + 1 < queue.length && (
            <button
              className="bs-quiet"
              onClick={() =>
                submit({ queuePosition: queue[pos + 1].queuePosition })
              }
            >
              Later
              <ArrowRight size={16} />
            </button>
          )}
        </div>
      )}
      <label>
        My notes
        <textarea
          ref={notes}
          data-focus={focusNotes || undefined}
          maxLength={50_000}
          placeholder="What stayed with you?"
          value={draft ?? (appendLine ? initial : original)}
          onChange={(e) => {
            const value = e.target.value;
            // Allow deleting the extra line without keeping a stale copy of the note.
            setAppendLine(value === initial);
            setDraft(
              value === original || value === initial ? undefined : value,
            );
          }}
        />
      </label>
      {failed && (
        <p role="alert">
          Couldn’t save this change. Your edits are still here.
        </p>
      )}
      <div className="bs-actions">
        <button
          className="ex-ghost"
          disabled={!dirty}
          onClick={() => submit({})}
        >
          Save note
        </button>
        <button
          className="bs-quiet"
          disabled={dirty}
          onClick={() => edit(item)}
        >
          Edit details
          <ArrowUpRight size={15} />
        </button>
      </div>
      <BookCoverPicker item={item} />
    </BookDialog>
  );
}

export function Bookshelf({ books, add, update, edit }: Props) {
  const [adding, setAdding] = useState(false);
  const [browser, browse] = useState<Browser>();
  const [selection, setSelection] = useState<Selection>();
  const [anchors, setAnchors] = useState<Partial<Record<Rail, string>>>({});
  const rows = useMemo(
    () => ({
      current: searchShelf(books, { view: "Continue", status: "In progress" }),
      queue: searchShelf(books, { view: "Up next" }),
      tbr: searchShelf(books, { status: "Saved" }),
      finished: searchShelf(books, { status: "Finished", sort: "finishedOn" }),
    }),
    [books],
  );
  const selected = selection && books.find((b) => b.id === selection.id);
  function select(id: string, notes = false) {
    setSelection({ id, notes });
  }
  function rail(key: Rail) {
    return (
      <BookRail
        rail={key}
        items={rows[key]}
        anchor={anchors[key]}
        select={select}
        turn={(id) => setAnchors({ ...anchors, [key]: id })}
        browse={browse}
        finish={(item) => update(item, { status: "Finished" })}
        add={() => setAdding(true)}
      />
    );
  }
  return (
    <div className="bookcase">
      <div className="bs-bar">
        <h1>Books</h1>
        <BookStack />
        <span className="bs-spacer" />
        <button
          className="bs-exit bs-quiet"
          aria-label="Finished books"
          title="Finished books"
          onClick={() => browse("finished")}
        >
          <History size={17} />
          <span>Finished</span>
        </button>
        <button
          className="bs-search"
          aria-label="Search books"
          onClick={() => browse("search")}
        >
          <Search size={17} />
          <span>Search books</span>
        </button>
        <button className="bs-add" onClick={() => setAdding(true)}>
          <Plus size={17} />
          Add book
        </button>
      </div>
      <div className="bs-pair">
        {rail("current")}
        {rail("queue")}
      </div>
      {rail("tbr")}
      {adding && (
        <AddBook
          close={() => setAdding(false)}
          add={(title) => {
            if (!add(title)) return false;
            setAnchors({ ...anchors, tbr: undefined });
            return true;
          }}
        />
      )}
      {browser && (
        <BrowseBooks
          view={browser}
          items={browser === "search" ? books : rows[browser]}
          close={() => browse(undefined)}
          select={select}
        />
      )}
      {selected && (
        <BookDetails
          key={selected.id}
          item={selected}
          queue={rows.queue}
          focusNotes={!!selection?.notes}
          close={() => setSelection(undefined)}
          edit={(item) => {
            setSelection(undefined);
            browse(undefined);
            edit(item);
          }}
          update={(item, patch) => {
            if (!update(item, patch)) return false;
            const target =
              patch.status === "In progress"
                ? "current"
                : patch.status === "Saved"
                  ? "tbr"
                  : patch.status === "Up next" || patch.queuePosition
                    ? "queue"
                    : undefined;
            if (target) setAnchors({ ...anchors, [target]: item.id });
            if (patch.status) browse(undefined);
            return true;
          }}
        />
      )}
    </div>
  );
}
