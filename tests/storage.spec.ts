import { test as base, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  globSync,
  lstatSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const api = "/api/desk";
const marker = "synthetic-storage-check";

function sample(title: string) {
  return {
    schema: 1,
    timeZone: "America/Toronto",
    data: {
      items: [
        {
          id: marker,
          date: "2028-06-20",
          title,
          category: "Example",
          kind: "task",
          start: 600,
          end: null,
        },
      ],
      logs: [],
      series: [],
      boundaries: [],
    },
    prefs: {
      look: { theme: "timeline", mode: "split" },
      favorites: [],
      categories: [{ name: "Example", color: "#abc123" }],
    },
  };
}

type Stored = { version: string; document: ReturnType<typeof sample> };
type Store = {
  headers: Record<string, string>;
  read: (name?: string) => Stored;
  initial: Stored;
  folder: string;
};

// The isolated Next server and this runner must share a disposable directory.
// Never fall back to the development server, the live desk or a remote target.
const test = base.extend<{ store: Store }>({
  store: async ({ request, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    const folder = realpathSync(process.env.DESK_LOCAL_DIR || ".");
    if (
      !["http://127.0.0.1:3238", "http://localhost:3238"].includes(origin) ||
      !folder.startsWith("/private/tmp/")
    )
      throw Error(
        "Use the isolated local server on 3238 with DESK_LOCAL_DIR under /private/tmp.",
      );

    const path = join(folder, "desk.json");
    const previous = join(folder, "previous.json");
    for (const file of [path, previous]) {
      if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
        throw Error("The test workspace must not contain linked files.");
    }
    if (!existsSync(path) && !existsSync(previous))
      writeFileSync(
        path,
        JSON.stringify({ version: randomUUID(), document: sample("Fixture") }),
        {
          mode: 0o600,
          flag: "wx",
        },
      );
    const read = (name = "desk.json"): Stored => {
      const record = JSON.parse(readFileSync(join(folder, name), "utf8"));
      if (record?.document?.data?.items?.[0]?.id !== marker)
        throw Error("Refusing to use a non-test desk.");
      return record;
    };
    const initial = read();
    if (existsSync(previous)) read("previous.json");
    const headers = { "x-desk": "1", origin, "sec-fetch-site": "same-origin" };
    const probe = await request.get(api, {
      headers: { ...headers, "x-current-version": initial.version },
      maxRedirects: 0,
    });
    if (probe.status() !== 200 || (await probe.json()).unchanged !== true)
      throw Error(
        "The isolated server did not recognize this synthetic workspace.",
      );
    await use({ headers, initial, read, folder });
  },
});

test.skip(
  process.env.DESK_STORAGE_TESTS !== "1",
  "Requires the isolated storage test server.",
);
// The default demo fixture would switch this local desk to sample data on reload.
test.use({ storageState: { cookies: [], origins: [] } });

test("local read and mutation gates require desk headers and Google sign-in stays disabled", async ({
  request,
  store,
}) => {
  const { headers, initial } = store;
  const local = await request.get(api, { headers: { "x-desk": "1" } });
  expect(local.status()).toBe(200);
  expect(await local.json()).toEqual({ ...initial, local: true });
  expect(local.headers()["cache-control"]).toMatch(/private, no-store/);
  expect(local.headers()["vary"]).toMatch(/Cookie/i);
  expect(local.headers()["x-content-type-options"]).toBe("nosniff");

  const denied = [
    await request.get(api),
    await request.get(api, {
      headers: { ...headers, "sec-fetch-site": "cross-site" },
    }),
    await request.put(api, {
      headers: { ...headers, origin: "https://other.invalid" },
      data: initial,
    }),
    await request.put(api, { headers: { "x-desk": "1" }, data: initial }),
    await request.post("/api/session", { headers, data: { credential: "" } }),
  ];
  for (const result of denied) {
    expect(result.status()).toBe(403);
    expect(await result.json()).toEqual({});
  }
  expect(store.read()).toEqual(initial);
});

test("a saved version survives a fresh read, preserves the prior copy and supports conditional polling", async ({
  request,
  store,
}) => {
  const { headers, initial, read, folder } = store;
  const document = sample("After save");
  const saved = await request.put(api, {
    headers,
    data: { version: initial.version, document },
  });
  expect(saved.status()).toBe(200);
  const { version, revision: writtenRevision } = await saved.json();
  expect(version).toEqual(expect.any(String));
  expect(version).not.toBe(initial.version);
  expect(read()).toEqual({ version, document });
  expect(read("previous.json")).toEqual(initial);
  for (const file of ["desk.json", "previous.json"])
    expect(lstatSync(join(folder, file)).mode & 0o077).toBe(0);
  expect(existsSync(join(folder, "saving.lock"))).toBe(false);
  const fresh = await request.get(api, {
    headers: { ...headers, "x-current-version": initial.version },
  });
  expect(await fresh.json()).toEqual({ version, document, local: true });
  const poll = await request.get(api, {
    headers: { ...headers, "x-current-version": version },
  });
  expect(await poll.json()).toEqual({ unchanged: true });
  const watch = {
    ...headers,
    "x-include-pending": "1",
    "x-current-version": version,
  };
  const first = await request.get(api, { headers: watch });
  const { revision } = await first.json();
  expect(revision).toBeTruthy();
  expect(revision).toBe(writtenRevision);
  const idle = await request.get(api, {
    headers: { ...watch, "x-desk-revision": revision },
  });
  expect(idle.status()).toBe(204);
  expect(await idle.body()).toHaveLength(0);
  expect(idle.headers()["cache-control"]).toMatch(/private, no-store/);
  expect(read()).toEqual({ version, document });
});

test("an open tab receives saves via broadcast before the next poll, keeping its quick-add draft", async ({
  page,
  context,
  store,
  request,
}) => {
  const other = await context.newPage();
  const initial = store.initial;
  try {
    for (const tab of [page, other]) {
      await tab.goto("/?live=1");
      await tab.getByRole("button", { name: "Shelf", exact: true }).click();
      await expect(tab.getByLabel("Title, link or idea")).toBeVisible();
    }
    const input = page.getByLabel("Title, link or idea");
    await input.fill("Still typing");
    const title = "Broadcast " + randomUUID();
    const add = other.getByLabel("Title, link or idea");
    await add.fill(title);
    const seen = page.waitForResponse(
      (r) =>
        r.url().endsWith(api) &&
        r.request().method() === "GET" &&
        r.status() === 200,
      { timeout: 3000 },
    );
    await add.press("Enter");
    expect((await seen).request().headers()["x-desk-revision"]).toBeTruthy();
    await expect(
      page.getByRole("button", { name: title, exact: true }),
    ).toBeVisible();
    await expect(input).toHaveValue("Still typing");
    await expect(page.locator(".desk-problem")).toHaveCount(0);
  } finally {
    await other.close();
    await page.close();
    const result = await request.put(api, {
      headers: store.headers,
      data: { version: store.read().version, document: initial.document },
    });
    expect(result.status()).toBe(200);
  }
});

test("two overlapping writes from the same version keep exactly one update", async ({
  request,
  store,
}) => {
  const { headers, initial, read } = store;
  const documents = [sample("Tab A"), sample("Tab B")];
  const writes = await Promise.all(
    documents.map((document) =>
      request.put(api, {
        headers,
        data: { version: initial.version, document },
      }),
    ),
  );
  expect(writes.map((r) => r.status()).sort()).toEqual([200, 409]);
  const winner = writes.findIndex((r) => r.status() === 200);
  const { version } = await writes[winner].json();
  expect(await writes[1 - winner].json()).toEqual({ conflict: true });
  expect(read()).toEqual({ version, document: documents[winner] });
  expect(read("previous.json")).toEqual(initial);
});

test("a stale backup cannot replace a newer save until explicitly restored against the latest version", async ({
  request,
  store,
}) => {
  const { headers, initial, read } = store;
  const save = (data: Stored) => request.put(api, { headers, data });
  const changed = await save({ ...initial, document: sample("Newer change") });
  expect(changed.status()).toBe(200);
  const latest = read();
  const backup = read("previous.json");
  expect(backup).toEqual(initial);
  const stale = await save(backup);
  expect(stale.status()).toBe(409);
  expect(await stale.json()).toEqual({ conflict: true });
  expect(read()).toEqual(latest);
  expect(read("previous.json")).toEqual(backup);

  const restored = await save({ ...backup, version: latest.version });
  expect(restored.status()).toBe(200);
  const { version } = await restored.json();
  expect([backup.version, latest.version]).not.toContain(version);
  expect(read()).toEqual({ version, document: backup.document });
  expect(read("previous.json")).toEqual(latest);
});

test("malformed backups and unsupported payloads leave the current record intact", async ({
  request,
  store,
}) => {
  const { headers, initial, read } = store;
  const { data, prefs } = initial.document;
  const item = data.items[0];
  for (const invalid of [
    { schema: 99 },
    { data: { ...data, items: [item, item] } },
    { data: { ...data, items: [{ ...item, start: 1441 }] } },
    {
      data: {
        ...data,
        items: [{ ...item, source: { url: "https://other.invalid/" } }],
      },
    },
    { prefs: { ...prefs, categories: [{ name: "Example", color: "red" }] } },
  ]) {
    const result = await request.put(api, {
      headers,
      data: { ...initial, document: { ...initial.document, ...invalid } },
    });
    expect(result.status()).toBe(400);
  }
  const badJson = await request.put(api, {
    headers: { ...headers, "content-type": "application/json" },
    data: "{",
  });
  expect(badJson.status()).toBe(400);
  const text = await request.put(api, {
    headers: { ...headers, "content-type": "text/plain" },
    data: JSON.stringify(initial),
  });
  expect(text.status()).toBe(415);
  expect(read()).toEqual(initial);
});

test("local desk files, credentials and backups are excluded from source and deployment uploads", () => {
  for (const file of [".gitignore", ".vercelignore"]) {
    const rules = readFileSync(file, "utf8").split(/\r?\n/);
    expect(rules).toEqual(
      expect.arrayContaining([".desk-private/", ".env*", "*.desk-backup.json"]),
    );
  }
});

test("production Next.js file traces contain no private workspace files", () => {
  const traces = globSync(".next/**/*.nft.json", {
    exclude: [".next/dev/**", ".next/cache/**"],
  });
  test.skip(!traces.length, "Requires a production Next.js build.");
  for (const trace of traces) {
    const files: string[] = JSON.parse(readFileSync(trace, "utf8")).files;
    expect(
      files.some((file) =>
        /(^|\/)\.desk-private\/|(^|\/)\.env(\.|$)|\.desk-backup\.json$/.test(
          file,
        ),
      ),
      trace,
    ).toBe(false);
  }
});

test("private Insights follows planner edits and ignores meals across reloads", async ({
  page,
  request,
  store,
}) => {
  // Match the desk's wall clock even if this test runs near midnight.
  await page.clock.setFixedTime(new Date("2027-03-01T17:00:00Z"));
  const document = sample("Studio visit");
  document.data.items[0].date = "2027-03-01";
  document.data.items.push({
    ...document.data.items[0],
    id: "next-studio-plan",
    title: "Check in",
    start: 755,
  });
  const saved = await request.put(api, {
    headers: store.headers,
    data: { version: store.initial.version, document },
  });
  expect(saved.status()).toBe(200);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const time = page.getByRole("region", { name: "Planner time" });
  await page.goto("/?live=1");
  await button("Insights").click();
  await expect(time).toContainText("Example");
  await expect(time.locator("strong")).toHaveText("2h 35m");
  await expect(time).toContainText("next item");
  await expect(time.locator("li")).toHaveCSS("--edge", "#abc123");
  await button("Planner").click();
  await button("Edit Check in").click();
  await page.getByLabel("Start", { exact: true }).fill("11:20");
  await button("Save changes").click();
  await expect.poll(() => store.read().document.data.items[1].start).toBe(680);
  expect(store.read().document.data.items[0].end).toBeNull();
  await page.reload();
  await button("Insights").click();
  await expect(time.locator("strong")).toHaveText("1h 20m");
  await button("Planner").click();
  await button("Edit Studio visit").click();
  await expect(page.getByLabel("End", { exact: true })).toHaveValue("");
  await page.getByLabel("End", { exact: true }).fill("10:30");
  await button("Save changes").click();
  await button("Logs").click();
  await button("Meals").click();
  await page.getByLabel("Meal", { exact: true }).fill("Salad");
  await button("Log meal").click();
  await expect
    .poll(() => store.read().document.data.logs)
    .toContainEqual(expect.objectContaining({ title: "Salad", meal: "Meal" }));
  await page.reload();
  await button("Insights").click();
  await expect(time.locator("strong")).toHaveText("30m");
  await expect(time).toContainText("scheduled");
  await expect(time).not.toContainText("Auto end");
  expect(store.read().document.data.items[0].end).toBe(630);
  await button("Logs").click();
  await expect(button("Edit Salad")).toBeVisible();
});

test("two browser contexts sync on focus, keep drafts and reject stale edits", async ({
  browser,
  baseURL,
  store,
}) => {
  const first = await browser.newContext({
    baseURL,
    timezoneId: "America/Toronto",
  });
  const second = await browser.newContext({
    baseURL,
    timezoneId: "America/Toronto",
  });
  const laptop = await first.newPage(),
    mobile = await second.newPage();
  try {
    await mobile.setViewportSize({ width: 390, height: 840 });
    for (const page of [laptop, mobile]) {
      await page.goto("/?live=1");
      await expect(page.locator(".tl-split")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Edit Prep demo" }),
      ).toHaveCount(0);
      await expect(page.locator(".time-marker")).toHaveAttribute(
        "datetime",
        /^\d{4}-\d{2}-\d{2}T\d\d:\d\d/,
      );
    }
    const add = async (page: typeof laptop, title: string) => {
      await page.getByRole("button", { name: "Quick add" }).click();
      await page.locator(".ei-title input").fill(title);
      const response = page.waitForResponse(
        (r) => r.url().endsWith("/api/desk") && r.request().method() === "PUT",
      );
      await page
        .locator(".ei")
        .getByRole("button", { name: "Add item", exact: true })
        .click();
      return (await response).status();
    };
    expect(await add(laptop, "Bring a book")).toBe(200);
    await mobile.bringToFront();
    await mobile.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(
      mobile.getByRole("button", { name: "Edit Bring a book" }),
    ).toBeVisible();
    await mobile.getByRole("button", { name: "Quick add" }).click();
    await mobile.locator(".ei-title input").fill("Unsaved on phone");
    await laptop.bringToFront();
    expect(await add(laptop, "Second change")).toBe(200);
    await mobile.bringToFront();
    await expect(mobile.locator(".ei-title input")).toHaveValue(
      "Unsaved on phone",
    );
    await mobile
      .locator(".ei")
      .getByRole("button", { name: "Add item", exact: true })
      .click();
    await expect(
      mobile.getByRole("alert").filter({ hasText: "newer version" }),
    ).toBeVisible();
    const written = JSON.stringify(store.read());
    expect(written).toContain("Second change");
    expect(written).not.toContain("Unsaved on phone");
    expect(
      await mobile.evaluate(() =>
        localStorage.getItem("sunnys-desk:planner-v1"),
      ),
    ).toBeNull();
  } finally {
    await first.close();
    await second.close();
  }
});
