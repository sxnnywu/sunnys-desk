"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  LayoutGrid,
  ListFilter,
} from "lucide-react";
import {
  shelfSections,
  shelfSection,
  shelfStatuses,
  type Reading,
} from "../lib/shelf";
import { label } from "../lib/planner";
import { BookCovers, BookJacket } from "./BookJacket";
import { BookPlaceholder } from "./BookPlaceholder";
import { createGridObserver } from "./Bookshelf";
import { RabbitArt, rabbitIndex } from "./RabbitArt";
import { RecordCover, ResourceArt, Strip, TypeLine, tint } from "./ShelfCards";
import { shelfStatusLabel } from "./ShelfEditor";

type Format = (typeof shelfSections)[number];
const order: Reading["status"][] = [
  "In progress",
  "Up next",
  "Saved",
  "Paused",
  "Finished",
  "Dropped",
];

// Interleave sections so the first screen represents the whole topic.
// Within each section respect queue order and then the original save order.
function acrossFormats(items: Reading[]) {
  const groups = shelfSections.map((f) =>
    items
      .filter((x) => shelfSection(x.category) === f)
      .sort(
        (a, b) =>
          order.indexOf(a.status) - order.indexOf(b.status) ||
          (a.queuePosition ?? 0) - (b.queuePosition ?? 0),
      ),
  );
  const result: Reading[] = [];
  for (let row = 0; row < Math.max(...groups.map((g) => g.length)); row++) {
    for (let i = 0; i < groups.length; i++) {
      const item = groups[(i + row * 2) % groups.length][row];
      if (item) result.push(item);
    }
  }
  return result;
}

function MixedCard({
  item,
  open,
  live,
  observe,
}: {
  item: Reading;
  open: (item: Reading) => void;
  live: boolean;
  observe: ReturnType<typeof createGridObserver>;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, load] = useState(false);
  const { category, status, title, finishedOn } = item;
  useEffect(() => {
    if (category === "Books" && !ready)
      return observe(ref.current!, () => load(true));
  }, [category, ready, observe]);
  const prompt = category === "Journal prompts";
  const color =
    category === "Rabbit holes"
      ? tint(rabbitIndex(item))
      : tint(item.id, prompt);
  const caption = prompt
    ? status === "Finished"
      ? finishedOn
        ? "Used on " +
          label(finishedOn, { month: "short", day: "numeric", year: "numeric" })
        : "Used prompt"
      : "View prompt"
    : title;
  return (
    <button
      className="sv-tile sv-mixed"
      ref={ref}
      onClick={() => open(item)}
      aria-label={title}
      title={title}
    >
      <span className="sv-preview" style={{ background: color }}>
        {category === "Books" ? (
          <span className="sv-book">
            {ready ? (
              <BookJacket item={item} />
            ) : (
              <span className="bj-jacket">
                <BookPlaceholder title={title} />
              </span>
            )}
          </span>
        ) : category === "Podcasts" ? (
          <RecordCover item={item} live={live} />
        ) : prompt ? (
          <span className="sv-hand">
            <span>{title}</span>
          </span>
        ) : category === "Rabbit holes" ? (
          <span className="sv-drawing">
            <RabbitArt item={item} />
          </span>
        ) : (
          <ResourceArt item={item} live={live} />
        )}
      </span>
      <span className="sv-meta">
        <TypeLine item={item} />
        <span className="sv-stage" data-status={status}>
          {shelfStatusLabel(category, status)}
        </span>
      </span>
      <b>
        {caption}
        {prompt && <ArrowUpRight size={14} />}
      </b>
    </button>
  );
}

export function ShelfTopics({
  items,
  live,
  open,
  format,
  select,
}: {
  items: Reading[];
  live: boolean;
  open: (item: Reading) => void;
  format: Format | "All";
  select: (next: Format | "All") => void;
}) {
  const [status, setStatus] = useState<Reading["status"] | "All">("All");
  const [limit, more] = useState(25);
  const observe = useMemo(createGridObserver, []);
  const filtered = useMemo(
    () => items.filter((x) => status === "All" || x.status === status),
    [status, items],
  );
  const cards = useMemo(
    () =>
      acrossFormats(
        format === "All"
          ? filtered
          : filtered.filter((x) => shelfSection(x.category) === format),
      ),
    [format, filtered],
  );
  const books = useMemo(
    () => cards.filter((x) => x.category === "Books"),
    [cards],
  );
  const choices = ["All", ...shelfSections] as const;
  const available = (f: typeof format, s: Reading["status"]) =>
    f === "All" ||
    shelfStatuses(f).includes(s) ||
    items.some((x) => shelfSection(x.category) === f && x.status === s);
  function filter(next: typeof format) {
    if (status !== "All" && !available(next, status)) setStatus("All");
    select(next);
    more(25);
  }
  function count(f: typeof format) {
    return f === "All"
      ? filtered.length
      : filtered.filter((x) => shelfSection(x.category) === f).length;
  }
  return (
    <>
      <div className="sv-filters">
        <Strip label="Topic formats">
          {choices.map((f) => (
            <button
              key={f}
              aria-pressed={f === format}
              onClick={() => filter(f)}
            >
              {f === "Journal prompts" ? "Prompts" : f}{" "}
              <small>{count(f)}</small>
            </button>
          ))}
        </Strip>
        <label className="sv-compact">
          <LayoutGrid size={15} />
          <select
            aria-label="Filter by format"
            value={format}
            onChange={(e) => filter(e.target.value as typeof format)}
          >
            {choices.map((f) => (
              <option value={f} key={f}>
                {f === "All" ? "All formats" : f} ({count(f)})
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <label>
          <ListFilter size={16} />
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              more(25);
            }}
          >
            <option value="All">All statuses</option>
            {order
              .filter((s) => available(format, s))
              .map((s) => (
                <option key={s} value={s}>
                  {format === "All"
                    ? s === "In progress"
                      ? "Current"
                      : s === "Finished"
                        ? "Done"
                        : s
                    : shelfStatusLabel(format, s)}
                </option>
              ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <BookCovers live={live} books={books}>
        <div className="sv-mosaic">
          {cards.slice(0, limit).map((x) => (
            <MixedCard
              key={x.id}
              item={x}
              live={live}
              open={open}
              observe={observe}
            />
          ))}
        </div>
      </BookCovers>
      {!cards.length && (
        <div className="sv-empty">
          No items here yet.{" "}
          {(status !== "All" || format !== "All") && (
            <button
              className="sv-quiet"
              onClick={() => {
                setStatus("All");
                filter("All");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {cards.length > limit && (
        <button className="ex-text ex-more" onClick={() => more(limit + 25)}>
          Show {Math.min(cards.length - limit, 25)} more
        </button>
      )}
    </>
  );
}
