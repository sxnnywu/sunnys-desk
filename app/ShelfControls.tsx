import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GitMerge,
  Pencil,
  Plus,
  Search as SearchIcon,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  categories,
  flags,
  statuses,
  type collections,
  type Search,
  type TagInput,
} from "../lib/shelf";
import { FlagIcon, flagLabels } from "./ShelfEditor";
import { ShelfDialog } from "./ShelfDialogs";

type Collections = ReturnType<typeof collections>;
const sorts = {
  savedOn: "Date saved",
  startedOn: "Date started",
  finishedOn: "Date finished",
  title: "Title",
  rating: "Rating",
};
const toggle = <T,>(a: T[] = [], value: T) =>
  a.includes(value) ? a.filter((v) => v !== value) : [...a, value];

export function LibraryTools({
  query,
  change,
  groups,
}: {
  query: Search;
  change: (next: Search) => void;
  groups: Collections;
}) {
  const [show, setShow] = useState(false);
  const {
    category,
    status,
    tags,
    flags: selected,
    minRating,
    direction = "desc",
    sort = "savedOn",
  } = query;
  const count =
    Number(!!category) +
    Number(!!status) +
    Number(!!minRating) +
    (tags?.length ?? 0) +
    (selected?.length ?? 0);
  const update = (patch: Search) => change({ ...query, ...patch });
  return (
    <>
      <div className="sh-tools">
        <label className="sh-search">
          <SearchIcon size={16} />
          <input
            type="search"
            aria-label="Search shelf"
            placeholder="Search your shelf"
            value={query.query ?? ""}
            maxLength={240}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>
        <button
          className="ex-ghost"
          aria-expanded={show}
          onClick={() => setShow(!show)}
        >
          <SlidersHorizontal size={15} /> Filters
          {count > 0 && <span>{count}</span>}
        </button>
        <div className="sh-sort">
          <select
            aria-label="Sort library by"
            value={sort}
            onChange={(e) =>
              update({
                sort: e.target.value as Search["sort"],
                direction: e.target.value === "title" ? "asc" : "desc",
              })
            }
          >
            {Object.entries(sorts).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <button
            className="ex-close"
            aria-label={
              direction === "desc" ? "Sort ascending" : "Sort descending"
            }
            title={direction === "desc" ? "Sort ascending" : "Sort descending"}
            onClick={() =>
              update({ direction: direction === "desc" ? "asc" : "desc" })
            }
          >
            {direction === "desc" ? (
              <ArrowDown size={16} />
            ) : (
              <ArrowUp size={16} />
            )}
          </button>
        </div>
      </div>
      {show && (
        <div className="sh-filters">
          <select
            aria-label="Filter by category"
            value={category ?? ""}
            onChange={(e) =>
              update({
                category: (e.target.value || undefined) as Search["category"],
              })
            }
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status ?? ""}
            onChange={(e) =>
              update({
                status: (e.target.value || undefined) as Search["status"],
              })
            }
          >
            <option value="">Status</option>
            <option value="All">All incl. archived</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Filter by rating"
            value={minRating ?? ""}
            onChange={(e) =>
              update({ minRating: Number(e.target.value) || undefined })
            }
          >
            <option value="">Any rating</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} ★{n < 5 ? " & up" : ""}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by tag"
            value=""
            disabled={
              tags?.length === 100 ||
              !groups.some((g) => !tags?.includes(g.name))
            }
            onChange={(e) => {
              if (e.target.value)
                update({ tags: toggle(tags, e.target.value) });
            }}
          >
            <option value="">Add tag filter</option>
            {groups
              .filter((g) => !tags?.includes(g.name))
              .map((g) => (
                <option key={g.name}>{g.name}</option>
              ))}
          </select>
          <div className="sh-chips" role="group" aria-label="Filter by flags">
            {[...flags, "hasNotes" as const].map((flag) => (
              <button
                key={flag}
                aria-pressed={!!selected?.includes(flag)}
                onClick={() => update({ flags: toggle(selected, flag) })}
              >
                <FlagIcon flag={flag} size={14} />
                {flagLabels[flag]}
              </button>
            ))}
          </div>
        </div>
      )}
      {count > 0 && (
        <div className="sh-chips sh-selected">
          {tags?.map((name) => (
            <button
              key={name}
              onClick={() => update({ tags: toggle(tags, name) })}
            >
              {name}
              <X size={13} />
            </button>
          ))}
          {!show && (
            <>
              {category && (
                <button onClick={() => update({ category: undefined })}>
                  {category}
                  <X size={13} />
                </button>
              )}
              {status && (
                <button onClick={() => update({ status: undefined })}>
                  {status}
                  <X size={13} />
                </button>
              )}
              {minRating && (
                <button onClick={() => update({ minRating: undefined })}>
                  {minRating} ★ & up
                  <X size={13} />
                </button>
              )}
              {selected?.map((flag) => (
                <button
                  key={flag}
                  onClick={() => update({ flags: toggle(selected, flag) })}
                >
                  {flagLabels[flag]}
                  <X size={13} />
                </button>
              ))}
            </>
          )}
          <button
            className="ex-text"
            onClick={() => change({ query: query.query, sort, direction })}
          >
            Clear filters
          </button>
        </div>
      )}
    </>
  );
}

export function ManageCollections({
  groups,
  save,
  close,
  open,
  topics = false,
}: {
  topics?: boolean;
  groups: Collections;
  save: (input: TagInput) => void;
  close: () => void;
  open: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [action, choose] = useState<
    TagInput & { action: "rename" | "merge" | "remove" }
  >();
  const [error, fail] = useState("");
  function submit(input: TagInput) {
    try {
      save(input);
      choose(undefined);
      setName("");
      fail("");
    } catch (error) {
      fail((error as Error).message);
    }
  }
  return (
    <ShelfDialog
      name={topics ? "Manage topics" : "Manage collections"}
      close={close}
      editing={!!name || !!action}
    >
      <p>
        {topics
          ? "Topics use your Shelf tags. A change applies across all five sections."
          : "Each tag is a collection. Changes apply to every item with that tag."}
      </p>
      {action ? (
        <form
          className="ex-form sh-collection-edit"
          onSubmit={(e) => {
            e.preventDefault();
            submit(action);
          }}
        >
          {action.action === "remove" ? (
            <p>
              Remove “{action.name}” from all items? The items will stay on your
              Shelf.
            </p>
          ) : (
            <label>
              {action.action === "rename" ? "Rename" : "Merge"} “{action.name}”{" "}
              {action.action === "merge" ? "into" : "to"}
              {action.action === "merge" ? (
                <select
                  required
                  value={action.target ?? ""}
                  onChange={(e) =>
                    choose({ ...action, target: e.target.value })
                  }
                >
                  <option value="">Choose a collection</option>
                  {groups
                    .filter((g) => g.name !== action.name)
                    .map((g) => (
                      <option key={g.name}>{g.name}</option>
                    ))}
                </select>
              ) : (
                <input
                  autoFocus
                  required
                  maxLength={80}
                  value={action.target ?? ""}
                  onChange={(e) =>
                    choose({ ...action, target: e.target.value })
                  }
                />
              )}
            </label>
          )}
          <div className="ex-save">
            <button
              className="ex-ghost"
              type="button"
              onClick={() => {
                choose(undefined);
                fail("");
              }}
            >
              Cancel
            </button>
            <button className="ex-btn" type="submit">
              {
                {
                  rename: "Save name",
                  merge: "Merge collections",
                  remove: "Remove tag",
                }[action.action]
              }
            </button>
          </div>
        </form>
      ) : (
        <>
          <form
            className="sh-new-tag"
            onSubmit={(e) => {
              e.preventDefault();
              submit({ action: "create", name });
            }}
          >
            <input
              placeholder={topics ? "New topic" : "New tag"}
              aria-label={topics ? "New topic" : "New tag"}
              maxLength={80}
              value={name}
              required
              onChange={(e) => setName(e.target.value)}
            />
            <button className="ex-btn">
              <Plus size={16} />
              Create
            </button>
          </form>
          {!!groups.length && (
            <ul className="ex-preview-list">
              {groups.map((g) => (
                <li key={g.name}>
                  <button className="sh-open-tag" onClick={() => open(g.name)}>
                    {g.name} <small>{g.count}</small>
                  </button>
                  <div className="ex-actions">
                    <button
                      aria-label={(g.pinned ? "Unpin " : "Pin ") + g.name}
                      title={g.pinned ? "Unpin" : "Pin"}
                      aria-pressed={g.pinned}
                      onClick={() =>
                        submit({
                          action: g.pinned ? "unpin" : "pin",
                          name: g.name,
                        })
                      }
                    >
                      <FlagIcon flag="pinned" />
                    </button>
                    <button
                      title="Rename"
                      aria-label={"Rename " + g.name}
                      onClick={() =>
                        choose({
                          name: g.name,
                          action: "rename",
                          target: g.name,
                        })
                      }
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      title="Merge"
                      aria-label={"Merge " + g.name}
                      disabled={groups.length < 2}
                      onClick={() => choose({ name: g.name, action: "merge" })}
                    >
                      <GitMerge size={15} />
                    </button>
                    <button
                      title="Remove"
                      aria-label={"Remove " + g.name}
                      onClick={() => choose({ name: g.name, action: "remove" })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <button className="ex-ghost" onClick={close}>
            <Check size={15} /> Done
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </ShelfDialog>
  );
}
