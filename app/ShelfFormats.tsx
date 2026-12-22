"use client";
import { useState, type ReactNode } from "react";
import {
  ArrowUpDown,
  ArrowUpRight,
  CalendarDays,
  Check,
  Plus,
  Shuffle,
} from "lucide-react";
import {
  isShelfTopic,
  searchShelf,
  tagKey,
  type Reading,
  type Patch,
} from "../lib/shelf";
import { TODAY } from "../lib/planner";
import { RabbitArt, rabbitIndex } from "./RabbitArt";
import { ShelfMedia } from "./ShelfMedia";
import {
  DateStamp,
  Entry,
  Line,
  RecordCover,
  ResourceArt,
  Strip,
  TagsLine,
  Tile,
  TopicIcon,
  TypeLine,
  tint,
} from "./ShelfCards";

type Props = {
  items: Reading[];
  live: boolean;
  open: (item: Reading) => void;
  openTopic: (name: string) => void;
  update: (item: Reading, patch: Patch, message?: string) => boolean;
  order: () => void;
  history: () => void;
  add: (status?: Reading["status"]) => void;
};
function Empty({ add, children }: { add: () => void; children: ReactNode }) {
  return (
    <button className="sv-empty" onClick={() => add()}>
      <Plus size={16} />
      {children}
    </button>
  );
}
function Queue({
  items,
  open,
  order,
  live,
  add,
  showArt = false,
}: Props & { showArt?: boolean }) {
  const queue = searchShelf(items, { view: "Up next" });
  return (
    <section aria-label="Up next">
      <Line title="Up next" count={queue.length}>
        {queue.length > 1 && (
          <button className="sv-quiet" onClick={order}>
            <ArrowUpDown size={15} />
            Reorder
          </button>
        )}
      </Line>
      {!queue.length ? (
        <Empty add={() => add("Up next")}>Add something to your queue</Empty>
      ) : showArt ? (
        <div className="sv-resources">
          {queue.map((item, i) => (
            <Tile key={item.id} variant="resource" open={open} item={item}>
              <ResourceArt item={item} live={live} />
              <span className="sv-rank">{i + 1}</span>
              <TypeLine item={item} />
              <b>{item.title}</b>
            </Tile>
          ))}
        </div>
      ) : (
        <div className="sv-ranked">
          {queue.map((item, i) => (
            <Entry
              key={item.id}
              item={item}
              open={open}
              index={i}
              live={live}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function Podcasts(props: Props) {
  const { items, live, open, add } = props;
  const rotation = searchShelf(items, {
    view: "Continue",
    status: "In progress",
  });
  const saved = items.filter((o) => o.status === "Saved");
  const paused = items.filter((o) => o.status === "Paused");
  function albums(name: string, shows: Reading[]) {
    return (
      <section className="sv-rule">
        <Line title={name} count={shows.length} />
        <div className="sv-albums">
          {shows.map((item) => (
            <Tile key={item.id} item={item} open={open} variant="album">
              <span className="sv-square">
                <ShelfMedia item={item} live={live} />
              </span>
              <b>{item.title}</b>
              <TagsLine item={item} />
            </Tile>
          ))}
        </div>
        {!shows.length && <Empty add={add}>Save a podcast</Empty>}
      </section>
    );
  }
  return (
    <>
      <div className="sv-columns">
        <section aria-label="In rotation">
          <Line title="In rotation" count={rotation.length} />
          <div className="sv-turntable">
            {rotation.length ? (
              <div className="sv-records">
                {rotation.map((item) => (
                  <Tile key={item.id} item={item} open={open} variant="album">
                    <RecordCover item={item} live={live} />
                    <b>{item.title}</b>
                    <span className="sv-sub">
                      {item.tags.find(isShelfTopic) || "Untagged"}
                    </span>
                  </Tile>
                ))}
              </div>
            ) : (
              <Empty add={() => add("In progress")}>
                Add a show you’re listening to
              </Empty>
            )}
          </div>
        </section>
        <Queue {...props} />
      </div>
      {albums("Want to listen", saved)}
      {!!paused.length && albums("Paused", paused)}
    </>
  );
}

export function Prompts(props: Props) {
  const { items, open, openTopic, history, update, add } = props;
  const [chosen, choose] = useState<string>();
  const queue = searchShelf(items, { view: "Up next" });
  const jar = items.filter(
    (o) => o.status !== "Up next" && o.status !== "Finished",
  );
  const used = searchShelf(items, { status: "Finished", sort: "finishedOn" });
  const pending = [...queue, ...jar];
  const current = items.find((o) => o.id === chosen) ?? pending[0] ?? used[0];
  const logged = current?.status === "Finished";
  const others = pending.filter((o) => o.id !== current?.id);
  function pick() {
    const item = logged
      ? others[0]
      : others[Math.floor(Math.random() * others.length)];
    if (item) choose(item.id);
  }
  const recent = !!used.length && (
    <section className="sv-rule">
      <Line title="Recently used" count={used.length}>
        <button className="sv-quiet" onClick={history}>
          See all <ArrowUpRight size={15} />
        </button>
      </Line>
      <div className="sv-recent">
        {used.slice(0, 3).map((item) => (
          <Tile key={item.id} variant="used" item={item} open={open}>
            <DateStamp item={item} />
            <span>{item.title}</span>
          </Tile>
        ))}
      </div>
    </section>
  );
  return (
    <>
      <div className="sv-columns">
        <section>
          <Line title={logged ? "Used prompt" : "A prompt for today"}>
            {!!others.length && (
              <button className="sv-quiet" onClick={pick}>
                <Shuffle size={16} />
                {logged ? "Pick another" : "Shuffle"}
              </button>
            )}
          </Line>
          {current ? (
            <div
              className="sv-sheet"
              style={{ background: logged ? "#f9f0ce" : "#fff0bb" }}
            >
              <div className="sv-links">
                {current.tags.filter(isShelfTopic).map((t) => (
                  <button key={t} onClick={() => openTopic(t)}>
                    <TopicIcon name={t} dot />
                    {t}
                  </button>
                ))}
              </div>
              <button className="sv-question" onClick={() => open(current)}>
                {current.title}
              </button>
              <div className="sv-row">
                {logged ? (
                  <button title="Edit date" onClick={() => open(current)}>
                    <DateStamp item={current} />
                  </button>
                ) : (
                  <>
                    <button
                      className="sv-mark"
                      onClick={() => {
                        if (
                          update(
                            current,
                            { status: "Finished", finishedOn: TODAY },
                            "Prompt marked used",
                          )
                        )
                          choose(current.id);
                      }}
                    >
                      <Check size={16} />
                      Mark used today
                    </button>
                    <button className="sv-quiet" onClick={() => open(current)}>
                      <CalendarDays size={15} />
                      Other date
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <Empty add={add}>Add a prompt</Empty>
          )}
        </section>
        <Queue {...props} />
      </div>
      {logged && recent}
      <section className="sv-rule">
        <Line title="Prompt jar" count={jar.length} />
        <div className="sv-papers">
          {jar.map((item) => (
            <Tile key={item.id} variant="prompt" item={item} open={open}>
              <span
                className="sv-paper"
                style={{ background: tint(item.id, true) }}
              >
                <span>{item.title}</span>
                <TagsLine item={item} />
              </span>
            </Tile>
          ))}
        </div>
        {!jar.length && <Empty add={add}>Add to your prompt jar</Empty>}
      </section>
      {!logged && recent}
    </>
  );
}

export function RabbitHoles({ items, open, add }: Props) {
  const [selected, set] = useState("");
  const names = [
    ...new Set(items.flatMap((x) => x.tags).filter(isShelfTopic)),
  ].sort((a, b) => a.localeCompare(b));
  const topic = names.includes(selected) ? selected : "";
  const visible = topic ? items.filter((x) => x.tags.includes(topic)) : items;
  return (
    <>
      <Strip label="Rabbit hole topics">
        <button aria-pressed={!topic} onClick={() => set("")}>
          All <small>{items.length}</small>
        </button>
        {names.map((t) => (
          <button
            key={tagKey(t)}
            aria-pressed={topic === t}
            onClick={() => set(t)}
          >
            <TopicIcon name={t} dot />
            {t}
          </button>
        ))}
      </Strip>
      <div className="sv-board">
        {visible.map((item) => (
          <Tile variant="pin" key={item.id} item={item} open={open}>
            <span
              className="sv-hole"
              style={{ background: tint(rabbitIndex(item)) }}
            >
              {item.status === "Finished" && (
                <span className="sv-check">
                  <Check size={13} />
                  Explored
                </span>
              )}
              <span className="sv-drawing">
                <RabbitArt item={item} />
              </span>
              <span className="sv-hole-title">{item.title}</span>
              <TagsLine item={item} />
            </span>
          </Tile>
        ))}
      </div>
      {!items.length && <Empty add={add}>Add a question to explore</Empty>}
    </>
  );
}

export function Resources(props: Props) {
  const { items, open, live, add } = props;
  const progress = items.filter(
    (o) => o.status === "In progress" && o.category !== "Videos",
  );
  const saved = items.filter(
    (o) =>
      !progress.includes(o) &&
      o.status !== "Up next" &&
      o.status !== "Finished" &&
      o.status !== "Paused",
  );
  const paused = items.filter((o) => o.status === "Paused");
  function cards(list: Reading[]) {
    return (
      <div className="sv-resources">
        {list.map((item) => (
          <Tile variant="resource" key={item.id} item={item} open={open}>
            <ResourceArt item={item} live={live} />
            <TypeLine item={item} />
            <b>{item.title}</b>
          </Tile>
        ))}
      </div>
    );
  }
  return (
    <>
      {progress.length ? (
        <div className="sv-columns">
          <section>
            <Line title="In progress" count={progress.length} />
            {cards(progress)}
          </section>
          <Queue {...props} />
        </div>
      ) : (
        <Queue {...props} showArt />
      )}
      <section className="sv-rule">
        <Line title="Saved for later" count={saved.length} />
        {cards(saved)}
        {!saved.length && <Empty add={add}>Save a resource</Empty>}
      </section>
      {!!paused.length && (
        <section className="sv-rule">
          <Line title="Paused" count={paused.length} />
          {cards(paused)}
        </section>
      )}
    </>
  );
}
