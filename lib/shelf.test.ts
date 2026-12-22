import assert from "node:assert/strict";
import test from "node:test";
import {
  categories,
  statuses,
  flags,
  createSchema,
  patchSchema,
  createReading,
  updateReading,
  deleteReading,
  manageTag,
  collections,
  migrateShelf,
  hasNotes,
  safeShelfUrl,
  searchShelf,
  shelfTitle,
  type Reading,
  type ShelfState,
} from "./shelf.ts";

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

const today = "2026-05-01";
const tomorrow = "2026-05-02";
const later = "2026-05-03";

test("title alone creates an untagged Saved item, and only supported properties can be supplied", () => {
  const state: ShelfState = { shelf: [] };
  const item = createReading(
    state,
    { title: "  The Art of War  " },
    "one",
    today,
  );
  assert.equal(item.title, "The Art of War");
  assert.equal(item.status, "Saved");
  assert.equal(item.savedOn, today);
  assert.equal(item.startedOn, undefined);
  assert.equal(item.finishedOn, undefined);
  assert.equal(item.category, undefined);
  assert.deepEqual(item.tags, []);
  assert.deepEqual(collections(state), []);
  assert.deepEqual(state.shelf, [item]);
  assert.deepEqual(migrateShelf(JSON.parse(JSON.stringify(state))).shelf, [
    item,
  ]);
  for (const fields of [
    { title: "  " },
    { title: "two lines\nhere" },
    { category: "Book" },
    { status: "Continue" },
    { rating: 0 },
    { rating: 6 },
    { rating: 1.5 },
    { startedOn: "2026-02-29" },
    { creator: "name" },
    { hasNotes: true },
    { url: "https://example.org" },
    { tags: [""] },
    { queuePosition: 1 },
  ])
    assert.equal(
      createSchema.safeParse({ title: "Two", ...fields }).success,
      false,
    );
  assert.equal(patchSchema.safeParse({ hasNotes: true }).success, false);
  assert.throws(
    () => createReading(state, { title: "Two" }, "one", today),
    RangeError,
  );
});

test("all fixed categories and statuses can be selected without a workflow", () => {
  const state: ShelfState = { shelf: [] };
  assert.equal(categories.length, 8);
  assert.equal(statuses.length, 7);
  for (const category of categories) {
    createReading(state, { title: category, category }, category, today);
    for (const status of statuses) {
      updateReading(state, category, { status }, today);
      assert.deepEqual(ids(searchShelf(state.shelf, { category, status })), [
        category,
      ]);
    }
  }
});

test("start survives pause and reopen, finish survives archive and resets on re-completion", () => {
  const state: ShelfState = { shelf: [] };
  const save = createReading(
    state,
    { title: "Pilgrim", status: "In progress" },
    "p",
    today,
  );
  assert.equal(save.startedOn, today);
  const set = (status: Reading["status"], date: string) =>
    updateReading(state, "p", { status }, date);
  assert.equal(set("Paused", today).startedOn, today);
  assert.equal(set("In progress", tomorrow).startedOn, today);
  assert.equal(set("Finished", tomorrow).finishedOn, tomorrow);
  assert.equal(set("Finished", later).finishedOn, tomorrow);
  assert.equal(set("Archived", later).finishedOn, tomorrow);
  assert.equal(set("Finished", later).finishedOn, tomorrow);
  const reopened = set("In progress", later);
  assert.equal(reopened.startedOn, today);
  assert.equal(reopened.finishedOn, undefined);
  assert.equal(set("Finished", later).finishedOn, later);
  const historical = createReading(
    state,
    {
      title: "Old favourite",
      status: "Finished",
      startedOn: "2024-05-01",
      savedOn: "2023-06-01",
    },
    "h",
    today,
  );
  assert.equal(historical.savedOn, "2023-06-01");
  assert.equal(historical.finishedOn, today);
  const corrected = updateReading(
    state,
    "h",
    { finishedOn: "2024-06-30", savedOn: today, startedOn: null },
    later,
  );
  assert.equal(corrected.savedOn, today);
  assert.equal(corrected.finishedOn, "2024-06-30");
  assert.equal(corrected.startedOn, undefined);
  const start = updateReading(
    state,
    "h",
    { status: "In progress", startedOn: "2021-04-01" },
    later,
  );
  assert.equal(start.startedOn, "2021-04-01");
});

test("flags are independent, notes append safely and null clears only named properties", () => {
  const state: ShelfState = { shelf: [] };
  const item = createReading(
    state,
    {
      title: "Aurora",
      category: "Videos",
      rating: 5,
      description: "Watch https://example.com",
      notes: " \n\u200B",
    },
    "a",
    today,
  );
  assert.equal(hasNotes(item), false);
  for (const flag of flags) updateReading(state, "a", { [flag]: true }, today);
  const first = updateReading(
    state,
    "a",
    { notes: "My thought\n  with indentation", revisit: false },
    today,
  );
  assert.equal(first.revisit, false);
  assert.ok(first.favourite && first.pinned && first.contentInspiration);
  assert.equal(hasNotes(first), true);
  const second = updateReading(
    state,
    "a",
    { appendNotes: "Another thought" },
    today,
  );
  assert.equal(
    second.notes,
    "My thought\n  with indentation\n\nAnother thought",
  );
  assert.equal(second.description, item.description);
  assert.equal(second.rating, 5);
  const before = structuredClone(state);
  for (const patch of [
    { notes: null, appendNotes: "n" },
    { appendNotes: "  " },
    { appendNotes: "a".repeat(50_000) },
    {},
  ]) {
    assert.throws(() => updateReading(state, "a", patch, today), RangeError);
    assert.deepEqual(state, before);
  }
  const clear = updateReading(
    state,
    "a",
    { notes: null, description: null, rating: null, category: null },
    today,
  );
  assert.equal(clear.description, undefined);
  assert.equal(clear.rating, undefined);
  assert.equal(clear.category, undefined);
  assert.equal(hasNotes(clear), false);
  assert.equal(clear.favourite, true);
});

test("tag names are canonical, membership is dynamic, and global tag changes never delete items", () => {
  const state: ShelfState = { shelf: [] };
  manageTag(state, { action: "create", name: "With Jay" });
  assert.deepEqual(collections(state), [
    { name: "With Jay", count: 0, pinned: false },
  ]);
  assert.throws(
    () => manageTag(state, { action: "create", name: " with   JAY " }),
    RangeError,
  );
  const item = createReading(
    state,
    {
      title: "One",
      tags: [" Psychology ", "psychology", " With\tJay", "Decision  making"],
    },
    "a",
    today,
  );
  assert.deepEqual(item.tags, ["Psychology", "With Jay", "Decision making"]);
  createReading(
    state,
    { title: "Two", tags: ["PSYCHOLOGY", "Mind"] },
    "b",
    today,
  );
  assert.deepEqual(
    collections(state).map((row) => [row.name, row.count]),
    [
      ["Decision making", 1],
      ["Mind", 1],
      ["Psychology", 2],
      ["With Jay", 1],
    ],
  );
  updateReading(
    state,
    "a",
    { addTags: ["mind", "With Jay"], removeTags: ["Decision MAKING"] },
    today,
  );
  assert.deepEqual(
    ids(searchShelf(state.shelf, { tags: ["psychology", "Mind"] })),
    ["b", "a"],
  );
  manageTag(state, { action: "pin", name: "psychology" });
  manageTag(state, {
    action: "rename",
    name: "PSYCHOLOGY",
    target: "Behaviour",
  });
  assert.deepEqual(collections(state)[0], {
    name: "Behaviour",
    pinned: true,
    count: 2,
  });
  assert.throws(
    () =>
      manageTag(state, { action: "rename", name: "Behaviour", target: "mind" }),
    RangeError,
  );
  manageTag(state, { action: "merge", name: "Behaviour", target: "mind" });
  assert.deepEqual(collections(state)[0], {
    name: "Mind",
    pinned: true,
    count: 2,
  });
  assert.deepEqual(
    state.shelf.map((i) => i.tags),
    [["Mind"], ["Mind", "With Jay"]],
  );
  manageTag(state, { action: "unpin", name: "mind" });
  assert.equal(collections(state)[0].pinned, false);
  manageTag(state, { action: "remove", name: "mind" });
  assert.deepEqual(
    state.shelf.map((i) => i.tags),
    [[], ["With Jay"]],
  );
  assert.deepEqual(ids(state.shelf), ["b", "a"]);
});

test("queue order survives reload, pins, exits, return to the tail and deletion", () => {
  let state: ShelfState = { shelf: [] };
  const queue = () => searchShelf(state.shelf, { view: "Up next" });
  for (const id of ["b", "c", "a"])
    createReading(state, { title: id, status: "Up next" }, id, today);
  updateReading(state, "a", { pinned: true }, today);
  assert.deepEqual(ids(queue()), ["b", "c", "a"]);
  updateReading(state, "c", { queuePosition: 1 }, today);
  const before = JSON.stringify(state.shelf);
  state = migrateShelf(JSON.parse(JSON.stringify(state)));
  assert.equal(JSON.stringify(state.shelf), before);
  assert.deepEqual(ids(queue()), ["c", "b", "a"]);
  assert.deepEqual(
    queue().map((i) => i.queuePosition),
    [1, 2, 3],
  );
  assert.throws(
    () => updateReading(state, "a", { queuePosition: 4 }, today),
    RangeError,
  );
  assert.equal(
    updateReading(state, "b", { status: "In progress" }, tomorrow)
      .queuePosition,
    undefined,
  );
  assert.deepEqual(ids(queue()), ["c", "a"]);
  assert.throws(
    () => updateReading(state, "b", { queuePosition: 1 }, today),
    RangeError,
  );
  updateReading(state, "b", { status: "Up next" }, later);
  assert.deepEqual(ids(queue()), ["c", "a", "b"]);
  deleteReading(state, "a");
  assert.deepEqual(ids(queue()), ["c", "b"]);
  assert.deepEqual(
    queue().map((i) => i.queuePosition),
    [1, 2],
  );
});

test("Continue prioritizes pinned items before the separate Paused group", () => {
  const state: ShelfState = { shelf: [] };
  for (const id of ["b", "c", "a"])
    createReading(state, { title: id, status: "In progress" }, id, today);
  updateReading(state, "b", { pinned: true }, today);
  updateReading(state, "a", { status: "Paused", pinned: true }, today);
  createReading(state, { title: "Saved" }, "s", today);
  assert.deepEqual(
    ids(searchShelf(state.shelf, { view: "Continue", sort: "title" })),
    ["b", "c", "a"],
  );
  assert.deepEqual(ids(searchShelf(state.shelf, { status: "In progress" })), [
    "c",
    "b",
  ]);
});

test("Library combines full-text, category, tags, flags, rating, status and inclusive date ranges", () => {
  const state: ShelfState = { shelf: [] };
  const a = createReading(
    state,
    {
      title: "Fast",
      description: "Item on https://example.org",
      tags: ["With Jay", "Psychology"],
      notes: "Missing context",
      category: "Books",
      status: "Finished",
      startedOn: today,
      finishedOn: later,
      contentInspiration: true,
      rating: 4,
    },
    "a",
    today,
  );
  createReading(
    state,
    {
      title: "Faster",
      category: "Books",
      tags: ["Psychology"],
      status: "Dropped",
      rating: 5,
    },
    "b",
    tomorrow,
  );
  createReading(
    state,
    { title: "Alpha", status: "Archived", tags: ["Psychology"] },
    "c",
    later,
  );
  assert.throws(
    () => searchShelf(state.shelf, { finishedFrom: later, finishedTo: today }),
    RangeError,
  );
  assert.throws(
    () => searchShelf(state.shelf, { minRating: 5, maxRating: 3 }),
    RangeError,
  );
  const before = structuredClone(state);
  assert.deepEqual(
    searchShelf(state.shelf, {
      query: "fast EXAMPLE psychology context",
      tags: ["with    jay"],
      flags: ["contentInspiration", "hasNotes"],
      minRating: 4,
      maxRating: 5,
      category: "Books",
      status: "Finished",
      savedFrom: today,
      savedTo: later,
      startedFrom: today,
      startedTo: today,
      finishedFrom: later,
      finishedTo: later,
    }),
    [a],
  );
  assert.deepEqual(searchShelf(state.shelf, { finishedTo: tomorrow }), []);
  assert.deepEqual(
    searchShelf(state.shelf, { flags: ["pinned", "contentInspiration"] }),
    [],
  );
  assert.deepEqual(ids(searchShelf(state.shelf)), ["b", "a"]);
  assert.deepEqual(ids(searchShelf(state.shelf, { status: "Dropped" })), ["b"]);
  assert.deepEqual(ids(searchShelf(state.shelf, { status: "Archived" })), [
    "c",
  ]);
  assert.deepEqual(ids(searchShelf(state.shelf, { id: "c" })), ["c"]);
  assert.deepEqual(ids(searchShelf(state.shelf, { query: "alpha" })), ["c"]);
  assert.deepEqual(ids(searchShelf(state.shelf, { tags: ["psychology"] })), [
    "c",
    "b",
    "a",
  ]);
  assert.deepEqual(
    ids(
      searchShelf(state.shelf, {
        status: "All",
        sort: "title",
        offset: 1,
        limit: 1,
      }),
    ),
    ["a"],
  );
  assert.deepEqual(
    ids(searchShelf(state.shelf, { status: "All", sort: "rating" })),
    ["b", "a", "c"],
  );
  assert.deepEqual(
    ids(
      searchShelf(state.shelf, {
        status: "All",
        sort: "savedOn",
        direction: "asc",
      }),
    ),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    ids(searchShelf(state.shelf, { status: "All", sort: "finishedOn" })),
    ["a", "c", "b"],
  );
  assert.deepEqual(state, before);
  updateReading(state, "c", { status: "Saved" }, today);
  assert.deepEqual(ids(searchShelf(state.shelf)), ["c", "b", "a"]);
});

test("legacy migration preserves IDs, content and dates without mutating or duplicating data", () => {
  const raw = {
    shelf: [
      {
        id: "one",
        title: "Radio",
        status: "Continue",
        kind: "Podcast",
        creator: "The Host",
        series: "Weather",
        episode: "Forecast",
        resume: "8:02",
        context: "Outside",
        minutes: 14,
        note: "My comments\n  and highlights ",
        url: "https://example.org/episode?ep=5",
      },
      {
        id: "two",
        title: "https://EXAMPLE.org/comments",
        status: "Finished",
        kind: "Link",
        finishedOn: today,
      },
      {
        id: "three",
        title: "Paper",
        kind: "Article",
        url: "invalid old URL",
        status: "Saved",
        description: "Old description",
        notes: "Original",
        note: "Extra",
        savedOn: today,
        startedOn: tomorrow,
      },
      { id: "four", title: "Tomorrow?", kind: "Question", status: "Dropped" },
      { id: "five", title: "A thought", kind: "Note", status: "Saved" },
      { id: "six", title: "Footage", kind: "Video", status: "Saved" },
      { id: "seven", title: "A book", kind: "Book", status: "Saved" },
    ],
  };
  const copy = structuredClone(raw);
  const migrated = migrateShelf(raw);
  const [a, b, c] = migrated.shelf;
  assert.deepEqual(
    migrated.shelf.map((i) => i.category),
    ["Podcasts", "Resources", "Articles", "Ideas", "Ideas", "Videos", "Books"],
  );
  assert.equal(a.status, "In progress");
  assert.equal(a.savedOn, undefined);
  assert.equal(a.startedOn, undefined);
  assert.equal(a.notes, raw.shelf[0].note);
  for (const fragment of [
    "The Host",
    "Weather",
    "Forecast",
    "8:02",
    "Outside",
    "14 min",
    "https://example.org/episode?ep=5",
  ])
    assert.ok(a.description?.includes(fragment));
  assert.equal(b.description, raw.shelf[1].title);
  assert.equal(b.finishedOn, today);
  assert.equal(c.description, "Old description\ninvalid old URL");
  assert.equal(c.notes, "Original\n\nExtra");
  assert.equal(c.savedOn, today);
  assert.equal(c.startedOn, tomorrow);
  assert.deepEqual(
    ids(migrated.shelf),
    copy.shelf.map((i) => i.id),
  );
  assert.deepEqual(raw, copy);
  assert.deepEqual(migrateShelf(migrated), migrated);
  assert.deepEqual(
    migrateShelf(JSON.parse(JSON.stringify(migrated))),
    migrated,
  );
});

test("malformed stored items fail closed, and collection metadata survives normalization", () => {
  const item = {
    title: "Title",
    id: "one",
    status: "Saved",
    tags: ["mind", "  MIND"],
  };
  for (const source of [
    { shelf: "" },
    { shelf: [item, item] },
    { shelf: [{ ...item, unknownField: "data" }] },
    { shelf: [{ ...item, status: "Other" }] },
    { shelf: [{ ...item, notes: 123 }] },
    { shelfTags: [{ name: "" }] },
  ])
    assert.throws(() => migrateShelf(source), RangeError);
  const state = migrateShelf({
    shelf: [item],
    shelfTags: [
      { name: "Mind" },
      { name: "MIND", pinned: true },
      { name: "New" },
    ],
  });
  assert.deepEqual(state.shelf[0].tags, ["Mind"]);
  assert.deepEqual(collections(state), [
    { name: "Mind", pinned: true, count: 1 },
    { name: "New", pinned: false, count: 0 },
  ]);
  assert.deepEqual(migrateShelf(state), state);
});
