import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { Reading } from "../lib/extrasData";
import { readDesk } from "../server/storage";
import { call, grant, rpc, syntheticDesk } from "./mcpFixture";

const document = {
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { look: { theme: "timeline" }, categories: [], favorites: [] },
  data: { items: [], logs: [], series: [], boundaries: [] },
  extras: {
    shelf: [
      {
        id: "old",
        title: "Listening notes",
        kind: "Podcast",
        status: "Continue",
        note: "First reaction",
        url: "https://example.org/a",
      },
    ],
  },
};
const access = {
  ...grant,
  changes: false,
  mode: "read" as const,
  available: ["shelf:manage"],
  permissions: ["shelf:manage"],
};
type Item = Reading & { version: string; hasNotes: boolean };
type Args = Record<string, unknown>;
const find = async (args: Args) =>
  (await call("find_learning_items", args)) as {
    items: Item[];
    total: number;
    nextOffset?: number;
  };
const save = async (args: Args) =>
  (await call("save_learning_item", { requestId: randomUUID(), ...args }))
    .item as Item;
const edit = async ({ id, version }: Item, changes: Args) =>
  (
    await call("update_learning_item", {
      requestId: randomUUID(),
      id,
      version,
      ...changes,
    })
  ).item as Item;

test("MCP advertises and saves topic-tagged prompts, rabbit holes and resources using the dashboard's statuses", async () => {
  await syntheticDesk(document, access, async () => {
    const { result } = await (await rpc("tools/list", {})).json();
    const schema = (name: string) =>
      result.tools.find((t: { name: string }) => t.name === name).inputSchema;
    expect(schema("save_learning_item").required.sort()).toEqual([
      "requestId",
      "title",
    ]);
    expect(schema("save_learning_item").properties.category.enum).toEqual(
      expect.arrayContaining(["Rabbit holes", "Journal prompts"]),
    );
    expect(schema("save_learning_item").properties.illustration.enum).toContain(
      "Café",
    );
    expect(
      schema("update_learning_item").properties.illustration,
    ).toBeDefined();
    expect(schema("find_learning_items").properties.section.enum).toContain(
      "Resources",
    );
    const prompt = await save({
      title: "What felt different?",
      category: "Journal prompts",
      status: "Up next",
      tags: ["Growth", "Creativity"],
    });
    const used = await edit(prompt, { status: "Finished" });
    expect(used.finishedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const corrected = await edit(used, { finishedOn: "2024-02-29" });
    expect(
      (
        await find({
          section: "Journal prompts",
          finishedFrom: "2024-02-29",
          finishedTo: "2024-02-29",
        })
      ).items,
    ).toEqual([corrected]);
    await call(
      "update_learning_item",
      {
        id: corrected.id,
        version: corrected.version,
        requestId: randomUUID(),
        appendNotes: "No writing here",
      },
      true,
    );
    const unused = await edit(corrected, { status: "Saved" });
    expect(unused.finishedOn).toBeUndefined();
    const question = await save({
      category: "Rabbit holes",
      title: "How do trees communicate?",
      illustration: "Seedling",
      tags: ["Nature", "growth"],
    });
    expect(question).toMatchObject({
      illustration: "Seedling",
      tags: ["Nature", "Growth"],
      section: "Rabbit holes",
    });
    await call(
      "update_learning_item",
      {
        id: question.id,
        version: question.version,
        requestId: randomUUID(),
        status: "Up next",
      },
      true,
    );
    expect((await find({ tags: ["Growth"] })).total).toBe(2);
    const explored = await edit(question, {
      status: "Finished",
      illustration: null,
    });
    expect(explored.illustration).toBeUndefined();
    expect((await find({ section: "Rabbit holes" })).items).toEqual([explored]);
    const video = await save({
      title: "Lecture",
      description: "https://youtu.be/B9c_A3-ty98",
    });
    expect(video).toMatchObject({ section: "Resources", category: "Videos" });
    await call(
      "update_learning_item",
      {
        id: video.id,
        version: video.version,
        requestId: randomUUID(),
        status: "In progress",
      },
      true,
    );
    const course = await save({
      title: "Studio",
      category: "Courses",
      status: "In progress",
    });
    expect((await find({ section: "Resources" })).items).toEqual(
      expect.arrayContaining([video, course]),
    );
    expect(
      (await find({ section: "Podcasts", status: "In progress" })).items[0]
        .title,
    ).toBe("Listening notes");
  });
});

test("an older client can save a tagged Idea and find its subject in Rabbit holes", async () => {
  await syntheticDesk(document, access, async () => {
    const question = await save({
      title: "What is the history of the printing press?",
      category: "Ideas",
      tags: ["Rabbitholes"],
    });
    expect(question).toMatchObject({
      section: "Rabbit holes",
      category: "Rabbit holes",
      tags: ["Rabbitholes", "History & Society"],
    });
    const results = await find({
      section: "Rabbit holes",
      tags: ["History & Society"],
    });
    expect(results.items).toEqual([question]);
    const changed = await edit(question, { tags: ["Printmaking"] });
    expect((await find({ tags: ["Printmaking"] })).items).toEqual([changed]);
  });
});

test("MCP reads legacy items without modifying storage, persists a migration on edit and appends notes once", async () => {
  await syntheticDesk(document, access, async () => {
    const [old] = (await find({ view: "Continue" })).items;
    expect(old).toMatchObject({
      title: "Listening notes",
      category: "Podcasts",
      status: "In progress",
      description: "https://example.org/a",
      notes: "First reaction",
      hasNotes: true,
    });
    expect((await readDesk()).record.document).toEqual(document);
    const update = {
      id: old.id,
      version: old.version,
      requestId: randomUUID(),
      appendNotes: "Observation".repeat(3500),
    };
    const result = await call("update_learning_item", update);
    expect(await call("update_learning_item", update)).toEqual(result);
    await call(
      "update_learning_item",
      { ...update, appendNotes: "Different" },
      true,
    );
    await call(
      "update_learning_item",
      { ...update, requestId: randomUUID() },
      true,
    );
    const [current] = (await find({ id: old.id })).items;
    expect(current).toMatchObject({
      id: old.id,
      notes: "First reaction\n\n" + update.appendNotes,
      description: old.description,
    });
    expect((await readDesk()).record.document).toMatchObject({
      extras: {
        shelf: [
          { id: "old", notes: current.notes, description: current.description },
        ],
      },
    });
    const replaced = await edit(current, {
      notes: "Replaced",
      description: "New details",
    });
    expect(replaced).toMatchObject({
      notes: "Replaced",
      description: "New details",
    });
    await call(
      "update_learning_item",
      {
        requestId: randomUUID(),
        id: replaced.id,
        version: replaced.version,
        hasNotes: false,
      },
      true,
    );
  });
});
test("MCP pages the ordered queue, combines filters, manages collections and restores archived items", async () => {
  await syntheticDesk(document, access, async () => {
    const first = await edit(await save({ title: "Through the lens" }), {
      status: "Up next",
    });
    const second = await save({
      title: "Listening closely",
      category: "Books",
      status: "Up next",
      description: "Review https://example.org/a",
      notes: "A thought",
      tags: ["Music", "Sound", "Recordings"],
      rating: 5,
      contentInspiration: true,
      favourite: true,
      savedOn: "2026-02-01",
    });
    expect(second.queuePosition).toBe(2);
    const front = await edit(second, {
      queuePosition: 1,
      addTags: ["Research"],
      removeTags: ["Music"],
    });
    expect(front.tags).toEqual(
      expect.arrayContaining(["Sound", "Recordings", "Research"]),
    );
    expect(front.tags).not.toContain("Music");
    const start = await find({ view: "Up next", limit: 1 });
    expect(start).toMatchObject({ total: 2, nextOffset: 1, items: [front] });
    expect(
      (await find({ view: "Up next", offset: start.nextOffset })).items[0].id,
    ).toBe(first.id);
    const finished = await edit(front, {
      status: "Finished",
      finishedOn: "2026-03-03",
    });
    expect((await find({ view: "Up next" })).items).toHaveLength(1);
    expect(
      (
        await find({
          query: "thought",
          flags: ["favourite", "contentInspiration", "hasNotes"],
          tags: ["sound"],
          category: "Books",
          status: "Finished",
          minRating: 4,
          finishedFrom: "2026-03-01",
          finishedTo: "2026-03-31",
        })
      ).items,
    ).toEqual([finished]);
    expect((await find({ finishedTo: "2026-03-02" })).items).toEqual([]);

    const list = () => call("list_shelf_collections", {});
    const initial = await list();
    const page = await call("list_shelf_collections", { limit: 1 });
    expect(page).toMatchObject({
      collections: [initial.collections[0]],
      nextOffset: 1,
      version: initial.version,
    });
    expect(
      (await call("list_shelf_collections", { offset: page.nextOffset }))
        .collections,
    ).toEqual(initial.collections.slice(1));
    let version = initial.version;
    const tag = async (action: string, name: string, target?: string) => {
      const args = { requestId: randomUUID(), action, name, target, version };
      const result = await call("manage_shelf_collection", args);
      expect(await call("manage_shelf_collection", args)).toEqual(result);
      version = result.version;
    };
    await tag("create", "Empty");
    await call(
      "manage_shelf_collection",
      {
        requestId: randomUUID(),
        version: initial.version,
        action: "remove",
        name: "Sound",
      },
      true,
    );
    await tag("rename", "Sound", "Audio");
    await tag("merge", "Recordings", "Audio");
    await tag("pin", "Audio");
    expect((await list()).collections).toContainEqual({
      name: "Audio",
      count: 1,
      pinned: true,
    });
    await tag("unpin", "Audio");
    await tag("remove", "Research");
    const [member] = (await find({ tags: ["Audio"] })).items;
    expect(member).toMatchObject({
      id: second.id,
      tags: ["Audio"],
      notes: "A thought",
    });
    const archived = await edit(member, {
      status: "Archived",
      notes: null,
      description: null,
    });
    expect(archived.hasNotes).toBe(false);
    expect(archived.notes).toBeUndefined();
    expect(archived.description).toBeUndefined();
    expect((await find({})).total).toBe(2);
    expect((await find({ id: member.id })).items).toEqual([archived]);
    expect((await find({ query: member.title })).items).toEqual([archived]);
    const restored = await edit(archived, { status: "Saved" });
    const deletion = {
      requestId: randomUUID(),
      id: restored.id,
      version: restored.version,
      action: "delete",
    };
    expect(await call("update_learning_item", deletion)).toEqual({
      id: restored.id,
      deleted: true,
    });
    expect(await call("update_learning_item", deletion)).toEqual({
      id: restored.id,
      deleted: true,
    });
    expect((await find({ id: restored.id })).items).toEqual([]);
  });
});

test("signed-in Desk API migrates snapshots and shares versioned partial edits with MCP", async () => {
  const { GET, PUT, PATCH } = await import("../app/api/desk/route");
  const origin = new URL(grant.resource).origin;
  const url = origin + "/api/desk";
  const headers = {
    host: new URL(url).host,
    origin,
    "x-desk": "1",
    "content-type": "application/json",
  };
  const get = async () => (await GET(new Request(url, { headers }))).json();
  const patch = (version: string, shelf: Args) =>
    PATCH(
      new Request(url, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ version, shelf }),
      }),
    );
  await syntheticDesk(document, access, async () => {
    const initial = await get();
    expect(initial.document.extras.shelf[0]).toMatchObject({
      id: "old",
      status: "In progress",
      description: "https://example.org/a",
      notes: "First reaction",
    });
    expect((await readDesk()).record.document).toEqual(document);
    expect((await PATCH(new Request(url, { method: "PATCH" }))).status).toBe(
      403,
    );
    const invalid = {
      ...document,
      extras: { shelf: [{ ...document.extras.shelf[0], rating: 7 }] },
    };
    expect(
      (
        await PUT(
          new Request(url, {
            method: "PUT",
            headers,
            body: JSON.stringify({
              version: initial.version,
              document: invalid,
            }),
          }),
        )
      ).status,
    ).toBe(400);
    const create = { action: "create", item: { title: "New title" } };
    const created = await (await patch(initial.version, create)).json();
    expect(created.item).toMatchObject({
      id: expect.any(String),
      title: "New title",
      status: "Saved",
      savedOn: expect.any(String),
    });
    expect((await patch(initial.version, create)).status).toBe(409);
    const id = created.item.id;
    expect(
      (
        await patch(created.version, {
          action: "update",
          id,
          patch: { hasNotes: true },
        })
      ).status,
    ).toBe(400);
    const changed = await (
      await patch(created.version, {
        action: "update",
        id,
        patch: { status: "In progress", notes: "Intro", addTags: ["Mind"] },
      })
    ).json();
    expect(changed.item.startedOn).toBe(created.item.savedOn);
    const tagged = await (
      await patch(changed.version, {
        action: "collection",
        change: { action: "rename", name: "Mind", target: "Science" },
      })
    ).json();
    const member = (await find({ tags: ["Science"] })).items[0];
    expect(member).toMatchObject({
      notes: "Intro",
      hasNotes: true,
      title: "New title",
    });
    await edit(member, { appendNotes: "Next" });
    expect((await patch(tagged.version, { action: "delete", id })).status).toBe(
      409,
    );
    const current = await get();
    expect(current.document.extras.shelf[0]).toMatchObject({
      id,
      notes: "Intro\n\nNext",
      tags: ["Science"],
    });
    expect(
      (await patch(current.version, { action: "delete", id })).status,
    ).toBe(200);
    expect((await find({ id: member.id })).total).toBe(0);
    expect((await get()).document.data).toEqual(document.data);
  });
});
