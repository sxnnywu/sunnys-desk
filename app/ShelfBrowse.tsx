"use client";
import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  History,
  LayoutGrid,
  Library,
  Plus,
  Search,
  SlidersHorizontal,
  Tags,
} from "lucide-react";
import {
  isShelfTopic,
  searchShelf,
  shelfSection,
  shelfSections,
  type collections,
  type CreateInput,
  type Reading,
  type Patch,
} from "../lib/shelf";
import { ShelfDialog } from "./ShelfDialogs";
import { ShelfTopics } from "./ShelfTopics";
import { Podcasts, Prompts, RabbitHoles, Resources } from "./ShelfFormats";
import { Entry, formats, Strip, symbols, TopicIcon } from "./ShelfCards";
import { ShelfSketch } from "./ShelfSketch";
import "./shelf-browse.css";

export type ShelfSection = (typeof shelfSections)[number];
type Destination = ShelfSection | "All media";

type Navigation = {
  section: Destination;
  topic?: string;
  groups: ReturnType<typeof collections>;
  untagged: boolean;
  select: (section: Destination) => void;
  browseTopic: (name: string) => void;
  manage: () => void;
};
export function ShelfNavigation({
  section,
  topic,
  groups,
  untagged,
  select,
  browseTopic,
  manage,
}: Navigation) {
  const byTopic = topic !== undefined;
  const first =
    groups.find((g) => g.pinned) ??
    groups.reduce<(typeof groups)[number] | undefined>(
      (prev, x) => (!prev || x.count > prev.count ? x : prev),
      undefined,
    );
  return (
    <div className="sv-nav">
      <div className="sv-modes" role="group" aria-label="Browse Shelf">
        <button
          aria-pressed={!byTopic && section !== "All media"}
          onClick={() => select(section === "All media" ? "Books" : section)}
        >
          <LayoutGrid size={15} />
          By format
        </button>
        <button
          aria-pressed={byTopic}
          onClick={() => browseTopic(topic ?? first?.name ?? "")}
        >
          <Tags size={16} />
          By topic
        </button>
      </div>
      {byTopic ? (
        <div className="sv-categories">
          <Strip label="Shelf topics">
            {groups.map((g) => (
              <button
                key={g.name}
                aria-pressed={g.name === topic}
                onClick={() => browseTopic(g.name)}
                title={g.name}
              >
                <TopicIcon name={g.name} />
                <span>{g.name}</span>
              </button>
            ))}
            {(untagged || !topic) && (
              <button aria-pressed={!topic} onClick={() => browseTopic("")}>
                Untagged
              </button>
            )}
          </Strip>
          <button
            className="sv-quiet"
            onClick={manage}
            title="Manage topics"
            aria-label="Manage topics"
          >
            <SlidersHorizontal size={17} />
          </button>
        </div>
      ) : (
        <div className="sv-format" role="group" aria-label="Shelf formats">
          {shelfSections.map((f) => {
            const Icon = formats[f];
            return (
              <button
                key={f}
                aria-pressed={section === f}
                aria-label={f}
                onClick={() => select(f)}
              >
                <Icon size={17} />
                <span>
                  {f === "Journal prompts" ? (
                    <>
                      <span className="sv-wide">Journal prompts</span>
                      <span className="sv-short">Prompts</span>
                    </>
                  ) : (
                    f
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <button
        className="sv-all"
        aria-label="All media"
        aria-pressed={!byTopic && section === "All media"}
        onClick={() => select("All media")}
        title="All media"
      >
        <Library size={17} />
        <span>All media</span>
      </button>
    </div>
  );
}

type Props = {
  section: ShelfSection;
  topic?: string;
  shelf: Reading[];
  live: boolean;
  edit: (item: Reading) => void;
  add: (input: CreateInput) => void;
  openTopic: (topic: string) => void;
  update: (item: Reading, patch: Patch, message?: string) => boolean;
};
const titles = {
  Books: ["book", "Finished books"],
  Podcasts: ["podcast", "Previously listened"],
  "Journal prompts": ["prompt", "Used prompts"],
  "Rabbit holes": ["rabbit hole", "Explored"],
  Resources: ["resource", "Completed"],
} as const;
const resources = {
  Articles: "Articles",
  Resources: "Websites",
  Courses: "Courses",
  Videos: "YouTube",
  "Film & TV": "Film & TV",
  Ideas: "Ideas",
} as const;
type ResourceKind = keyof typeof resources;

function BrowseDialog({
  name,
  items,
  live,
  open,
  search,
}: {
  name: string;
  items: Reading[];
  live: boolean;
  open: Props["edit"];
  search: boolean;
}) {
  const [query, set] = useState("");
  const [limit, more] = useState(30);
  const list = search
    ? searchShelf(items, { query, status: "All" })
    : searchShelf(items, { status: "Finished", sort: "finishedOn" });
  return (
    <>
      {search && (
        <input
          type="search"
          aria-label={name}
          placeholder="Search titles, topics and notes"
          autoFocus
          maxLength={240}
          value={query}
          onChange={(e) => {
            set(e.target.value);
            more(30);
          }}
        />
      )}
      <div className="sv-results">
        {list.slice(0, limit).map((item) => (
          <Entry key={item.id} item={item} live={live} open={open} />
        ))}
      </div>
      {!list.length && (
        <p>{search ? "No matching items." : "Nothing here yet."}</p>
      )}
      {list.length > limit && (
        <button className="ex-text" onClick={() => more(limit + 30)}>
          Show more
        </button>
      )}
    </>
  );
}

function QueueOrder({
  items,
  update,
  close,
}: {
  items: Reading[];
  update: Props["update"];
  close: () => void;
}) {
  const queue = searchShelf(items, { view: "Up next" });
  const [error, setError] = useState(false);
  function move(item: Reading, to: Reading) {
    // A format is a slice of the shared queue. Use the neighbour's actual
    // position, not the row number within the filtered display.
    if (to.queuePosition)
      setError(!update(item, { queuePosition: to.queuePosition }));
  }
  return (
    <>
      <ol className="sv-sort">
        {queue.map((item, i) => (
          <li key={item.id}>
            <span className="sv-number">{i + 1}</span>
            <b>{item.title}</b>
            <button
              className="sv-quiet"
              aria-label={"Move " + item.title + " up"}
              disabled={!i}
              onClick={() => move(item, queue[i - 1])}
            >
              <ArrowUp size={17} />
            </button>
            <button
              className="sv-quiet"
              aria-label={"Move " + item.title + " down"}
              disabled={i + 1 === queue.length}
              onClick={() => move(item, queue[i + 1])}
            >
              <ArrowDown size={17} />
            </button>
          </li>
        ))}
      </ol>
      {error && <p role="alert">Couldn’t save the new order. Try again.</p>}
      <button className="ex-btn" onClick={close}>
        <Check size={15} /> Done
      </button>
    </>
  );
}

export function ShelfBrowse({
  section,
  topic,
  shelf,
  live,
  edit,
  add,
  openTopic,
  update,
}: Props) {
  const [format, selectFormat] = useState<ShelfSection | "All">("All");
  const [kind, filter] = useState<ResourceKind>();
  const [panel, show] = useState<"order" | "history" | "search">();
  const byTopic = topic !== undefined;
  const matches = useMemo(
    () =>
      shelf.filter((item) =>
        byTopic
          ? topic
            ? item.tags.includes(topic)
            : !item.tags.some(isShelfTopic)
          : shelfSection(item.category) === section,
      ),
    [shelf, section, byTopic, topic],
  );
  const visible = useMemo(
    () => searchShelf(matches).filter((o) => byTopic || o.status !== "Dropped"),
    [matches, byTopic],
  );
  const selected = kind ? visible.filter((o) => o.category === kind) : visible;
  const name = byTopic ? topic || "Untagged" : section;
  const searchName = byTopic
    ? "Search topic"
    : "Search " + section.toLowerCase();
  const dialogName =
    panel === "search"
      ? searchName
      : panel === "order"
        ? "Reorder Up next"
        : titles[section][1];
  const newLabel = "Add " + (byTopic ? "item" : titles[section][0]);
  const create = (status: Reading["status"] = "Saved") =>
    add({
      title: "",
      status,
      category: byTopic
        ? format === "All"
          ? undefined
          : format
        : (kind ?? section),
      ...(topic && { tags: [topic] }),
    });
  const props = {
    items: selected,
    live,
    open: edit,
    openTopic,
    update,
    order: () => show("order"),
    history: () => show("history"),
    add: create,
  };
  return (
    <div className="sv-content">
      <div className="sv-bar">
        <h1>{name}</h1>
        {byTopic ? (
          <span className="sv-emblem">
            <TopicIcon name={name} />
          </span>
        ) : (
          <ShelfSketch section={section} />
        )}
        <span className="bs-spacer" />
        {!byTopic && section !== "Rabbit holes" && (
          <button
            className="sv-quiet"
            aria-label={titles[section][1]}
            title={titles[section][1]}
            onClick={props.history}
          >
            <History size={16} />
            <span>{titles[section][1]}</span>
          </button>
        )}
        <button
          className="sv-search"
          aria-label={searchName}
          onClick={() => show("search")}
        >
          <Search size={16} />
          <span>{searchName}</span>
        </button>
        <button
          className="sv-new"
          aria-label={newLabel}
          onClick={() => create()}
        >
          <Plus size={17} />
          <span>{newLabel}</span>
        </button>
      </div>
      {byTopic ? (
        <ShelfTopics
          open={edit}
          live={live}
          items={visible}
          format={format}
          select={selectFormat}
        />
      ) : section === "Podcasts" ? (
        <Podcasts {...props} />
      ) : section === "Journal prompts" ? (
        <Prompts {...props} />
      ) : section === "Rabbit holes" ? (
        <RabbitHoles {...props} />
      ) : (
        <>
          <Strip label="Resource types">
            <button aria-pressed={!kind} onClick={() => filter(undefined)}>
              All
            </button>
            {(Object.keys(resources) as ResourceKind[]).map((k) => {
              if (
                (k === "Film & TV" || k === "Ideas") &&
                kind !== k &&
                !matches.some((o) => o.category === k)
              )
                return null;
              const Icon = symbols[k];
              return (
                <button
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => filter(k)}
                >
                  <Icon size={15} />
                  {resources[k]}
                </button>
              );
            })}
          </Strip>
          <Resources {...props} />
        </>
      )}
      {panel && (
        <ShelfDialog
          name={dialogName}
          close={() => show(undefined)}
          editing={false}
        >
          {panel === "order" ? (
            <QueueOrder
              items={selected}
              update={update}
              close={() => show(undefined)}
            />
          ) : (
            <BrowseDialog
              name={dialogName}
              search={panel === "search"}
              items={matches}
              live={live}
              open={(item) => {
                show(undefined);
                edit(item);
              }}
            />
          )}
        </ShelfDialog>
      )}
    </div>
  );
}
