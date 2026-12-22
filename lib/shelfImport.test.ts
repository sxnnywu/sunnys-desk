import { test } from "node:test";
import assert from "node:assert/strict";
import { capture, previewShelfImport } from "./shelfImport.ts";
import { migrateShelf } from "./shelf.ts";

test("paste preserves details and skips duplicate titles and unsafe links", () => {
  const { shelf } = migrateShelf({
    shelf: [
      { id: "1", title: "The long way home", kind: "Book", status: "Saved" },
      {
        id: "2",
        title: "https://example.org/book",
        kind: "Link",
        status: "Saved",
      },
    ],
  });
  const rows = previewShelfImport(
    "  \r\nThe   LONG way home\nSea and sky\tA Person\thttps://example.org/sea\nsea AND sky\ta person\nhttps://example.org/book\nhttps://EXAMPLE.org/other\nhttps://example.org/next\njavascript:bad\nTitle\tA\thttps://user:pass@example.org/",
    shelf,
    "Books",
    "In progress",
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
  assert.equal(rows[1].item?.description, "A Person\nhttps://example.org/sea");
  assert.equal(rows[1].item?.status, "In progress");
  assert.equal(rows[1].line, 3);
  assert.deepEqual(capture("  One idea "), { title: "One idea" });
  assert.deepEqual(capture("https://www.example.org/a"), {
    title: "example.org",
    description: "https://www.example.org/a",
  });
});
test("different episode links on one show are kept, repeated URLs are skipped", () => {
  const rows = previewShelfImport(
    [
      "Town radio\tJ. Dawes\thttps://example.org/show?ep=1",
      "Town radio\tJ. Dawes\thttps://example.org/show?ep=2",
      "My favourite\t\thttps://example.org/show?ep=1",
      "Town radio\tJ. Dawes",
      "Town radio\tDifferent episode",
      "town RADIO",
    ].join("\n"),
    [],
    "Podcasts",
    "Saved",
  );
  assert.deepEqual(
    rows.map((r) => r.issue),
    [undefined, undefined, "Duplicate", "Duplicate", undefined, "Duplicate"],
  );
});

test("uncategorized YouTube captures and imports become Videos, while explicit formats win", () => {
  const url = "https://youtu.be/B9c_A3-ty98";
  assert.deepEqual(capture(url), {
    title: "youtu.be",
    description: url,
    category: "Videos",
  });
  const text = "A talk\tSomeone\t" + url;
  assert.equal(
    previewShelfImport(text, [], undefined, "Saved")[0].item?.category,
    "Videos",
  );
  assert.equal(
    previewShelfImport(text, [], "Courses", "Saved")[0].item?.category,
    "Courses",
  );
  assert.match(
    previewShelfImport(text, [], undefined, "In progress")[0].issue!,
    /Videos/,
  );
  assert.match(
    previewShelfImport("Why?", [], "Rabbit holes", "Up next")[0].issue!,
    /Rabbit holes/,
  );
  assert.deepEqual(
    previewShelfImport(
      "What gave me energy?",
      [],
      "Journal prompts",
      "Up next",
    )[0].item,
    {
      title: "What gave me energy?",
      description: undefined,
      category: "Journal prompts",
      status: "Up next",
    },
  );
});
