import { expect, test, type Page } from "@playwright/test";
import { emptyExtras } from "../lib/extrasData";

// Keep the live view after the app consumes URL options, even on localhost.
test.use({ storageState: { cookies: [], origins: [] } });

async function desk(page: Page) {
  const writes: string[] = [];
  await page.route("**/api/**", (route) => {
    const req = route.request();
    if (req.method() !== "GET") {
      writes.push(req.method() + " " + new URL(req.url()).pathname);
      return route.fulfill({ status: 403 });
    }
    if (new URL(req.url()).pathname !== "/api/desk")
      return route.fulfill({ json: {} });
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
          extras: emptyExtras,
        },
      },
    });
  });
  await page.goto("/");
  return writes;
}

const current = (page: Page) =>
  page.locator('header nav [aria-current="page"]');
async function choose(page: Page, name: string) {
  if (page.viewportSize()!.width < 700)
    await page.getByRole("button", { name: "Navigation", exact: true }).click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name, exact: true })
    .click();
  await expect(current(page)).toHaveText(name);
}

for (const width of [1366, 390]) {
  test(`all four sections survive a refresh at ${width}px without saving the desk`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const writes = await desk(page);
    await expect(current(page)).toHaveText("Planner");
    for (const section of ["Shelf", "Logs", "Insights", "Planner"]) {
      await choose(page, section);
      await page.reload();
      await expect(current(page)).toHaveText(section);
      if (section !== "Planner")
        await expect(
          page.getByRole("heading", { name: section, exact: true }).first(),
        ).toBeVisible();
    }
    expect(writes).toEqual([]);
  });
}

test("separate tabs keep their own section and explicit planner links win", async ({
  page,
  context,
}) => {
  await desk(page);
  await choose(page, "Shelf");
  const second = await context.newPage();
  await desk(second);
  await expect(current(second)).toHaveText("Planner");
  await choose(second, "Logs");
  await page.reload();
  await expect(current(page)).toHaveText("Shelf");
  await second.reload();
  await expect(current(second)).toHaveText("Logs");
  await second.goto("/?mode=split");
  await expect(current(second)).toHaveText("Planner");
});

test("invalid or unavailable session storage leaves navigation usable", async ({
  page,
}) => {
  await desk(page);
  await expect(current(page)).toHaveText("Planner");
  await page.evaluate(() =>
    sessionStorage.setItem("sunnys-desk:page", "constructor"),
  );
  await page.reload();
  await expect(current(page)).toHaveText("Planner");
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new Error("Blocked");
      },
    });
  });
  await page.reload();
  await choose(page, "Insights");
  await expect(
    page.getByRole("heading", { name: "Insights", exact: true }),
  ).toBeVisible();
});
