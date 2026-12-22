import { expect, test } from "@playwright/test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import { GET, POST } from "../app/api/book-covers/route";
import { localFolder } from "../server/access";
import {
  authorHint,
  booksIn,
  resolveCover,
  scheduleCoverUpdates,
} from "../server/coverUpdates";
import {
  mergeCoverEntries,
  readCoverEntries,
  readCoverIndex,
  readDesk,
} from "../server/storage";
import type { Reading } from "../lib/shelf";

const target = { id: "book-1", title: "The Rain Garden" };
const author = "Andrea Brook";
const book: Reading = {
  ...target,
  category: "Books",
  status: "Saved",
  description: "By Andrea Brook\nPrivate description",
  notes: "Private note",
  tags: ["Private tag"],
};
const article: Reading = { ...book, id: "article", category: "Articles" };
const document = { extras: { shelf: [book, article] } };
const original = { document, version: "untouched-version" };
const entry = {
  ...target,
  cover: {
    source: "openlibrary" as const,
    id: "82",
    title: book.title,
    author,
  },
};
const chosen = { ...entry.cover, source: "google" as const, id: "Book_1" };
const hits = () =>
  Response.json({
    docs: [
      { title: book.title, author_name: ["Other Person"], cover_i: 63 },
      { title: book.title, author_name: [author], cover_i: 82 },
    ],
  });
const env = process.env;
const fetchOriginal = globalThis.fetch;
const dispatcher = getGlobalDispatcher();
let offline: MockAgent;
const requests: Request[] = [];
let reply: () => Response | Promise<Response>;
const file = (name: string) => test.info().outputPath(name + ".json");

// Run real handlers with a separate per-test file store. Block both fetch
// and the Blob SDK's own Undici requests even on a Vercel-linked machine.
test.beforeEach(() => {
  offline = new MockAgent();
  offline.disableNetConnect();
  setGlobalDispatcher(offline);
  requests.length = 0;
  reply = () => {
    throw Error("Unexpected catalog request");
  };
  globalThis.fetch = async (input, init) => {
    requests.push(new Request(input, init));
    return reply();
  };
  process.env = {
    NODE_ENV: "test",
    DESK_MODE: "local",
    DESK_LOCAL_DIR: test.info().outputPath(),
  };
  expect(localFolder()).toBe(test.info().outputPath());
  writeFileSync(file("desk"), JSON.stringify(original));
});
test.afterEach(async () => {
  process.env = env;
  globalThis.fetch = fetchOriginal;
  setGlobalDispatcher(dispatcher);
  await offline.close();
  for (const name of ["desk", "book-covers"])
    rmSync(file(name), { force: true });
});

const host = "127.0.0.1:3238";
const origin = "http://" + host;
const url = origin + "/api/book-covers";
const headers = {
  host,
  origin,
  "x-desk": "1",
  "content-type": "application/json",
};
const read = (revision?: string) =>
  GET(
    new Request(url, {
      headers: { ...headers, ...(revision && { "If-None-Match": revision }) },
    }),
  );
const post = (body: object, change: Record<string, string> = {}) =>
  POST(
    new Request(url, {
      method: "POST",
      headers: { ...headers, ...change },
      body: JSON.stringify({ ...target, ...body }),
    }),
  );

test("both read and write require desk access and same-origin requests", async () => {
  const revision = (await read()).headers.get("etag")!;
  expect((await GET(new Request(url, { headers: { host } }))).status).toBe(403);
  expect(
    (
      await GET(
        new Request(url, {
          headers: {
            ...headers,
            "If-None-Match": revision,
            origin: "https://other.test",
          },
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (await post({ action: "discover" }, { origin: "https://other.test" }))
      .status,
  ).toBe(403);
  expect(
    (await post({ action: "discover" }, { "sec-fetch-site": "cross-site" }))
      .status,
  ).toBe(403);
  process.env = { NODE_ENV: "test" };
  expect((await read()).status).toBe(403);
  expect((await read(revision)).status).toBe(403);
  expect((await post({ action: "discover" })).status).toBe(403);
  expect(requests).toHaveLength(0);
});

test("unchanged and empty indexes return a private, bodyless 304 until a cover changes", async () => {
  const empty = await read();
  const first = empty.headers.get("ETag")!;
  expect(first).toMatch(/^"[^"]+"$/);
  expect(await empty.json()).toEqual({ entries: [] });
  expect((await read(first)).status).toBe(304);
  await mergeCoverEntries([entry]);
  const created = await read(first);
  expect(created.status).toBe(200);
  expect(await created.json()).toEqual({ entries: [entry] });
  const second = created.headers.get("ETag")!;
  expect(second).not.toBe(first);
  for (const tag of [second, "W/" + second]) {
    const same = await read(tag);
    expect(same.status).toBe(304);
    expect(same.body).toBeNull();
    expect(same.headers.get("ETag")).toBe(second);
    expect(same.headers.get("Cache-Control")).toBe("private, no-store");
    expect(same.headers.get("Vary")).toBe("Cookie");
  }
  const updated = { ...entry, cover: chosen, manual: true };
  await mergeCoverEntries([updated]);
  const latest = await read(second);
  expect(latest.status).toBe(200);
  expect(latest.headers.get("ETag")).not.toBe(second);
  expect(await latest.json()).toEqual({ entries: [updated] });
  expect((await readDesk()).record).toEqual(original);
});

test("invalid or multiple cover validators fall back to a full read", async () => {
  await mergeCoverEntries([entry]);
  const tag = (await read()).headers.get("ETag")!;
  for (const invalid of [
    "*",
    tag + ", " + tag,
    tag.slice(1, -1),
    '"' + "x".repeat(201) + '"',
  ]) {
    const response = await read(invalid);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ entries: [entry] });
  }
});

test("a matching cover validator skips the private Blob body in one conditional read", async () => {
  const payload = Buffer.from(JSON.stringify({ exp: 4102444800 })).toString(
    "base64url",
  );
  process.env = {
    NODE_ENV: "test",
    BLOB_STORE_ID: "fixture",
    VERCEL_OIDC_TOKEN: `test.${payload}.stub`,
  };
  const store = offline.get("https://fixture.private.blob.vercel-storage.com");
  const query = (revision: string) =>
    store.intercept({
      method: "GET",
      path: "/workspace/book-covers.json?cache=0",
      headers: { "accept-encoding": "identity", "if-none-match": revision },
    });
  const etag = '"latest"';
  query('"previous"').reply(
    200,
    { version: "v1", document: [entry] },
    { headers: { etag } },
  );
  expect(await readCoverIndex('"previous"')).toEqual({
    etag,
    entries: [entry],
  });
  query(etag).reply(304);
  expect(await readCoverIndex(etag)).toBeNull();
  offline.assertNoPendingInterceptors();
});

test("missing, retitled and non-book targets cannot trigger a lookup or cover write", async () => {
  for (const key of [
    { id: "missing" },
    { title: "Old title" },
    { id: article.id },
  ]) {
    for (const command of [
      { action: "discover" },
      { action: "search" },
      { action: "select", cover: chosen },
    ]) {
      expect((await post({ ...command, ...key })).status).toBe(409);
    }
  }
  expect(requests).toHaveLength(0);
  expect(await readCoverEntries()).toEqual([]);
});

test("only typed cover identifiers can be selected", async () => {
  for (const cover of [
    { ...chosen, source: "unknown" },
    { ...entry.cover, id: "0" },
    { ...chosen, id: "../image" },
    { ...chosen, url: "https://untrusted.example/test.png" },
  ])
    expect((await post({ action: "select", cover })).status).toBe(400);
  expect(
    (await post({ action: "search", query: "x".repeat(6000) })).status,
  ).toBe(413);
  expect(await readCoverEntries()).toEqual([]);
  expect(requests).toHaveLength(0);
});

test("catalog lookup disambiguates locally, caches a private result and leaves the desk unchanged", async () => {
  expect(booksIn(document)).toEqual([book]);
  const legacy = { ...target, kind: "Book" };
  expect(booksIn({ extras: { shelf: [legacy, article] } })).toContainEqual(
    legacy,
  );
  expect(authorHint(book)).toBe(author);
  expect(authorHint({ ...book, description: author })).toBe(author);
  expect(
    authorHint({ ...book, description: "A story about the garden." }),
  ).toBeUndefined();
  expect(
    authorHint({ ...book, description: "https://private.example" }),
  ).toBeUndefined();
  const before = await readDesk();
  reply = hits;
  for (let i = 0; i < 2; i++) {
    expect(await (await post({ action: "discover" })).json()).toEqual({
      entry,
    });
  }
  expect(requests).toHaveLength(1);
  const query = new URL(requests[0].url);
  expect(query.searchParams.get("title")).toBe(target.title);
  expect([...query.searchParams.values()].join(" ")).not.toMatch(
    /Andrea|Private/,
  );
  const response = await read();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ entries: [entry] });
  expect(await readDesk()).toEqual(before);
  expect(readFileSync(file("desk"), "utf8")).toBe(JSON.stringify(original));
});

test("post-response updates skip note edits and process only committed books and removals", async () => {
  const tasks: (() => Promise<void>)[] = [];
  const enqueue = (task: () => Promise<void>) => tasks.push(task);
  scheduleCoverUpdates(
    document,
    { extras: { shelf: [{ ...book, notes: "More thoughts" }] } },
    enqueue,
  );
  expect(tasks).toHaveLength(0);
  const deleted = { ...entry, id: "deleted" };
  await mergeCoverEntries([deleted]);
  const previous = { extras: { shelf: [{ ...book, id: deleted.id }] } };
  scheduleCoverUpdates(previous, document, enqueue);
  expect(tasks).toHaveLength(1);
  expect(requests).toHaveLength(0);
  expect(await readCoverEntries()).toEqual([deleted]);
  reply = hits;
  await tasks[0]();
  expect(requests).toHaveLength(1);
  expect(await readCoverEntries()).toEqual([entry]);
  expect((await readDesk()).record).toEqual(original);
});

test("late background edits cannot replace or remove a restored book's manual cover", async () => {
  const tasks: (() => Promise<void>)[] = [];
  const manual = { ...entry, cover: chosen, manual: true };
  await mergeCoverEntries([manual]);
  // The original title has already been restored by the time the callback runs.
  scheduleCoverUpdates(
    document,
    { extras: { shelf: [{ ...book, title: "Brief edit" }] } },
    (task) => tasks.push(task),
  );
  reply = () => Response.json({ docs: [] });
  await tasks[0]();
  expect(requests).toHaveLength(1);
  expect(await readCoverEntries()).toEqual([manual]);
  expect((await readDesk()).record).toEqual(original);
});

test("an edit during discovery rejects the old title even after the lookup finishes", async () => {
  const edited = {
    version: "new-version",
    document: { extras: { shelf: [{ ...book, title: "New title" }] } },
  };
  reply = () => {
    writeFileSync(file("desk"), JSON.stringify(edited));
    return hits();
  };
  expect((await post({ action: "discover" })).status).toBe(409);
  expect(requests).toHaveLength(1);
  expect(await readCoverEntries()).toEqual([]);
  expect((await readDesk()).record).toEqual(edited);
});

test("manual selection and an explicit placeholder each survive late automatic results", async () => {
  const manual = { ...target, cover: chosen, manual: true };
  reply = async () => {
    await post({ action: "select", cover: chosen });
    return hits();
  };
  expect(await (await post({ action: "discover" })).json()).toEqual({
    entry: manual,
  });
  const placeholder = { ...manual, cover: null };
  expect(await (await post({ action: "select", cover: null })).json()).toEqual({
    entry: placeholder,
  });
  expect(await mergeCoverEntries([entry])).toEqual([placeholder]);
  expect(await (await post({ action: "discover" })).json()).toEqual({
    entry: placeholder,
  });
  expect(requests).toHaveLength(1);
  expect((await readDesk()).record).toEqual(original);
});

test("removal only affects the original title and new metadata can fill an automatic miss", async () => {
  const other = { ...entry, id: "second" };
  await mergeCoverEntries([{ ...target, cover: null }, other]);
  expect(await mergeCoverEntries([entry])).toEqual([entry, other]);
  const replaced = { ...entry, title: "New title" };
  expect(await mergeCoverEntries([replaced], [target])).toEqual([
    other,
    replaced,
  ]);
  expect(await mergeCoverEntries([], [target])).toEqual([other, replaced]);
  expect(await mergeCoverEntries([], [replaced])).toEqual([other]);
  expect((await readDesk()).record).toEqual(original);
  expect(requests).toHaveLength(0);
});

test("lookup outages can be retried and a manual search never mutates the store", async () => {
  reply = () => new Response(null, { status: 503 });
  expect((await post({ action: "discover" })).status).toBe(503);
  expect(await readCoverEntries()).toEqual([]);
  reply = () => Response.json({ docs: [] });
  expect(await resolveCover(book)).toEqual({ ...target, cover: null });
  reply = hits;
  expect(
    await (await post({ action: "search", query: "A title" })).json(),
  ).toMatchObject({
    choices: expect.arrayContaining([
      entry.cover,
      expect.objectContaining({ id: "63" }),
    ]),
  });
  expect(new URL(requests[2].url).searchParams.get("title")).toBe("A title");
  expect(await readCoverEntries()).toEqual([]);
  expect((await readDesk()).record).toEqual(original);
});
