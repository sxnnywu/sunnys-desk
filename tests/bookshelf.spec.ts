import { expect, test, type Locator, type Page } from "@playwright/test";
import type { BookCover, CoverEntry } from "../lib/bookCovers";
import { emptyExtras } from "../lib/extrasData";
import type { Reading } from "../lib/shelf";

test.use({ timezoneId: "America/Toronto" });

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
const rail = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
const book = (title: string, fields: Partial<Reading> = {}): Reading => ({
  id: title.toLowerCase().replaceAll(" ", "-"),
  title,
  category: "Books",
  status: "Saved",
  savedOn: "2027-02-01",
  tags: [],
  ...fields,
});
const art = (title: string, id = "123"): BookCover => ({
  title,
  source: "openlibrary",
  id,
  author: "Test Author",
});

async function openShelf(page: Page) {
  await page.goto("/?live=1");
  if (page.viewportSize()!.width < 700)
    await button(page, "Navigation").click();
  await button(page.getByRole("navigation"), "Shelf").click();
  await expect(
    page.getByRole("heading", { name: "Books", exact: true }),
  ).toBeVisible();
}

async function checkIndex(page: Page, trigger: () => Promise<unknown>) {
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "GET" &&
        new URL(r.url()).pathname === "/api/book-covers",
    ),
    trigger(),
  ]);
  return {
    sent: res.request().headers()["if-none-match"],
    status: res.status(),
  };
}

const showTab = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

// The desk and its separate cover index are both in memory. No requests
// to the owner API, Open Library or Google Books should leave the browser.
async function setup(page: Page, delayFirstRead?: Promise<void>) {
  await page.clock.setFixedTime(new Date("2027-03-01T17:00:00Z"));
  const state = {
    version: 1,
    writes: 0,
    coversAllowed: true,
    coverVersion: 1,
    entries: new Map<string, CoverEntry>(),
    shelf: [
      book("Field Notes", {
        status: "In progress",
        notes: "First page\nOne more thought",
      }),
      book("Tides", { status: "In progress" }),
      book("Cities", { status: "Up next", queuePosition: 1 }),
      book("Episode", {
        category: "Podcasts",
        status: "Up next",
        queuePosition: 2,
      }),
      book("Waves", { status: "Up next", queuePosition: 3 }),
      ...Array.from({ length: 40 }, (_, i) => book("Volume " + (i + 1))),
    ],
  };
  const { entries } = state;
  for (const { id, title, category } of state.shelf) {
    if (category === "Books")
      entries.set(id, {
        id,
        title,
        cover: art(title, title === "Waves" ? "404" : "123"),
      });
  }
  await page.route(
    /^https:\/\/(covers\.openlibrary\.org|books\.google\.com)\//,
    (route) => {
      if (route.request().url().includes("/404-"))
        return route.fulfill({ status: 404 });
      return route.fulfill({
        headers: { "Access-Control-Allow-Origin": "*" },
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="140"><rect width="100" height="140" fill="teal"/></svg>',
      });
    },
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    const json = (data: object) => route.fulfill({ json: data });
    if (path === "/api/desk") {
      if (req.method() === "PUT") {
        const body = req.postDataJSON();
        if (body.version !== String(state.version))
          return route.fulfill({ status: 409, json: {} });
        state.writes++;
        state.shelf = body.document.extras.shelf;
        return json({ version: String(++state.version) });
      }
      const version = String(state.version);
      if (req.headers()["x-current-version"] === version)
        return route.fulfill({ status: 204 });
      return json({
        version,
        local: false,
        document: {
          schema: 1,
          timeZone: "America/Toronto",
          prefs: {
            look: { theme: "timeline", mode: "split" },
            favorites: [],
            categories: [{ name: "Example", color: "#abc123" }],
          },
          data: { items: [], logs: [], series: [], boundaries: [] },
          extras: { ...emptyExtras, shelf: state.shelf },
        },
      });
    }
    if (path === "/api/book-covers") {
      if (!state.coversAllowed) return route.fulfill({ status: 403, json: {} });
      if (req.method() === "GET") {
        const ETag = `"covers-${state.coverVersion}"`;
        const headers = {
          ETag,
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        };
        if (req.headers()["if-none-match"] === ETag)
          return route.fulfill({ status: 304, headers });
        const body = { entries: [...entries.values()] };
        if (delayFirstRead) {
          const delay = delayFirstRead;
          delayFirstRead = undefined;
          await delay;
        }
        return route.fulfill({ headers, json: body });
      }
      const { action, id, title, cover } = req.postDataJSON();
      if (
        !state.shelf.some(
          (r) => r.id === id && r.title === title && r.category === "Books",
        )
      )
        return route.fulfill({ status: 409, json: {} });
      if (action === "search")
        return json({ choices: [art(title), art(title, "456")] });
      if (action === "select" || action === "discover") {
        const entry: CoverEntry =
          action === "select"
            ? { id, title, cover, manual: true }
            : { id, title, cover: art(title, "789") };
        entries.set(id, entry);
        state.coverVersion++;
        return json({ entry });
      }
    }
    return route.fulfill({ status: 403, json: {} });
  });
  await openShelf(page);
  return state;
}

test("the three bookshelves share one screen, with real jackets, illustrated fallbacks and access to all media", async ({
  page,
}) => {
  await setup(page);
  for (const name of ["Currently reading", "Up next", "To be read"]) {
    await expect(rail(page, name)).toBeInViewport({ ratio: 1 });
  }
  const jacket = button(page, "Field Notes").locator("img");
  await expect(jacket).toHaveJSProperty("naturalWidth", 100);
  await expect(jacket).toHaveCSS("opacity", "1");
  await expect(jacket).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect(button(page, "Waves").locator("img")).toHaveCount(0);
  await expect(button(page, "Waves").locator("svg")).toBeVisible();
  await expect(button(page, "Episode")).toHaveCount(0);
  await button(page, "All media").click();
  await expect(button(page, "Episode")).toBeVisible();
  await button(page, "Books").click();
  await expect(button(page, "Field Notes")).toBeVisible();
});

test("reopening Books reuses unchanged covers and returning to the tab picks up a new edition", async ({
  page,
}) => {
  const state = await setup(page);
  const jacket = button(page, "Field Notes").locator("img");
  await expect(jacket).toHaveJSProperty("naturalWidth", 100);
  await button(page, "All media").click();
  expect(await checkIndex(page, () => button(page, "Books").click())).toEqual({
    sent: '"covers-1"',
    status: 304,
  });
  await expect(jacket).toHaveJSProperty("naturalWidth", 100);
  await expect(jacket).toHaveCSS("opacity", "1");

  const current = state.entries.get("field-notes")!;
  state.entries.set(current.id, {
    ...current,
    cover: art(current.title, "987"),
  });
  state.coverVersion++;
  expect(await checkIndex(page, () => showTab(page))).toEqual({
    sent: '"covers-1"',
    status: 200,
  });
  await expect(jacket).toHaveAttribute("src", /\/987-M\.jpg/);
  expect(await checkIndex(page, () => showTab(page))).toEqual({
    sent: '"covers-2"',
    status: 304,
  });
  await expect(jacket).toHaveAttribute("src", /\/987-M\.jpg/);
  expect(state.writes).toBe(0);
});

test("a forbidden cover check clears the displayed art and its cached validator", async ({
  page,
}) => {
  const state = await setup(page);
  const current = button(page, "Field Notes");
  await expect(current.locator("img")).toHaveJSProperty("naturalWidth", 100);
  state.coversAllowed = false;
  expect(await checkIndex(page, () => showTab(page))).toEqual({
    sent: '"covers-1"',
    status: 403,
  });
  await expect(current.locator("img")).toHaveCount(0);
  await expect(current.locator("svg")).toBeVisible();
  state.coversAllowed = true;
  await button(page, "All media").click();
  expect(await checkIndex(page, () => button(page, "Books").click())).toEqual({
    sent: undefined,
    status: 200,
  });
  await expect(current.locator("img")).toHaveJSProperty("naturalWidth", 100);
});

test("book queue positions respect other media, notes persist, and finishing is reversible", async ({
  page,
}) => {
  const state = await setup(page);
  const current = rail(page, "Currently reading"),
    queue = rail(page, "Up next");
  const dialog = page.getByRole("dialog", { name: "Volume 1" });
  const saved = () => state.shelf.find((r) => r.title === "Volume 1");
  await button(page, "Volume 1").click();
  await button(dialog, "Add to Up next").click();
  await expect(button(queue, "Volume 1")).toBeVisible();
  await expect.poll(() => saved()?.queuePosition).toBe(4);
  await button(queue, "Volume 1").click();
  await button(dialog, "Earlier").click();
  await button(dialog, "Earlier").click();
  await expect.poll(() => saved()?.queuePosition).toBe(1);
  await button(dialog, "Start reading").click();
  await expect(button(current, "Volume 1")).toBeVisible();
  await button(current, "Add note").click();
  await expect(dialog.getByLabel("My notes")).toBeFocused();
  await dialog
    .getByLabel("My notes")
    .fill("An earlier idea\nThe latest thought");
  await button(dialog, "Save note").click();
  await expect(current).toContainText("The latest thought");
  await expect(current).not.toContainText("An earlier idea");
  await button(current, "Finish").click();
  await expect
    .poll(saved)
    .toMatchObject({ status: "Finished", finishedOn: "2027-03-01" });
  await button(page, "Undo").click();
  await expect.poll(saved).toMatchObject({
    status: "In progress",
    notes: "An earlier idea\nThe latest thought",
  });
  expect(saved()?.finishedOn).toBeUndefined();
  expect(state.shelf.find((r) => r.title === "Episode")).toMatchObject({
    status: "Up next",
    queuePosition: 2,
  });
});

test("choosing a cover during a slow initial index read keeps the other covers", async ({
  page,
}) => {
  const delayed = Promise.withResolvers<void>();
  const started = page.waitForRequest("**/api/book-covers");
  await setup(page, delayed.promise);
  await started;
  await button(page, "Field Notes").click();
  await button(page, "Change cover").click();
  await button(page, "Choose cover 2 · Field Notes · Test Author").click();
  await expect(button(page, "Change cover")).toBeVisible();
  await button(page, "Close").click();
  const selected = button(page, "Field Notes").locator("img");
  await expect(selected).toHaveAttribute("src", /\/456-M\.jpg/);
  delayed.resolve();
  await expect(button(page, "Volume 1").locator("img")).toHaveJSProperty(
    "naturalWidth",
    100,
  );
  await expect(selected).toHaveAttribute("src", /\/456-M\.jpg/);
});

test("a manual edition survives reload and does not rewrite the desk", async ({
  page,
}) => {
  const state = await setup(page);
  await button(page, "Field Notes").click();
  await button(page, "Change cover").click();
  await button(page, "Choose cover 2 · Field Notes · Test Author").click();
  await expect(button(page, "Change cover")).toBeVisible();
  await button(page, "Close").click();
  const cover = button(page, "Field Notes").locator("img");
  await expect(cover).toHaveAttribute("src", /\/456-M\.jpg/);
  // Selecting an edition only returned one entry. The old validator cannot
  // describe the edited index until the server supplies a complete snapshot.
  expect(await checkIndex(page, () => showTab(page))).toEqual({
    sent: undefined,
    status: 200,
  });
  await expect(cover).toHaveAttribute("src", /\/456-M\.jpg/);
  await openShelf(page);
  await expect(cover).toHaveAttribute("src", /\/456-M\.jpg/);
  await button(page, "Field Notes").click();
  await button(page, "Change cover").click();
  await button(page, "Use illustrated cover").click();
  await expect(button(page, "Change cover")).toBeVisible();
  await button(page, "Close").click();
  await expect(cover).toHaveCount(0);
  await expect(button(page, "Field Notes").locator("svg")).toBeVisible();
  expect(state.writes).toBe(0);
});

test("a remote book and its cover arrive after a note draft is safely dismissed", async ({
  page,
}) => {
  const state = await setup(page);
  await button(page, "Add note").click();
  const notes = page.getByLabel("My notes");
  await notes.fill("Still writing");
  state.shelf.unshift(book("New arrival", { savedOn: "2027-03-01" }));
  state.version++;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.keyboard.press("Escape");
  await button(page, "Keep editing").click();
  await expect(notes).toHaveValue("Still writing");
  await button(page, "Close").click();
  await button(page, "Discard edits").click();
  const item = button(page, "New arrival");
  await expect(item).toBeVisible({ timeout: 7500 });
  await expect(item.locator("img")).toHaveAttribute("src", /\/789-M\.jpg/);
  expect(state.writes).toBe(0);
});

test.describe("phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("swipe one shelf, browse a large TBR, then add a book by title alone", async ({
    page,
  }) => {
    const state = await setup(page);
    const tbr = rail(page, "To be read");
    await expect(tbr).toBeInViewport({ ratio: 1 });
    await expect(button(tbr, "Volume 4")).toBeVisible();
    await expect(button(tbr, "Volume 5")).toHaveCount(0);
    const touch = await page.context().newCDPSession(page);
    const pos = (await button(page, "Field Notes").boundingBox())!;
    const y = pos.y + pos.height / 2;
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: pos.x + pos.width - 10, y }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: pos.x + 5, y }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await touch.detach();
    await expect(button(page, "Tides")).toBeVisible();
    await expect(button(tbr, "Volume 1")).toBeVisible();
    await button(tbr, "See all · To be read").tap();
    await button(page, "Show 5 more").tap();
    await expect(button(page.getByRole("dialog"), "Volume 40")).toBeVisible();
    await button(page, "Close").tap();
    await button(page, "Add book").tap();
    await page.getByLabel("Book title").fill("New book");
    await page.getByLabel("Book title").press("Enter");
    await expect(button(tbr, "New book")).toBeVisible();
    await expect
      .poll(() => state.shelf[0])
      .toMatchObject({ title: "New book", category: "Books", status: "Saved" });
    await expect(button(tbr, "New book").locator("img")).toHaveJSProperty(
      "naturalWidth",
      100,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});
