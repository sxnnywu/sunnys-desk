import { expect, test, type Page } from "@playwright/test";
import { coverUrl, type BookCover } from "../lib/bookCovers";
import { emptyExtras } from "../lib/extrasData";
import type { Reading } from "../lib/shelf";
import { thumbnailStore } from "../app/thumbnailCache";

// Reload must return to the intercepted owner view even after the app
// removes the initial ?live=1 query string.
test.use({ storageState: { cookies: [], origins: [] } });

// A 32 × 48 PNG, large enough to pass the empty-thumbnail check.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAwCAIAAAD/zu84AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAASklEQVRYhe3YwQkAMAxC0Y7iiI7g6J2i0MOD3AMhUX9O1qd1NJgR1RbFoZVUhJqO4YRlTqqo4DXRsdJ1AEghVFDmgHi8Evbxt+UCl9ZgWxRqAioAAAAASUVORK5CYII=",
  "base64",
);
const shelf: Reading[] = Array.from({ length: 70 }, (_, i) => ({
  id: "test-" + i,
  title: "Volume " + (i + 1),
  category: "Books",
  status: "Saved",
  savedOn: "2027-02-01",
  tags: [],
}));
const entries = shelf.map(({ id, title }, i) => {
  const cover: BookCover =
    i % 2
      ? { source: "google", id: "testBook_" + i, title }
      : { source: "openlibrary", id: String(5000 + i), title };
  return { id, title, cover };
});
const providers = new Map(entries.map((e, i) => [coverUrl(e.cover), i + 1]));
const tag = '"image-fixture"';

async function fixture(page: Page, baseURL: string, missing?: number) {
  const origin = new URL(baseURL).origin;
  const requests: number[] = [];
  const blocked: string[] = [];
  const indexReads: (string | undefined)[] = [];
  // Routing disables the normal HTTP cache, isolating application cache hits.
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const number = providers.get(url.href);
    if (number && req.method() === "GET") {
      requests.push(number);
      return route.fulfill({
        status: number === missing ? 404 : 200,
        headers: {
          "access-control-allow-origin": "*",
          "cache-control": "public, max-age=10800",
        },
        contentType: "image/png",
        body: number === missing ? "" : png,
      });
    }
    if (url.origin === origin && req.method() === "GET") {
      if (url.pathname === "/api/desk")
        return route.fulfill({
          json: {
            version: "1",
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
              extras: { ...emptyExtras, shelf },
            },
          },
        });
      if (url.pathname === "/api/book-covers") {
        const previous = req.headers()["if-none-match"];
        indexReads.push(previous);
        const headers = { etag: tag, "cache-control": "private, no-store" };
        return previous === tag
          ? route.fulfill({ status: 304, headers })
          : route.fulfill({ headers, json: { entries } });
      }
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 403 });
      return route.continue();
    }
    blocked.push(req.method() + " " + url.origin + url.pathname);
    return route.abort();
  });
  await page.goto("/?live=1");
  return { requests, blocked, indexReads };
}

async function openBooks(page: Page) {
  if (page.viewportSize()!.width < 700)
    await page.getByRole("button", { name: "Navigation", exact: true }).click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Shelf", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Books", exact: true }),
  ).toBeVisible();
}

for (const [width, height, count] of [
  [1366, 900, 7],
  [390, 844, 4],
]) {
  test(`expanded TBR at ${width}px only fetches near the dialog, then reuses covers after navigation and reload`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height });
    const { requests, blocked, indexReads } = await fixture(page, baseURL!);
    expect(requests).toEqual([]);
    await openBooks(page);
    const rail = page.getByRole("region", { name: "To be read" });
    const loaded = rail.locator(".bj-jacket img");
    const checkRail = () =>
      expect
        .poll(() =>
          loaded.evaluateAll(
            (els) =>
              els.filter((e) => (e as HTMLImageElement).naturalWidth === 32)
                .length,
          ),
        )
        .toBe(count);
    await checkRail();
    expect(requests).toHaveLength(count);
    await page.getByRole("button", { name: "All media", exact: true }).click();
    await page.getByRole("button", { name: "Books", exact: true }).click();
    await checkRail();
    await expect.poll(() => indexReads).toContain(tag);
    expect(requests.every((number) => number <= count)).toBe(true);
    await rail.getByRole("button", { name: "See all · To be read" }).click();
    const dialog = page.getByRole("dialog");
    const image = (n: number) =>
      dialog
        .getByRole("button", { name: "Volume " + n, exact: true })
        .locator("img");
    await expect(dialog.locator(".bs-grid button")).toHaveCount(35);
    await expect(image(8)).toHaveJSProperty("naturalWidth", 32);
    expect(requests.length).toBeLessThan(35);
    expect(requests).not.toContain(35);
    await expect(image(35)).toHaveCount(0);
    await dialog.getByRole("button", { name: "Show 35 more" }).click();
    await expect(image(35)).toHaveJSProperty("naturalWidth", 32);
    await expect(image(70)).toHaveCount(0);
    await dialog
      .getByRole("button", { name: "Volume 70", exact: true })
      .scrollIntoViewIfNeeded();
    await expect(image(70)).toHaveJSProperty("naturalWidth", 32);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // Google thumbnails use the browser's private HTTP cache, disabled by
    // Playwright routing. Only Open Library is stored in the app cache.
    const openLibraryDownloads = () =>
      requests.filter((n) => entries[n - 1].cover.source === "openlibrary")
        .length;
    const downloads = openLibraryDownloads();
    await page.getByRole("button", { name: "All media", exact: true }).click();
    await page.getByRole("button", { name: "Books", exact: true }).click();
    await checkRail();
    await expect.poll(() => indexReads).toContain(tag);
    expect(openLibraryDownloads()).toBe(downloads);
    await page.reload();
    await openBooks(page);
    await checkRail();
    expect(openLibraryDownloads()).toBe(downloads);
    expect(blocked).toEqual([]);
  });
}

test("a stale thumbnail is refreshed without refetching its neighbors", async ({
  page,
  baseURL,
}) => {
  const { requests, blocked } = await fixture(page, baseURL!);
  await openBooks(page);
  const image = (n: number) =>
    page
      .getByRole("button", { name: "Volume " + n, exact: true })
      .locator("img");
  await expect(image(1)).toHaveJSProperty("naturalWidth", 32);
  await expect(image(3)).toHaveJSProperty("naturalWidth", 32);
  await expect
    .poll(() =>
      page.evaluate(
        async (name) => (await (await caches.open(name)).keys()).length,
        thumbnailStore,
      ),
    )
    .toBe(4);
  await page.evaluate(
    async ({ name, key }) => {
      const cache = await caches.open(name);
      const entry = await cache.match(key);
      if (!entry) throw Error("Missing test thumbnail");
      await cache.put(
        key,
        new Response(await entry.blob(), { headers: { "x-expires": "1" } }),
      );
    },
    { name: thumbnailStore, key: coverUrl(entries[0].cover) },
  );
  await page.reload();
  await openBooks(page);
  await expect(image(1)).toHaveJSProperty("naturalWidth", 32);
  await expect(image(3)).toHaveJSProperty("naturalWidth", 32);
  expect(requests.filter((n) => n === 1)).toHaveLength(2);
  expect(requests.filter((n) => n === 3)).toHaveLength(1);
  expect(blocked).toEqual([]);
});

test("when browser storage is unavailable, valid covers load and missing art keeps its illustration", async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "caches", { value: undefined }),
  );
  const { requests, blocked } = await fixture(page, baseURL!, 1);
  await openBooks(page);
  const first = page.getByRole("button", { name: "Volume 1", exact: true });
  await expect(
    page.getByRole("button", { name: "Volume 2", exact: true }).locator("img"),
  ).toHaveJSProperty("naturalWidth", 32);
  await expect.poll(() => requests).toContain(1);
  await expect(first.locator("img")).toHaveCount(0);
  await expect(first.locator("svg")).toBeVisible();
  expect(blocked).toEqual([]);
});
