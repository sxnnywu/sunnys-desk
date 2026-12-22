import {
  safeShelfUrl,
  shelfCaptureError,
  shelfStatuses,
  shelfTitle,
  videoCategory,
  tagKey,
  createSchema,
  type CreateInput,
  type Reading,
} from "./shelf.ts";

export function capture(text: string): CreateInput {
  const value = text.trim();
  const issue = shelfCaptureError(value);
  if (issue) throw new RangeError(issue);
  const link = safeShelfUrl(value);
  if (!link) return { title: value };
  const category = videoCategory(link);
  return {
    title: shelfTitle(undefined, link),
    description: link,
    ...(category && { category }),
  };
}

type Row = { line: number; name: string; issue?: string; item?: CreateInput };

// Older spreadsheet exports have three columns. Keep the middle column
// in the description along with any link, without a separate creator field.
export function previewShelfImport(
  text: string,
  entries: Reading[],
  category: Reading["category"],
  status: Reading["status"],
) {
  const links = new Set<string>();
  const names = new Map<string, boolean>();
  // A bare title is a repeat if we already have it in this category.
  // Supplied details or different episode links can distinguish namesakes.
  const titles = new Set<string>();
  const titleKey = (item: CreateInput) =>
    JSON.stringify([item.category, tagKey(item.title)]);
  const key = (item: CreateInput) => {
    const details = (item.description ?? "")
      .replace(/https?:\/\/[^\s]+/gi, "")
      .replace(/^Creator: /, "");
    return JSON.stringify([item.category, tagKey(item.title), tagKey(details)]);
  };
  for (const entry of entries) {
    const urls = (entry.description?.match(/https?:\/\/[^\s]+/gi) ?? [])
      .map(safeShelfUrl)
      .filter(Boolean);
    for (const href of urls) if (href) links.add(href);
    titles.add(titleKey(entry));
    const id = key(entry);
    names.set(id, !!urls.length && names.get(id) !== false);
  }
  const rows: Row[] = [];
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    if (!raw.trim()) continue;
    const line = i + 1;
    const [title, detail, url, extra] = raw
      .split("\t")
      .map((value) => value.trim());
    try {
      if (extra !== undefined)
        throw new RangeError("Use title, details and link columns.");
      const draft = capture(title || url || "");
      const link = url ? safeShelfUrl(url) : draft.description;
      if (url && (!link || (draft.description && draft.description !== link)))
        throw new RangeError("Check the link.");
      const item = {
        ...draft,
        category: category ?? draft.category ?? videoCategory(link),
        status,
        description: [detail, link].filter(Boolean).join("\n") || undefined,
      };
      const name = [draft.description ?? item.title, detail]
        .filter(Boolean)
        .join(" · ");
      if (!item.title) throw new RangeError("Enter a title or link.");
      if (!shelfStatuses(item.category).includes(status))
        throw new RangeError(`Choose a different status for ${item.category}.`);
      if (!createSchema.safeParse(item).success)
        throw new RangeError("Check the title and description.");
      const id = key(item);
      if (
        (link && links.has(link)) ||
        (!item.description && titles.has(titleKey(item))) ||
        (!draft.description && names.has(id) && (!link || !names.get(id)))
      ) {
        rows.push({ line, name, issue: "Duplicate" });
        continue;
      }
      if (link) links.add(link);
      titles.add(titleKey(item));
      names.set(id, !!link);
      rows.push({ line, name, item });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      rows.push({ line, name: "Line " + line, issue: error.message });
    }
  }
  return rows;
}
