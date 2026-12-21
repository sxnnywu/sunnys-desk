import { clockAt } from "./clock.ts";
import type { Item } from "./planner.ts";

export type NotionSnapshot = {
  asOf: string;
  zone: string;
  categories: { name: string; color: string }[];
  rows: (Required<Item>["source"] & { title: string })[];
};

const shades: Record<string, string> = {
  default: "#a7a3af",
  gray: "#a7a3af",
  brown: "#c59477",
  purple: "#b49be0",
  pink: "#ee91a9",
  red: "#e17f7d",
  orange: "#f1ae77",
  yellow: "#e3c155",
  green: "#73c9a6",
  blue: "#83b7eb",
};

function local(value: string, zone: string) {
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return { today: value, now: null };
  return clockAt(new Date(value), zone);
}

export function importNotion(input: NotionSnapshot) {
  const ids = new Set<string>();
  const items: Item[] = [];
  for (const { title, ...source } of input.rows) {
    const start = local(source.start, input.zone);
    if (start.today < input.asOf || ids.has(source.id)) continue;
    if (
      !title ||
      !source.id ||
      !/^https:\/\/(app\.notion\.com|www\.notion\.so)\//.test(source.url)
    )
      throw new Error(
        "Review a missing title, source ID or page URL before importing.",
      );
    const end = source.end ? local(source.end, input.zone) : null;
    if (end && end.today !== start.today)
      throw new Error("Review a multi-day block before importing it.");
    if (!["Routine", "Not started", "In progress"].includes(source.status))
      throw new Error(
        "Review unfamiliar or completed entries before assigning completion dates.",
      );
    ids.add(source.id);
    items.push({
      id: "notion-" + source.id,
      date: start.today,
      title,
      category: source.category,
      start: start.now,
      end: end?.now ?? null,
      kind: source.status === "Routine" ? "event" : "task",
      inProgress: source.status === "In progress" || undefined,
      source,
    });
  }
  const names = new Set(["General", ...items.map((i) => i.category)]);
  const categories = Array.from(names, (name) => ({
    name,
    color:
      shades[
        input.categories.find((c) => c.name === name)?.color ?? "default"
      ] ?? shades.default,
  }));
  return {
    schema: 1,
    imported: { asOf: input.asOf, count: items.length },
    timeZone: input.zone,
    data: { items, logs: [], series: [], boundaries: [] },
    prefs: {
      look: {
        theme: "timeline",
        mode: "split",
        editor: "inline",
        palette: "blush",
        spacing: "Airy",
      },
      favorites: [],
      categories,
    },
  };
}
