import { expect, test } from "@playwright/test";
import {
  lookupBookEditions,
  lookupBooks,
  parseOpenLibrary,
  rankCovers,
} from "../server/bookLookup";

const title = "A River & a Road";
const author = "Eloise North";
const work = {
  key: "/works/OL123W",
  title,
  author_name: [author],
  cover_i: 37,
};
const cover = { source: "openlibrary" as const, id: "37", title, author };

// Calls in these tests can only consume explicit fixture responses. Reset both
// the fake catalog and synthetic API key after every test, even on failure.
const requests: Request[] = [];
const responses: Response[] = [];
const realFetch = globalThis.fetch;
const env = process.env;
test.beforeEach(() => {
  requests.length = responses.length = 0;
  process.env = { NODE_ENV: "test" };
  globalThis.fetch = async (input, init) => {
    requests.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error("Unexpected catalog request");
    return response;
  };
});
test.afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = env;
});

test("titles and subtitles match despite punctuation, accents and missing middle initials", () => {
  const other = { ...cover, id: "1", title: "A study guide to " + title };
  const alt = { ...cover, id: "2", title: title + ": Book One" };
  expect(
    rankCovers("A River and a Road", undefined, [other, alt, alt]),
  ).toEqual({
    choices: [alt, other],
    match: alt,
  });
  expect(rankCovers(alt.title, "Éloïse H. North", [cover]).match).toEqual(
    cover,
  );
  expect(rankCovers(title, undefined, [other]).match).toBeUndefined();
  expect(rankCovers(title, "Eloise South", [cover]).match).toBeUndefined();
  expect(
    rankCovers(title, "Eloise A. North", [
      { ...cover, author: "Eloise V. North" },
    ]).match,
  ).toBeUndefined();
});

test("conflicting authors stay manual until disambiguated, even beyond the picker limit", () => {
  const editions = Array.from({ length: 14 }, (_, i) => ({
    ...cover,
    id: String(i + 1),
  }));
  const conflict = { ...cover, id: "15", author: "Jill Brook" };
  const all = [...editions, conflict];
  const { choices, match } = rankCovers(title, undefined, all);
  expect(match).toBeUndefined();
  expect(choices).toHaveLength(12);
  expect(rankCovers(title, conflict.author, all).match).toEqual(conflict);
  const variant = { ...conflict, title: title + ": A journey" };
  const result = rankCovers(title, conflict.author, [...editions, variant]);
  expect(result.choices[0]).toEqual(variant);
  expect(result.match).toEqual(variant);
});

test("the matching edition can supply a translated title, while malformed cover IDs are ignored", () => {
  const docs = [
    {
      ...work,
      title: "Un fleuve et une route",
      cover_i: 51,
      editions: { docs: [work] },
    },
    ...[0, -1, 0.25, 1e20, "http://example.test/image"].map((cover_i) => ({
      ...work,
      cover_i,
    })),
  ];
  const found = parseOpenLibrary({ docs });
  expect(found).toHaveLength(2);
  expect(rankCovers(title, author, found).match).toEqual(cover);
});

test("automatic lookup sends only the title to a fixed host, omitting author hints and keys", async () => {
  process.env.GOOGLE_BOOKS_API_KEY = "synthetic";
  responses.push(Response.json({ docs: [work] }));
  expect((await lookupBooks(title, author)).match).toEqual(cover);
  expect(requests).toHaveLength(1);
  const [req] = requests;
  const url = new URL(req.url);
  expect(url.origin + url.pathname).toBe("https://openlibrary.org/search.json");
  expect(url.searchParams.get("title")).toBe(title);
  expect(req.redirect).toBe("error");
  expect(decodeURIComponent(req.url).replaceAll("+", " ")).not.toContain(
    author,
  );
  expect(req.headers.has("X-Goog-Api-Key")).toBe(false);
  expect(await lookupBooks("https://private.example/link")).toEqual({
    choices: [],
  });
  expect(requests).toHaveLength(1);
});

test("a title alone selects a clear catalog favorite but leaves close namesakes unresolved", async () => {
  const other = {
    ...work,
    cover_i: 51,
    author_name: ["Another Author"],
    ratings_count: 3,
  };
  responses.push(
    Response.json({ docs: [other, { ...work, ratings_count: 70 }] }),
    Response.json({ docs: [other, { ...work, ratings_count: 5 }] }),
    Response.json({ docs: [other, { ...work, ratings_count: 70 }] }),
  );
  expect((await lookupBooks(title)).match).toEqual(cover);
  expect((await lookupBooks(title)).match).toBeUndefined();
  expect((await lookupBooks(title, "Another Author")).match?.id).toBe("51");
});

test("the cover picker adds other printings without duplicates", async () => {
  responses.push(
    Response.json({ docs: [work] }),
    Response.json({ entries: [{ title, covers: [37, -1, 77] }] }),
  );
  expect((await lookupBookEditions(title)).choices).toEqual([
    cover,
    { ...cover, id: "77" },
  ]);
  expect(requests[1].url).toBe(
    "https://openlibrary.org/works/OL123W/editions.json?limit=12",
  );
});

test("a catalog-supplied URL cannot redirect an edition request", async () => {
  responses.push(
    Response.json({ docs: [{ ...work, key: "//unexpected.example" }] }),
  );
  expect((await lookupBookEditions(title)).choices).toEqual([cover]);
  expect(requests).toHaveLength(1);
});

test("a title without art can resolve a public edition ISBN without an API key", async () => {
  const isbn = "9781234567897";
  const fallback = {
    title,
    author_name: [author],
    editions: { docs: [{ title, isbn: [isbn, "unexpected"] }] },
  };
  const data = {
    ["ISBN:" + isbn]: {
      thumbnail_url: "https://books.google.com/books/content?id=google_123",
    },
  };
  responses.push(
    Response.json({ docs: [fallback] }),
    new Response("info(" + JSON.stringify(data) + ");"),
  );
  expect((await lookupBooks(title)).match).toEqual({
    ...cover,
    source: "google",
    id: "google_123",
  });
  const url = new URL(requests[1].url);
  expect(url.origin).toBe("https://books.google.com");
  expect(url.searchParams.get("bibkeys")).toBe("ISBN:" + isbn);
  expect(requests[1].headers.has("X-Goog-Api-Key")).toBe(false);
});

test("ISBN resolution ignores external image hosts and non-JSON callbacks", async () => {
  const isbn = "9781234567897";
  const docs = [{ title, author_name: [author], isbn: [isbn] }];
  for (const payload of [
    'info({"ISBN:9781234567897":{"thumbnail_url":"https://example.test/?id=x"}});',
    "info({});unexpected();",
  ]) {
    responses.push(Response.json({ docs }), new Response(payload));
    expect(await lookupBooks(title)).toEqual({ choices: [] });
  }
});

test("Google fallback is optional and returns only safe identifiers, never remote URLs", async () => {
  process.env.GOOGLE_BOOKS_API_KEY = "synthetic";
  const volumeInfo = {
    title,
    authors: [author],
    imageLinks: { thumbnail: "https://example.test" },
  };
  responses.push(
    new Response(null, { status: 503 }),
    Response.json({
      items: [
        { id: "../escape", volumeInfo },
        { id: "no-image", volumeInfo: { title } },
        { id: "book_id-01", volumeInfo },
      ],
    }),
  );
  expect((await lookupBooks(title)).choices).toEqual([
    { ...cover, source: "google", id: "book_id-01" },
  ]);
  const req = requests[1];
  expect(new URL(req.url).origin).toBe("https://www.googleapis.com");
  expect(req.headers.get("X-Goog-Api-Key")).toBe("synthetic");
  expect(req.url).not.toContain("synthetic");
});

test("empty catalogs and transient failures stay distinct", async () => {
  responses.push(
    Response.json({ docs: [] }),
    Response.json({ error: "offline" }),
  );
  expect(await lookupBooks(title)).toEqual({ choices: [] });
  await expect(lookupBooks(title)).rejects.toThrow(/book catalog/);
  expect(requests).toHaveLength(2);
});
