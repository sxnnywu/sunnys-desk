import { test, expect } from "@playwright/test";
import { emptyExtras } from "../lib/extrasData";
import type { Reading } from "../lib/shelf";

test.use({ storageState: { cookies: [], origins: [] } });

test("podcasts load only visible covers, reuse them, and never hand private fields to a preview host", async ({
  page,
  baseURL,
}) => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAwCAIAAAD/zu84AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAASklEQVRYhe3YwQkAMAxC0Y7iiI7g6J2i0MOD3AMhUX9O1qd1NJgR1RbFoZVUhJqO4YRlTqqo4DXRsdJ1AEghVFDmgHi8Evbxt+UCl9ZgWxRqAioAAAAASUVORK5CYII=",
    "base64",
  );
  const shelf: Reading[] = Array.from({ length: 48 }, (_, i) => ({
    id: "private-" + i,
    category: "Podcasts",
    title: "Example " + i,
    description: "Private link https://ignored.example.test",
    notes: "Private scribble",
    tags: ["Private"],
    status: i === 0 ? "In progress" : "Saved",
    savedOn: "2026-02-20",
  }));
  shelf.push({
    id: "video",
    category: "Videos",
    title: "Video example",
    description: "https://youtu.be/abcdefghij1?si=PRIVATE",
    status: "Saved",
    tags: [],
  });
  const origin = new URL(baseURL!).origin;
  const seen: string[] = [],
    blocked: string[] = [];
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== origin) {
      blocked.push(url.origin);
      return route.abort();
    }
    if (url.pathname === "/api/shelf-media") {
      const body = req.postData() ?? "";
      seen.push(body);
      return route.fulfill({
        headers: { "X-Apple-Podcast-Id": "4321" },
        contentType: "image/png",
        body: png,
      });
    }
    if (url.pathname === "/api/desk" && req.method() === "GET") {
      if (req.headers()["x-current-version"])
        return route.fulfill({ status: 204 });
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
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 403 });
    return route.continue();
  });
  await page.goto("/?live=1");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Shelf", exact: true })
    .click();
  const formats = page.getByRole("group", { name: "Shelf formats" });
  await formats.getByRole("button", { name: "Podcasts", exact: true }).click();
  const first = page.getByRole("button", { name: "Example 0", exact: true });
  await expect(first.locator("img")).toHaveCSS("opacity", "1");
  expect(seen.length).toBeLessThan(48);
  const last = page.locator(".sv-albums .sv-album").last();
  await expect(last.locator("img")).toHaveCount(0);
  await first.click();
  await expect(
    page.getByRole("link", { name: /Apple Podcasts/ }),
  ).toHaveAttribute("href", "https://podcasts.apple.com/podcast/id4321");
  await page.keyboard.press("Escape");
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator("img")).toHaveCSS("opacity", "1");
  await formats.getByRole("button", { name: "Resources", exact: true }).click();
  await expect(
    page
      .getByRole("button", { name: "Video example", exact: true })
      .locator("img"),
  ).toHaveCSS("opacity", "1");
  await formats.getByRole("button", { name: "Podcasts", exact: true }).click();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("img")).toHaveCSS("opacity", "1");
  expect(seen).toContain(
    JSON.stringify({ source: "youtube", id: "abcdefghij1" }),
  );
  expect(seen.filter((raw) => JSON.parse(raw).id === "Example 0")).toHaveLength(
    1,
  );
  expect(seen.join(" ")).not.toMatch(/private|ignored/i);
  expect(blocked).toEqual([]);
});
