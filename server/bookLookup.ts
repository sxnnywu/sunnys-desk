import { setTimeout as sleep } from "node:timers/promises";
import type { BookCover } from "../lib/bookCovers";

type Lookup = { choices: BookCover[]; match?: BookCover };
type RecordData = Record<string, unknown>;
const object = (value: unknown): RecordData =>
  value && typeof value === "object" ? (value as RecordData) : {};
const array = (value: unknown) => (Array.isArray(value) ? value : []);
const label = (v: unknown) =>
  typeof v === "string"
    ? v
        .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
        .trim()
        .slice(0, 240)
    : "";

function folded(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim();
}

function sameAuthor(candidate: string, hint: string) {
  const a = folded(candidate).split(" ");
  const b = folded(hint).split(" ");
  // Catalogs often include middle initials omitted from a reading list.
  if (a.join("") === b.join("")) return true;
  return (
    Math.min(a.length, b.length) === 2 &&
    a[0].length > 1 &&
    a[0] === b[0] &&
    a.at(-1) === b.at(-1) &&
    a.slice(1, -1).every((name) => name.length === 1) &&
    b.slice(1, -1).every((name) => name.length === 1)
  );
}

// A search for a well-known novel often also returns study guides filed
// under exactly the same title. Only break ties for a clear catalog favorite.
function leadingAuthor(title: string, docs: unknown[]) {
  const wanted = folded(title);
  const candidates = docs
    .map(object)
    .filter((work) => folded(label(work.title)) === wanted)
    .map((work) => ({
      author: label(array(work.author_name)[0]),
      ratings: typeof work.ratings_count === "number" ? work.ratings_count : 0,
    }))
    .sort((a, b) => b.ratings - a.ratings);
  const top = candidates[0];
  if (!top?.author || top.ratings < 20) return;
  const other = candidates.find((c) => !sameAuthor(c.author, top.author));
  if (other && top.ratings >= 10 * other.ratings) return top.author;
}

const mainTitle = (title: string) =>
  folded(title.split(/[:：]|\s+[–—-]\s+/u, 1)[0]);

// Keep the catalog's order between equally good editions. Only auto-select
// an exact title (optionally without its subtitle) with a clear author.
export function rankCovers(
  title: string,
  authorHint: string | undefined,
  covers: BookCover[],
): Lookup {
  const full = folded(title);
  const main = mainTitle(title);
  const ranked = covers
    .map((cover) => {
      const name = folded(cover.title);
      const exact = full && name === full;
      const shorter =
        main && (name === main || mainTitle(cover.title) === full);
      const titleScore = exact ? 4 : shorter ? 2 : 0;
      const author =
        cover.author && authorHint && sameAuthor(cover.author, authorHint);
      // A known author plus the main title outranks an unrelated namesake.
      const score = titleScore + (author && titleScore ? 3 : 0);
      return {
        cover,
        score,
        eligible: titleScore > 0 && !!cover.author && (!authorHint || author),
      };
    })
    .sort((a, b) => b.score - a.score);
  const unique = new Map<string, BookCover>();
  for (const { cover } of ranked) {
    const key = cover.source + ":" + cover.id;
    if (!unique.has(key)) unique.set(key, cover);
    if (unique.size === 12) break;
  }
  const choices = [...unique.values()];
  const best = ranked.find((r) => r.eligible);
  if (
    !best ||
    ranked.some(
      (r) =>
        r.eligible &&
        r.score === best.score &&
        !sameAuthor(r.cover.author!, best.cover.author!),
    )
  )
    return { choices };
  return { choices, match: best.cover };
}

function openCover(result: RecordData, author?: string): BookCover | undefined {
  const id = result.cover_i;
  const title = label(result.title);
  if (
    !title ||
    !Number.isSafeInteger(id) ||
    !/^[1-9]\d{0,14}$/.test(String(id))
  )
    return;
  return {
    source: "openlibrary",
    id: String(id),
    title,
    ...(author && { author }),
  };
}

// A matching work can have ISBNs but no cover in Open Library. Resolve just
// those public edition identifiers using Google Books' Dynamic Links API.
async function coversByIsbn(title: string, docs: unknown[]) {
  const books = new Map<string, { title: string; author: string }>();
  const wanted = folded(title);
  for (const raw of docs.slice(0, 10)) {
    const work = object(raw);
    const author = label(array(work.author_name)[0]);
    if (!author) continue;
    for (const row of [...array(object(work.editions).docs), work]) {
      const data = object(row);
      const name = label(data.title);
      if (folded(name) !== wanted) continue;
      const isbns = array(data.isbn).filter(
        (n): n is string =>
          typeof n === "string" && /^(?:97[89]\d{10}|\d{9}[0-9X])$/.test(n),
      );
      for (const isbn of isbns.slice(0, 2)) {
        books.set("ISBN:" + isbn, { title: name, author });
      }
      if (isbns.length) break;
    }
  }
  if (!books.size) return [];
  const url = new URL("https://books.google.com/books");
  url.searchParams.set("jscmd", "viewapi");
  url.searchParams.set("callback", "info");
  url.searchParams.set("bibkeys", [...books.keys()].join(","));
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(4500),
    next: { revalidate: 86400 },
  });
  if (!response.ok) return [];
  // Parse only the JSON payload. Never execute the callback or load a URL
  // supplied by the catalog.
  const body = (await response.text()).trim();
  if (!body.startsWith("info(") || !body.endsWith(");")) return [];
  const data = object(JSON.parse(body.slice(5, -2)));
  const results = data.books ? object(data.books) : data;
  const covers: BookCover[] = [];
  for (const [key, book] of books) {
    const thumbnail = object(results[key]).thumbnail_url;
    if (typeof thumbnail !== "string" || !URL.canParse(thumbnail)) continue;
    const image = new URL(thumbnail);
    const id = image.searchParams.get("id");
    if (image.origin === url.origin && id && /^[\w-]{1,64}$/.test(id))
      covers.push({ ...book, source: "google", id });
  }
  return covers;
}

// A work and the edition matching the search language may have different
// titles and covers. Only keep identifiers, never catalog-supplied URLs.
export function parseOpenLibrary(payload: unknown): BookCover[] {
  const docs = object(payload).docs;
  if (!Array.isArray(docs)) throw new Error("Invalid catalog response");
  const covers: BookCover[] = [];
  for (const doc of docs.slice(0, 1000)) {
    const work = object(doc);
    const author = label(array(work.author_name)[0]);
    const candidates = [work, ...array(object(work.editions).docs).slice(0, 8)];
    for (const row of candidates) {
      const cover = openCover(object(row), author);
      if (cover) covers.push(cover);
    }
  }
  return covers;
}

let nextRequest = 0;
async function catalog(url: URL, googleKey?: string): Promise<RecordData> {
  // Stay below Open Library's anonymous per-process budget, including the
  // optional second request for a work's editions. Never queue bulk jobs.
  if (!googleKey) {
    const now = Date.now();
    const delay = Math.max(0, nextRequest - now);
    if (delay > 2500) throw new Error("Catalog busy");
    nextRequest = now + delay + 1050;
    if (delay) await sleep(delay);
  }
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: googleKey
      ? { "X-Goog-Api-Key": googleKey }
      : {
          "User-Agent":
            "SunnysDesk/1.0 (https://github.com/sxnnywu/sunnys-desk)",
        },
    ...(googleKey
      ? { cache: "no-store" as const }
      : { next: { revalidate: 86400 } }),
  });
  if (
    !response.ok ||
    Number(response.headers.get("content-length")) > 1_000_000
  )
    throw new Error("Catalog unavailable");
  return object(await response.json());
}

async function googleBooks(title: string, key: string) {
  const url = new URL("https://www.googleapis.com/books/v1/volumes");
  url.searchParams.set("q", "intitle:" + title);
  url.searchParams.set("printType", "books");
  url.searchParams.set("maxResults", "10");
  url.searchParams.set(
    "fields",
    "totalItems,items(id,volumeInfo(title,authors,imageLinks))",
  );
  const data = await catalog(url, key);
  if (!Array.isArray(data.items) && data.totalItems !== 0)
    throw new Error("Invalid catalog response");
  const choices: BookCover[] = [];
  for (const entry of array(data.items).slice(0, 10)) {
    const { id, volumeInfo } = object(entry);
    const info = object(volumeInfo);
    const title = label(info.title);
    const author = label(array(info.authors)[0]);
    if (!title || typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) continue;
    const links = object(info.imageLinks);
    if (!links.thumbnail && !links.smallThumbnail) continue;
    choices.push({ source: "google", id, title, ...(author && { author }) });
  }
  return choices;
}

// Additional editions are only requested when the owner opens the picker.
async function editions(
  works: unknown[],
  top: BookCover,
): Promise<BookCover[]> {
  const work = works.find((doc) =>
    parseOpenLibrary({ docs: [doc] }).some((c) => c.id === top.id),
  );
  const key = object(work).key;
  if (typeof key !== "string" || !/^\/works\/OL[1-9]\d{0,14}W$/.test(key))
    return [];
  const url = new URL(
    "https://openlibrary.org" + key + "/editions.json?limit=12",
  );
  const data = await catalog(url);
  const covers: BookCover[] = [];
  for (const row of array(data.entries).slice(0, 12)) {
    const edition = object(row);
    for (const cover_i of array(edition.covers).slice(0, 4)) {
      const cover = openCover({ title: edition.title, cover_i }, top.author);
      if (cover) covers.push(cover);
    }
  }
  return covers;
}

async function lookup(
  title: string,
  hint: string | undefined,
  picker: boolean,
): Promise<Lookup> {
  title = label(title);
  if (!folded(title) || /https?:\/\/|www\.|\S+@\S+/i.test(title))
    return { choices: [] };
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("title", title);
  url.searchParams.set(
    "fields",
    "key,title,author_name,cover_i,ratings_count,editions,editions.title,editions.cover_i,editions.isbn",
  );
  url.searchParams.set("limit", "10");
  let result: Lookup | undefined;
  try {
    const data = await catalog(url);
    const covers = parseOpenLibrary(data);
    hint ||= leadingAuthor(title, array(data.docs));
    result = rankCovers(title, hint, covers);
    if (!result.match) {
      const extra = await coversByIsbn(title, array(data.docs));
      covers.push(...extra);
      result = rankCovers(title, hint, covers);
    }
    const top = result.match ?? result.choices[0];
    if (picker && top?.source === "openlibrary") {
      const other = await editions(array(data.docs).slice(0, 10), top);
      result = rankCovers(title, hint, [...covers, ...other]);
    }
  } catch {
    // Keep any search hits if edition retrieval failed.
  }
  const key = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  if (key && !result?.match) {
    try {
      const extra = await googleBooks(title, key);
      result = rankCovers(title, hint, [...(result?.choices ?? []), ...extra]);
    } catch {
      // Google is optional. A healthy primary response is still usable.
    }
  }
  if (!result) throw new Error("Could not reach the book catalog");
  return result;
}

export const lookupBooks = (title: string, authorHint?: string) =>
  lookup(title, authorHint, false);
export const lookupBookEditions = (title: string, authorHint?: string) =>
  lookup(title, authorHint, true);
