import type { Reading } from "./extrasData.ts";

// Links are opened by the owner. Neither saving nor suggesting fetches them.
export function safeShelfUrl(value?: string): string | undefined {
  if (typeof value !== "string") return;
  const href = value.trim();
  if (
    href.length > 2048 ||
    !/^https?:\/\/[^/\\]/i.test(href) ||
    /[\p{Cc}\\]/u.test(href)
  )
    return;
  try {
    const url = new URL(href);
    if (!url.username && !url.password && url.href.length <= 2048)
      return url.href;
  } catch {
    return;
  }
}

export function shelfTitle(title?: string, url?: string) {
  if (title?.trim()) return title.trim();
  const href = safeShelfUrl(url);
  return href ? new URL(href).hostname.replace(/^www\./, "").slice(0, 240) : "";
}

type Options = {
  query?: string;
  context?: string;
  minutes?: number;
  limit?: number;
};
type Search = Options & { status?: Reading["status"] | "All" };
const words = (text = ""): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Explicit context comes first. If an item has no tag, a few common
// situations can still be matched by format, such as a podcast for a walk.
function contextScore(item: Reading, context: string[]) {
  if (!context.length) return 1;
  const tags = words(item.context);
  if (context.every((word) => tags.includes(word))) return 3;
  if (
    tags.some(
      (word) =>
        context.includes(word) &&
        ![
          "a",
          "in",
          "on",
          "for",
          "of",
          "at",
          "my",
          "the",
          "and",
          "free",
        ].includes(word),
    )
  )
    return 2;
  const has = (...values: string[]) =>
    values.some((value) => context.includes(value));
  if (
    has(
      "walk",
      "walks",
      "walking",
      "gym",
      "running",
      "run",
      "commute",
      "driving",
      "audio",
      "listening",
    )
  )
    return Number(item.kind === "Podcast");
  if (has("offline") || (has("phone", "screen") && has("free")))
    return Number(item.kind === "Book" || item.kind === "Question");
  if (has("laptop", "desktop"))
    return Number(["Article", "Link", "Video"].includes(item.kind));
  return 0;
}

export function searchShelf(shelf: Reading[], options: Search = {}): Reading[] {
  const { minutes, status, limit = 20 } = options;
  const query = words(options.query);
  const context = words(options.context);
  const ranked: { item: Reading; score: number }[] = [];
  for (const item of shelf) {
    if (
      status
        ? status !== "All" && item.status !== status
        : item.status !== "Continue" && item.status !== "Saved"
    )
      continue;
    if (
      minutes !== undefined &&
      item.minutes !== undefined &&
      item.minutes > minutes
    )
      continue;
    if (query.length) {
      const text = [
        item.title,
        item.kind,
        item.context,
        item.url,
        item.resume,
        item.note,
      ]
        .join(" ")
        .toLowerCase();
      if (!query.every((term) => text.includes(term))) continue;
    }
    const match = contextScore(item, context);
    if (!match) continue;
    const fits = minutes !== undefined && item.minutes !== undefined;
    const score =
      (fits ? 10 : 0) + match * 2 + Number(item.status === "Continue");
    ranked.push({ item, score });
  }
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.item);
}

export function suggestLearningItems(shelf: Reading[], options: Options = {}) {
  return searchShelf(shelf, { ...options, limit: options.limit ?? 3 });
}
