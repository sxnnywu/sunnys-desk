import assert from "node:assert/strict";
import test from "node:test";
import type { Reading } from "./extrasData.ts";
import {
  previewShelfImport,
  safeShelfUrl,
  searchShelf,
  shelfTitle,
  suggestLearningItems,
} from "./shelf.ts";

const shelf: Reading[] = [
  {
    id: "book",
    kind: "Book",
    title: "The long way home",
    status: "Continue",
    resume: "Page 21",
  },
  {
    id: "read",
    kind: "Article",
    title: "A pale blue dot",
    status: "Continue",
    minutes: 20,
    context: "On a laptop",
  },
  {
    id: "audio",
    kind: "Podcast",
    title: "Birds at dawn",
    status: "Saved",
    minutes: 15,
    context: "On my next walk",
    note: "Try the dawn chorus",
  },
  {
    id: "series",
    kind: "Podcast",
    title: "Weather patterns",
    status: "Continue",
    minutes: 45,
  },
  {
    id: "drop",
    kind: "Question",
    title: "Who invented the bicycle?",
    status: "Dropped",
  },
  {
    id: "end",
    kind: "Video",
    title: "Birds of the arctic",
    status: "Finished",
    url: "https://example.org/arctic",
  },
];

test("link capture normalizes HTTP(S) links without fetching or requiring tags", () => {
  const url = " https://www.Example.org/watch?q=abc#part-1 ";
  assert.equal(safeShelfUrl(url), "https://www.example.org/watch?q=abc#part-1");
  assert.equal(safeShelfUrl("http://example.org"), "http://example.org/");
  assert.equal(shelfTitle("   ", url), "example.org");
  assert.equal(shelfTitle("  My own title  ", url), "My own title");
  assert.equal(shelfTitle(undefined, "invalid"), "");
  for (const unsafe of [
    undefined,
    "",
    "javascript:alert(1)",
    "file:///tmp/t",
    "//example.org",
    "https://user:pass@example.org",
    "https:/example.org/",
    "https://exa\nmple.org",
    "https://example.org/" + "x".repeat(2048),
  ])
    assert.equal(safeShelfUrl(unsafe), undefined);
});

const ids = (items: Reading[]) => items.map((item) => item.id);
test("gap suggestions keep the shelf order intact and identify unknown lengths separately", () => {
  const copy = structuredClone(shelf);
  assert.deepEqual(ids(suggestLearningItems(shelf, { minutes: 20 })), [
    "read",
    "audio",
    "book",
  ]);
  assert.deepEqual(ids(suggestLearningItems(shelf, { minutes: 15 })), [
    "audio",
    "book",
  ]);
  assert.deepEqual(
    ids(suggestLearningItems(shelf, { minutes: 15, limit: 1 })),
    ["audio"],
  );
  assert.deepEqual(shelf, copy);
});

test("walking, screen-free and laptop suggestions honor context, time and status", () => {
  assert.deepEqual(
    ids(suggestLearningItems(shelf, { context: "Walk", minutes: 20 })),
    ["audio"],
  );
  assert.deepEqual(
    ids(suggestLearningItems(shelf, { context: "gym", minutes: 15 })),
    ["audio"],
  );
  assert.deepEqual(
    ids(suggestLearningItems(shelf, { context: "walking", minutes: 10 })),
    [],
  );
  assert.deepEqual(
    ids(suggestLearningItems(shelf, { context: "phone-free" })),
    ["book"],
  );
  assert.deepEqual(
    ids(suggestLearningItems(shelf, { context: "On my laptop" })),
    ["read"],
  );
  assert.equal(suggestLearningItems(shelf).length, 3);
});

test("shelf search handles titles and notes, and includes archived items only on request", () => {
  assert.deepEqual(ids(searchShelf(shelf, { query: "DAWN chorus" })), [
    "audio",
  ]);
  assert.deepEqual(ids(searchShelf(shelf, { query: "page 21" })), ["book"]);
  assert.deepEqual(ids(searchShelf(shelf, { query: "Birds" })), ["audio"]);
  assert.deepEqual(ids(searchShelf(shelf, { query: "BIRDS", status: "All" })), [
    "audio",
    "end",
  ]);
  assert.deepEqual(
    ids(searchShelf(shelf, { query: "example.org", status: "Finished" })),
    ["end"],
  );
  assert.deepEqual(ids(searchShelf(shelf, { status: "Dropped" })), ["drop"]);
});

test("paste preview separates duplicate titles, direct links and unsafe input", () => {
  const source = [
    ...shelf,
    { ...shelf[0], id: "old", title: "https://example.org/book" },
  ];
  const copy = structuredClone(source);
  const rows = previewShelfImport(
    "  \r\nThe   LONG way home\nSea and sky\tA Person\thttps://example.org/sea\nsea AND sky\ta person\nhttps://example.org/book\nhttps://EXAMPLE.org/other\nhttps://example.org/next\njavascript:bad\nTitle\tA\thttps://user:pass@example.org/",
    source,
    "Book",
    "Saved",
  );
  assert.deepEqual(
    rows.map((r) => r.issue),
    [
      "Duplicate",
      undefined,
      "Duplicate",
      "Duplicate",
      undefined,
      undefined,
      "Use an http or https link without sign-in details.",
      "Check the link.",
    ],
  );
  assert.equal(rows[1].item?.creator, "A Person");
  assert.equal(rows[1].item?.status, "Saved");
  assert.equal(rows[1].line, 3);
  assert.deepEqual(source, copy);
});

test("titles in different formats and episodes stay distinct, search covers creators and series", () => {
  const existing = {
    ...shelf[0],
    creator: "S. Carter",
    series: "Acoustic tours",
    episode: "Morning",
  };
  const [show] = previewShelfImport(
    existing.title,
    [existing],
    "Podcast",
    "Continue",
  );
  assert.equal(show.item?.status, "Continue");
  assert.deepEqual(
    searchShelf([existing, ...shelf], {
      kind: "Book",
      query: "CARTER tours morning",
    }),
    [existing],
  );
  assert.deepEqual(
    searchShelf([existing, ...shelf], { kind: "Podcast", query: "Carter" }),
    [],
  );
});

test("different episode links on one show are kept, repeated URLs are skipped", () => {
  const rows = previewShelfImport(
    [
      "Town radio\tJ. Dawes\thttps://example.org/show?ep=1",
      "Town radio\tJ. Dawes\thttps://example.org/show?ep=2",
      "My favourite\t\thttps://example.org/show?ep=1",
      "Town radio\tJ. Dawes",
    ].join("\n"),
    [],
    "Podcast",
    "Continue",
  );
  assert.deepEqual(
    rows.map((r) => r.issue),
    [undefined, undefined, "Duplicate", "Duplicate"],
  );
});
