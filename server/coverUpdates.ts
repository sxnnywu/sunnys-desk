import { after } from "next/server.js";
import type { Reading } from "../lib/shelf";
import type { CoverEntry } from "../lib/bookCovers";
import { lookupBooks } from "./bookLookup";

export function booksIn(document: unknown): Reading[] {
  const rows = (document as { extras?: { shelf?: Reading[] } } | null)?.extras
    ?.shelf;
  return Array.isArray(rows)
    ? rows.filter(
        (b) =>
          b.category === "Books" ||
          (!b.category && "kind" in b && b.kind === "Book"),
      )
    : [];
}

// The description is private. A short byline may help *locally* distinguish
// authors with identical titles, but only the title goes to the provider.
export function authorHint(item: Reading) {
  const line = item.description?.split(/\r?\n/, 1)[0].trim();
  if (!line) return;
  const first = line
    .replace(/^(?:by |author: )/i, "")
    .split(/ (?:&|with) /)[0]
    .trim();
  if (!/^[\p{L}\p{M} .,’'&-]{2,76}$/u.test(first)) return;
  if (
    line === first &&
    !/^\p{Lu}[\p{L}\p{M}.’'-]*(?: (?:(?:de|du|van|von|la|le|da|di)|\p{Lu}[\p{L}\p{M}.’'-]*)){1,5}$/u.test(
      first,
    )
  )
    return;
  return first;
}

export async function resolveCover(item: Reading): Promise<CoverEntry> {
  const { match } = await lookupBooks(item.title, authorHint(item));
  return { id: item.id, title: item.title, cover: match ?? null };
}

// Schedule only committed additions, removals and retitles, including MCP.
// Post-response discovery is best effort. Opening Books retries gaps.
export function scheduleCoverUpdates(
  before: unknown,
  next: unknown,
  schedule: (task: () => Promise<void>) => void = after,
) {
  const old = new Map(booksIn(before).map((b) => [b.id, b]));
  const current = booksIn(next);
  const added = current.filter((b) => old.get(b.id)?.title !== b.title);
  const present = new Map(current.map((b) => [b.id, b.title]));
  const removed = [...old.values()].filter(
    (b) => present.get(b.id) !== b.title,
  );
  if (!removed.length && !added.length) return;
  try {
    schedule(async () => {
      try {
        const { readDesk, mergeCoverEntries } = await import("./storage");
        const changes: CoverEntry[] = [];
        // Keep imports bounded. The client fills in remaining gaps as needed.
        for (const item of added.slice(0, 4)) {
          try {
            changes.push(await resolveCover(item));
          } catch {
            break;
          }
        }
        if (!changes.length && !removed.length) return;
        const latest = booksIn((await readDesk()).record.document);
        const titles = new Map(latest.map((book) => [book.id, book.title]));
        await mergeCoverEntries(
          changes.filter((b) => titles.get(b.id) === b.title),
          removed.filter((b) => titles.get(b.id) !== b.title),
        );
      } catch {
        console.warn("Shelf cover update deferred");
      }
    });
  } catch {
    // Non-request callers can also write desk snapshots.
    console.warn("Shelf cover discovery deferred to next visit");
  }
}
