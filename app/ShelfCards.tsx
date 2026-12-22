"use client";
import { useEffect, useRef, type ReactNode } from "react";
import {
  BookOpen,
  Brain,
  CalendarCheck2,
  ChevronRight,
  Film,
  Globe,
  GraduationCap,
  Headphones,
  Heart,
  Layers,
  Leaf,
  Lightbulb,
  Newspaper,
  NotebookPen,
  Palette,
  Rabbit,
  Shapes,
  Sprout,
  SquarePlay,
  Tag,
  type LucideIcon,
} from "lucide-react";
import { label } from "../lib/planner";
import { isShelfTopic, tagKey, type Reading } from "../lib/shelf";
import { RabbitArt } from "./RabbitArt";
import { ShelfMedia } from "./ShelfMedia";
import { shelfStatusLabel } from "./ShelfEditor";

export const typeNames = {
  Books: "Book",
  Podcasts: "Podcast",
  "Journal prompts": "Journal prompt",
  "Rabbit holes": "Rabbit hole",
  Videos: "YouTube",
  Courses: "Course",
  Articles: "Article",
  Resources: "Website",
  "Film & TV": "Film & TV",
  Ideas: "Idea",
};

export const symbols = {
  Books: BookOpen,
  Podcasts: Headphones,
  "Journal prompts": NotebookPen,
  "Rabbit holes": Rabbit,
  Videos: SquarePlay,
  Courses: GraduationCap,
  Articles: Newspaper,
  Resources: Globe,
  "Film & TV": Film,
  Ideas: Lightbulb,
};

export const formats = { ...symbols, Resources: Layers };
export function shelfType(item: Reading) {
  return item.category ? typeNames[item.category] : "Uncategorized";
}

const marks: Record<string, [LucideIcon, string]> = {
  psychology: [Brain, "#ad587f"],
  creativity: [Palette, "#8962b4"],
  culture: [Globe, "#477e86"],
  "personal growth": [Sprout, "#43865e"],
  relationships: [Heart, "#b36440"],
  design: [Shapes, "#53779f"],
  nature: [Leaf, "#965866"],
  "psychology & self-development": [Brain, "#ad587f"],
  "mental models": [Lightbulb, "#8962b4"],
  "history & society": [Globe, "#477e86"],
  "science & technology": [Shapes, "#53779f"],
  "business & strategy": [Layers, "#43865e"],
  philosophy: [BookOpen, "#965866"],
};
const colors = [
  "#ad587f",
  "#8962b4",
  "#477e86",
  "#43865e",
  "#b36440",
  "#53779f",
  "#965866",
  "#8b774c",
];
const paper = [
  "#fff0bb",
  "#e4dcf7",
  "#f8ded3",
  "#dceacc",
  "#d4e9eb",
  "#f9dbe3",
  "#e9e0ca",
];
const backgrounds = [
  "#f4e6d2",
  "#e6efde",
  "#f4dcd6",
  "#e4e6fa",
  "#faedca",
  "#dbecee",
];
function hash(text: string) {
  let n = 0;
  for (const ch of text) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return n;
}
export function tint(key: string | number, note = false) {
  const palette = note ? paper : backgrounds;
  return palette[(typeof key === "number" ? key : hash(key)) % palette.length];
}
export function TopicIcon({
  name,
  dot = false,
}: {
  name: string;
  dot?: boolean;
}) {
  const key = tagKey(name);
  const [Icon, color] = Object.hasOwn(marks, key)
    ? marks[key]
    : [Tag, colors[hash(key) % colors.length]];
  return dot ? (
    <i className="sv-dot" style={{ background: color }} />
  ) : (
    <Icon aria-hidden size={16} color={color} />
  );
}
export function TagsLine({ item }: { item: Reading }) {
  const subjects = item.tags.filter(isShelfTopic);
  const [first] = subjects;
  return (
    <span className="sv-under">
      {first && <TopicIcon name={first} dot />}
      <span>{first ? subjects.join(" · ") : "Untagged"}</span>
    </span>
  );
}
export function TypeLine({ item }: { item: Reading }) {
  const Icon = item.category ? symbols[item.category] : Tag;
  return (
    <span className="sv-under">
      <Icon size={14} />
      {shelfType(item)}
    </span>
  );
}

export function DateStamp({ item }: { item: Reading }) {
  return (
    <span className="sv-stamp">
      <CalendarCheck2 size={15} />
      {item.finishedOn
        ? "Used on " +
          label(item.finishedOn, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "Used"}
    </span>
  );
}

export function Strip({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current,
      selected = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !selected) return;
    if (
      selected.offsetLeft < row.scrollLeft ||
      selected.offsetLeft + selected.offsetWidth >
        row.scrollLeft + row.clientWidth
    )
      row.scrollLeft =
        selected.offsetLeft - (row.clientWidth - selected.offsetWidth) / 2;
  });
  return (
    <div className="sv-strip" role="group" aria-label={label} ref={ref}>
      {children}
    </div>
  );
}

export function Line({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children?: ReactNode;
}) {
  return (
    <div className="sv-line">
      <h2>{title}</h2>
      {count !== undefined && <span className="bs-count">{count}</span>}
      <span className="bs-spacer" />
      {children}
    </div>
  );
}

export function Tile({
  item,
  open,
  children,
  variant,
}: {
  item: Reading;
  open: (item: Reading) => void;
  children: ReactNode;
  variant: string;
}) {
  return (
    <button
      className={"sv-tile sv-" + variant}
      onClick={() => open(item)}
      title={item.title}
      aria-label={item.title}
    >
      {children}
    </button>
  );
}

export function RecordCover({ item, live }: { item: Reading; live: boolean }) {
  return (
    <span className="sv-record">
      <i />
      <span className="sv-square">
        <ShelfMedia item={item} live={live} />
      </span>
    </span>
  );
}
export function ResourceArt({ item, live }: { item: Reading; live: boolean }) {
  return (
    <span className="sv-landscape">
      <ShelfMedia item={item} live={live} />
    </span>
  );
}

export function Entry({
  item,
  open,
  index,
  live,
}: {
  item: Reading;
  open: (item: Reading) => void;
  index?: number;
  live: boolean;
}) {
  const queue = index !== undefined;
  const { category } = item;
  const prompt = category === "Journal prompts";
  return (
    <Tile variant={prompt ? "slip" : "entry"} item={item} open={open}>
      {queue && <span className="sv-number">{index + 1}</span>}
      {category === "Podcasts" ? (
        <span className="sv-square">
          <ShelfMedia item={item} live={live} />
        </span>
      ) : category === "Rabbit holes" ? (
        <span className="sv-drawing">
          <RabbitArt item={item} />
        </span>
      ) : category === "Books" ? (
        <BookOpen size={21} />
      ) : (
        !prompt && <ResourceArt item={item} live={live} />
      )}
      <span className="sv-entry-text">
        <b>{item.title}</b>
        {!queue ? (
          prompt && item.status === "Finished" ? (
            <DateStamp item={item} />
          ) : (
            <span className="sv-under">
              {shelfType(item)} · {shelfStatusLabel(category, item.status)}
            </span>
          )
        ) : category === "Podcasts" || prompt ? (
          <TagsLine item={item} />
        ) : (
          <TypeLine item={item} />
        )}
      </span>
      <ChevronRight size={16} />
    </Tile>
  );
}
