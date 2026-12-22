"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CalendarPlus,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  Film,
  GraduationCap,
  GripVertical,
  Headphones,
  Library,
  Lightbulb,
  ListOrdered,
  Newspaper,
  Play,
  Plus,
  NotebookPen,
  Rabbit,
  Search as SearchIcon,
  SlidersHorizontal,
  Star,
  Tags,
  Undo2,
  Video,
  X,
} from "lucide-react";
import { TODAY, label, type Item } from "../lib/planner";
import {
  cleanTag,
  collections,
  createReading,
  createSchema,
  deleteReading,
  flags,
  hasNotes,
  isShelfTopic,
  manageTag,
  safeShelfUrl,
  searchShelf,
  shelfSection,
  shelfStatuses,
  updateReading,
  type CreateInput,
  type Patch,
  type Reading,
  type Search,
  type ShelfState,
} from "../lib/shelf";
import { capture } from "../lib/shelfImport";
import { useShelf, type ExtraStore } from "./useShelf";
import { PasteShelf, PlanShelf } from "./ShelfDialogs";
import {
  Description,
  FlagIcon,
  flagLabels,
  ShelfEditor,
  shelfStatusLabel,
} from "./ShelfEditor";
import { LibraryTools, ManageCollections } from "./ShelfControls";
import { Bookshelf } from "./Bookshelf";
import { BookCovers } from "./BookJacket";
import { ShelfBrowse, ShelfNavigation, type ShelfSection } from "./ShelfBrowse";
import "./shelf.css";

type Props = ExtraStore & {
  items: Item[];
  openShelfId?: string;
  onShelfOpened?: () => void;
  onPlanShelf?: (item: Reading) => void;
  onLinkShelf?: (item: Item, reading?: Reading) => void;
  shelfBudget?: number;
};
const views = ["Continue", "Up next", "Library"] as const;
type View = (typeof views)[number];
const symbols = { Continue: BookOpen, "Up next": ListOrdered, Library };
const media = {
  Books: BookOpen,
  Articles: Newspaper,
  Podcasts: Headphones,
  Videos: Video,
  "Film & TV": Film,
  Courses: GraduationCap,
  Resources: Library,
  Ideas: Lightbulb,
  "Journal prompts": NotebookPen,
  "Rabbit holes": Rabbit,
};
type Editor = { entry?: Reading; initial: CreateInput; focusNotes?: boolean };
const size = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

export function Shelf(store: Props) {
  const [shelf, save, shelfTags, storageError] = useShelf(store);
  const books = useMemo(
    () => shelf.filter((b) => b.category === "Books"),
    [shelf],
  );
  const [section, setSection] = useState<ShelfSection | "All media">(() => {
    if (books.length) return "Books";
    const first = shelf.find(
      (item) => item.category && item.status !== "Archived",
    );
    return first ? shelfSection(first.category) : "All media";
  });
  // Undefined is format browsing. The empty string is the untagged group.
  const [topic, setTopic] = useState<string>();
  const library = section === "All media" && topic === undefined;
  const [view, setView] = useState<View>("Library");
  const [query, setQuery] = useState<Search>({});
  const [limit, setLimit] = useState(30);
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const [error, fail] = useState("");
  const [editor, edit] = useState<Editor>();
  const [plan, setPlan] = useState<Reading>();
  const [dialog, setDialog] = useState<"paste" | "tags">();
  const [undo, remember] = useState<{
    before: ShelfState;
    after: ShelfState;
    message: string;
  }>();
  useEffect(() => {
    if (library || !undo) return;
    const timer = window.setTimeout(() => remember(undefined), 6500);
    return () => window.clearTimeout(timer);
  }, [undo, library]);
  const state = useMemo(() => ({ shelf, shelfTags }), [shelf, shelfTags]);
  const groups = useMemo(() => collections(state), [state]);
  const topics = useMemo(
    () => groups.filter((g) => isShelfTopic(g.name)),
    [groups],
  );
  const activeTopic =
    topic && !topics.some((g) => g.name === topic)
      ? (topics[0]?.name ?? "")
      : topic;
  // A tag can disappear in a merge or rename on another device.
  useEffect(() => {
    if (!query.tags?.length) return;
    const tags = query.tags.filter((name) =>
      groups.some((g) => g.name === name),
    );
    if (tags.length !== query.tags.length)
      setQuery((prev) => ({ ...prev, tags }));
  }, [groups, query.tags]);
  const linked = useMemo(
    () => new Set(store.items.map((i) => i.shelfId)),
    [store.items],
  );
  const matches = useMemo(
    () => searchShelf(shelf, view === "Library" ? query : { view }),
    [shelf, view, query],
  );
  const rows =
    view === "Continue"
      ? matches.filter((r) => r.status === "In progress")
      : view === "Library"
        ? matches.slice(0, limit)
        : matches;
  const paused =
    view === "Continue" ? matches.filter((r) => r.status === "Paused") : [];
  const { openShelfId, onShelfOpened } = store;
  useEffect(() => {
    // Start typing immediately on desktop without opening a phone keyboard.
    if (window.matchMedia("(pointer: fine) and (min-width: 800px)").matches)
      field.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!openShelfId) return;
    const entry = shelf.find((r) => r.id === openShelfId);
    if (entry) {
      edit({ entry, initial: entry });
      onShelfOpened?.();
    }
  }, [openShelfId, onShelfOpened, shelf]);

  function filter(next: Search) {
    setQuery(next);
    setLimit(30);
  }
  function collection(name: string) {
    setView("Library");
    filter({ tags: [name] });
    setDialog(undefined);
  }
  // Mutations can touch multiple items, so commit the whole change once.
  // A refresh from another device invalidates undo by replacing the snapshot.
  function commit(apply: (draft: ShelfState) => void, message?: string) {
    const next = structuredClone(state);
    apply(next);
    if (store.shelfBudget !== undefined) {
      const growth = size(next) - size(state);
      if (growth > 0 && growth + 1024 > store.shelfBudget)
        throw new RangeError(
          "This change would exceed the space available in your desk.",
        );
    }
    save(next);
    remember(message ? { before: state, after: next, message } : undefined);
    fail("");
  }
  function attempt(run: () => void) {
    try {
      run();
    } catch (err) {
      fail((err as Error).message);
    }
  }
  function update(item: Reading, patch: Patch) {
    attempt(() => commit((next) => updateReading(next, item.id, patch, TODAY)));
  }
  function tryCommit(change: (draft: ShelfState) => void, message?: string) {
    try {
      commit(change, message);
      return true;
    } catch (e) {
      fail((e as Error).message);
      return false;
    }
  }
  function add(inputs: CreateInput[], batch = false) {
    commit(
      (next) => {
        for (const input of inputs)
          createReading(next, input, crypto.randomUUID(), TODAY);
      },
      batch
        ? "Added " + inputs.length + (inputs.length === 1 ? " item" : " items")
        : undefined,
    );
    setDialog(undefined);
    edit(undefined);
    setText("");
    const status = inputs[0].status;
    if (!library && activeTopic === undefined && inputs[0].category)
      setSection(shelfSection(inputs[0].category));
    if (
      !(view === "Up next" && status === "Up next") &&
      !(view === "Continue" && status === "In progress")
    ) {
      setView("Library");
      filter(status === "Archived" ? { status } : {});
    }
    field.current?.focus();
  }
  function editItem(item: Reading, focusNotes = false) {
    edit({ entry: item, initial: item, focusNotes });
  }
  function openTopic(name: string) {
    edit(undefined);
    setDialog(undefined);
    setTopic(name);
  }
  const navigation = (
    <ShelfNavigation
      section={section}
      groups={topics}
      untagged={shelf.some(
        (x) => !x.tags.some(isShelfTopic) && x.status !== "Archived",
      )}
      topic={activeTopic}
      select={(next) => {
        setSection(next);
        setTopic(undefined);
      }}
      browseTopic={openTopic}
      manage={() => setDialog("tags")}
    />
  );
  const manager = dialog === "tags" && (
    <ManageCollections
      groups={library ? groups : topics}
      topics={!library}
      open={library ? collection : openTopic}
      close={() => setDialog(undefined)}
      save={(action) => {
        commit((next) => manageTag(next, action));
        if (!library) {
          if (action.action === "create") setTopic(cleanTag(action.name));
          else if (activeTopic === action.name && action.target)
            setTopic(cleanTag(action.target));
        }
        if (
          query.tags?.includes(action.name) &&
          !["pin", "unpin"].includes(action.action)
        )
          filter({});
      }}
    />
  );
  function table(items: Reading[]) {
    return (
      <ShelfTable
        items={items}
        view={view}
        sort={query.sort}
        edit={editItem}
        update={update}
        linked={linked}
        plan={setPlan}
        collection={collection}
      />
    );
  }
  const feedback = undo?.after.shelf === shelf && (
    <div className="ex-feedback" role="status">
      <span>{undo.message}</span>
      <button
        onClick={() =>
          attempt(() => {
            save(undo.before);
            remember(undefined);
            filter({});
          })
        }
      >
        <Undo2 size={14} />
        Undo
      </button>
      <button aria-label="Dismiss" onClick={() => remember(undefined)}>
        <X size={14} />
      </button>
    </div>
  );
  const editorModal = editor && (
    <ShelfEditor
      key={editor.entry?.id}
      live={store.live}
      related={shelf}
      openRelated={editItem}
      openTopic={openTopic}
      {...editor}
      tagNames={groups.map((g) => g.name)}
      close={() => edit(undefined)}
      save={(patch) => {
        if (editor.entry) {
          const id = editor.entry.id;
          commit((next) => updateReading(next, id, patch, TODAY));
          edit(undefined);
        } else {
          const input = createSchema.safeParse(patch);
          if (!input.success)
            throw new RangeError(input.error.issues[0].message);
          add([input.data]);
        }
      }}
      remove={
        editor.entry
          ? () => {
              commit(
                (next) => deleteReading(next, editor.entry!.id),
                "Item deleted",
              );
              edit(undefined);
            }
          : undefined
      }
    />
  );
  if (!library)
    return (
      <div className="sh sh-books sh-visual" data-unsaved={!!text}>
        {navigation}
        {(storageError || error) && <p role="alert">{storageError || error}</p>}
        {section === "Books" && activeTopic === undefined ? (
          <BookCovers live={store.live} books={books}>
            <Bookshelf
              books={books}
              add={(title) =>
                tryCommit(
                  (next) =>
                    createReading(
                      next,
                      { title, category: "Books" },
                      crypto.randomUUID(),
                      TODAY,
                    ),
                  "Added to TBR",
                )
              }
              update={(item, patch) =>
                tryCommit(
                  (next) => updateReading(next, item.id, patch, TODAY),
                  patch.status === "Finished"
                    ? "Book finished"
                    : patch.status
                      ? "Book moved"
                      : "Saved",
                )
              }
              edit={editItem}
            />
          </BookCovers>
        ) : (
          <ShelfBrowse
            key={activeTopic === undefined ? section : "topic:" + activeTopic}
            shelf={shelf}
            topic={activeTopic}
            section={section === "All media" ? "Books" : section}
            live={store.live}
            openTopic={openTopic}
            edit={editItem}
            add={(initial) => edit({ initial })}
            update={(item, patch, message) =>
              tryCommit(
                (next) => updateReading(next, item.id, patch, TODAY),
                message,
              )
            }
          />
        )}
        {feedback}
        {editorModal}
        {manager}
      </div>
    );
  const filtered = !!(
    query.category ||
    query.status ||
    query.tags?.length ||
    query.flags?.length ||
    query.minRating ||
    query.query?.trim()
  );
  return (
    <div className="sh">
      {navigation}
      <div className="ex-heading">
        <h1>Shelf</h1>
        <form
          className="sh-capture"
          data-unsaved={!!text}
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return field.current?.focus();
            attempt(() => add([capture(text)]));
          }}
        >
          <input
            aria-label="Title, link or idea"
            placeholder="Add a title, link or idea"
            maxLength={2048}
            value={text}
            ref={field}
            onChange={(e) => {
              setText(e.target.value);
              fail("");
            }}
            onPaste={(e) => {
              const value = e.clipboardData.getData("text").trim();
              if (!text && /[\n\r\t]/.test(value)) {
                e.preventDefault();
                setText(value);
                setDialog("paste");
              }
            }}
          />
          <button className="ex-btn" type="submit">
            <Plus size={16} />
            Save
          </button>
          <button
            className="ex-ghost"
            type="button"
            aria-label="Add details"
            title="Add details"
            onClick={() => attempt(() => edit({ initial: capture(text) }))}
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            className="ex-ghost"
            type="button"
            aria-label="Paste a list"
            title="Paste a list"
            onClick={() => setDialog("paste")}
          >
            <ClipboardList size={17} />
          </button>
        </form>
      </div>
      {(storageError || error) && <p role="alert">{storageError || error}</p>}
      <div className="sh-tabs" role="group" aria-label="Shelf view">
        {views.map((v) => {
          const Icon = symbols[v];
          return (
            <button
              key={v}
              aria-pressed={v === view}
              onClick={() => {
                setView(v);
                if (v === "Library") filter({});
              }}
            >
              <Icon size={17} />
              {v}
            </button>
          );
        })}
      </div>
      <div className="sh-groups">
        <button
          className="ex-text"
          aria-label="Manage collections"
          title="Manage collections"
          onClick={() => setDialog("tags")}
        >
          <Tags size={16} />
          Collections
          <ChevronDown size={13} />
        </button>
        {groups.length ? (
          <div className="sh-chips">
            {groups.map((g) => (
              <button
                key={g.name}
                aria-pressed={
                  view === "Library" && !!query.tags?.includes(g.name)
                }
                onClick={() => collection(g.name)}
              >
                {g.pinned && <FlagIcon flag="pinned" size={12} />}
                <span>{g.name}</span>
                <small>{g.count}</small>
              </button>
            ))}
          </div>
        ) : (
          <button className="ex-text" onClick={() => setDialog("tags")}>
            <Plus size={14} />
            New tag
          </button>
        )}
      </div>
      {feedback}
      <section className="ex-paper sh-paper" aria-label={view}>
        {view === "Library" && (
          <LibraryTools query={query} change={filter} groups={groups} />
        )}
        {rows.length ? (
          table(rows)
        ) : (
          <div className="ex-empty">
            {view === "Library" && filtered ? (
              <>
                <SearchIcon size={24} />
                <h2>No matching items</h2>
                <button className="ex-text" onClick={() => filter({})}>
                  Clear search and filters
                </button>
              </>
            ) : view === "Continue" ? (
              <>
                <BookOpen size={25} />
                <h2>Nothing in progress</h2>
                <p>Start an item in Up next or change its status in Library.</p>
              </>
            ) : view === "Up next" ? (
              <>
                <ListOrdered size={25} />
                <h2>Your queue is empty</h2>
                <p>Set an item’s status to Up next to add it here.</p>
              </>
            ) : shelf.length ? (
              <>
                <Library size={25} />
                <h2>All items archived</h2>
                <button
                  className="ex-text"
                  onClick={() => filter({ status: "Archived" })}
                >
                  View archived items
                </button>
              </>
            ) : (
              <>
                <Library size={25} />
                <h2>Your shelf is empty</h2>
                <p>Enter a title above and press Enter to save it.</p>
              </>
            )}
          </div>
        )}
        {view === "Library" && matches.length > limit && (
          <button
            className="ex-text ex-more"
            onClick={() => setLimit(limit + 30)}
          >
            Show {Math.min(30, matches.length - limit)} more
          </button>
        )}
        {paused.length > 0 && (
          <details className="sh-paused">
            <summary>Paused ({paused.length})</summary>
            {table(paused)}
          </details>
        )}
      </section>
      {editorModal}
      {manager}
      {dialog === "paste" && (
        <PasteShelf
          entries={shelf}
          initialText={text}
          budget={store.shelfBudget}
          save={(rows) => add(rows, true)}
          close={() => {
            setDialog(undefined);
            if (/[\n\t\r]/.test(text)) setText("");
          }}
        />
      )}
      {plan && (
        <PlanShelf
          entry={plan}
          items={store.items}
          plan={store.onPlanShelf}
          link={store.onLinkShelf}
          close={() => setPlan(undefined)}
        />
      )}
    </div>
  );
}

type TableProps = {
  items: Reading[];
  view: View;
  sort: Search["sort"];
  edit: (item: Reading, notes?: boolean) => void;
  update: (item: Reading, patch: Patch) => void;
  linked: Set<string | undefined>;
  plan: (item: Reading) => void;
  collection: (name: string) => void;
};
function ShelfTable({
  items,
  view,
  sort,
  edit,
  update,
  linked,
  plan,
  collection,
}: TableProps) {
  const queue = view === "Up next";
  const library = view === "Library";
  const [drag, setDrag] = useState<{ id: string; to: number }>();
  const dateKey =
    sort === "startedOn" || sort === "finishedOn" ? sort : "savedOn";
  return (
    <table className="sh-table" data-queue={queue} aria-label={view + " items"}>
      <thead>
        <tr>
          {queue && <th aria-label="Queue position" />}
          <th>Title</th>
          <th className="sh-category">Category</th>
          <th>Status</th>
          {library && (
            <th className="sh-date">
              {
                {
                  savedOn: "Saved",
                  startedOn: "Started",
                  finishedOn: "Finished",
                }[dateKey]
              }
            </th>
          )}
          <th className="sh-action-cell">Actions</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => {
          const Icon = item.category && media[item.category];
          const choices = shelfStatuses(item.category);
          const note = hasNotes(item);
          const date = item[dateKey];
          const href =
            item.description && !/\s/.test(item.description)
              ? safeShelfUrl(item.description)
              : undefined;
          return (
            <tr
              key={item.id}
              data-position={index + 1}
              data-dragging={drag?.id === item.id}
              data-drop={drag?.to === index + 1}
            >
              {queue && (
                <td className="sh-grip">
                  <button
                    aria-label={"Move " + item.title}
                    title="Drag to reorder or use the up and down arrow keys"
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setDrag(undefined);
                      if (
                        !["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)
                      )
                        return;
                      e.preventDefault();
                      const pos =
                        e.key === "Home"
                          ? 1
                          : e.key === "End"
                            ? items.length
                            : index + (e.key === "ArrowDown" ? 2 : 0);
                      if (pos > 0 && pos <= items.length)
                        update(item, { queuePosition: pos });
                    }}
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.button !== 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDrag({ id: item.id, to: index + 1 });
                    }}
                    onPointerMove={(e) => {
                      if (
                        !drag ||
                        !e.currentTarget.hasPointerCapture(e.pointerId)
                      )
                        return;
                      const row = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLTableRowElement>("tr[data-position]");
                      if (
                        row &&
                        row.closest("table") ===
                          e.currentTarget.closest("table")
                      )
                        setDrag({
                          id: item.id,
                          to: Number(row.dataset.position),
                        });
                      if (e.clientY < 50 || e.clientY > innerHeight - 50)
                        window.scrollBy(0, e.clientY < 50 ? -20 : 20);
                    }}
                    onPointerUp={() => {
                      if (drag?.id === item.id && drag.to !== index + 1)
                        update(item, { queuePosition: drag.to });
                      setDrag(undefined);
                    }}
                    onLostPointerCapture={() => setDrag(undefined)}
                  >
                    <GripVertical size={16} />
                    {index + 1}
                  </button>
                </td>
              )}
              <td className="sh-item">
                <div className="sh-name">
                  <button onClick={() => edit(item)}>{item.title}</button>
                  {library && href && (
                    <a
                      aria-label={"Open link for " + item.title}
                      href={href}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}
                  {item.rating && (
                    <span
                      className="sh-rating"
                      aria-label={item.rating + " stars"}
                    >
                      <Star size={13} />
                      {item.rating}
                    </span>
                  )}
                </div>
                {!library && item.description && (
                  <div className="sh-description">
                    <Description text={item.description} />
                  </div>
                )}
                {!!item.tags.length && (
                  <div className="sh-tags">
                    {item.tags.slice(0, 3).map((t) => (
                      <button key={t} title={t} onClick={() => collection(t)}>
                        {t}
                      </button>
                    ))}
                    {item.tags.length > 3 && (
                      <small>+{item.tags.length - 3}</small>
                    )}
                  </div>
                )}
              </td>
              <td className="sh-category">
                {Icon && (
                  <span>
                    <Icon size={15} />
                    {item.category}
                  </span>
                )}
              </td>
              <td className="sh-status-cell">
                <div className="sh-status" data-status={item.status}>
                  <span>{shelfStatusLabel(item.category, item.status)}</span>
                  <ChevronDown size={12} />
                  <select
                    aria-label={"Status for " + item.title}
                    value={item.status}
                    onChange={(e) =>
                      update(item, {
                        status: e.target.value as Reading["status"],
                      })
                    }
                  >
                    {!choices.includes(item.status) && (
                      <option disabled>{item.status}</option>
                    )}
                    {choices.map((s) => (
                      <option key={s} value={s}>
                        {shelfStatusLabel(item.category, s)}
                      </option>
                    ))}
                  </select>
                </div>
                {queue && choices.includes("In progress") && (
                  <button
                    className="ex-text"
                    onClick={() => update(item, { status: "In progress" })}
                  >
                    <Play size={13} />
                    Start
                  </button>
                )}
              </td>
              {library && (
                <td className="sh-date">
                  {date &&
                    label(date, {
                      month: "short",
                      day: "numeric",
                      year:
                        date.slice(0, 4) === TODAY.slice(0, 4)
                          ? undefined
                          : "numeric",
                    })}
                </td>
              )}
              <td className="sh-action-cell">
                <div className="ex-actions">
                  {flags.map((flag) => (
                    <button
                      key={flag}
                      title={flagLabels[flag]}
                      aria-label={flagLabels[flag] + " · " + item.title}
                      aria-pressed={!!item[flag]}
                      data-flag={flag}
                      onClick={() => update(item, { [flag]: !item[flag] })}
                    >
                      <FlagIcon flag={flag} size={16} />
                    </button>
                  ))}
                  {item.category !== "Journal prompts" && (
                    <button
                      aria-label={
                        (note ? "Edit notes for " : "Add notes for ") +
                        item.title
                      }
                      title={note ? "Has notes · Edit notes" : "Add notes"}
                      data-active={note}
                      onClick={() => edit(item, true)}
                    >
                      <FlagIcon flag="hasNotes" size={16} />
                    </button>
                  )}
                  <button
                    aria-label={"Plan " + item.title}
                    title={
                      linked.has(item.id)
                        ? "View linked plans"
                        : "Plan from shelf"
                    }
                    data-active={linked.has(item.id)}
                    onClick={() => plan(item)}
                  >
                    <CalendarPlus size={15} />
                  </button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
