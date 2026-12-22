import { expect, test, type Locator, type Page } from "@playwright/test";
import { emptyExtras } from "../lib/extrasData";
import { migrateShelf, type Reading } from "../lib/shelf";

test.use({
  timezoneId: "America/Toronto",
  storageState: { cookies: [], origins: [] },
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
const item = (
  title: string,
  category: Reading["category"],
  topic: string,
  position?: number,
): Reading => ({
  id: title.toLowerCase().replaceAll(" ", "-"),
  title,
  category,
  savedOn: "2027-02-01",
  tags: [topic],
  status: position ? "Up next" : "Saved",
  queuePosition: position,
});

async function setup(page: Page) {
  // It's already March 2 in UTC, still March 1 in Toronto.
  await page.clock.setFixedTime(new Date("2027-03-02T02:00:00Z"));
  let version = 1;
  let shelf: Reading[] = [
    {
      ...item("Habits", "Books", "Mind", 1),
      tags: ["TBR", "Low priority", "Mind"],
    },
    item("Brain waves", "Podcasts", "Mind", 2),
    item("Oceans", "Books", "Nature", 3),
    item("Birdsong", "Podcasts", "Nature", 4),
    item("What changed?", "Journal prompts", "Mind", 5),
    { ...item("Sleep cycles", "Ideas", "Mind"), tags: ["Rabbitholes", "Mind"] },
    {
      ...item("Clouds", "Rabbit holes", "Nature"),
      status: "Finished",
      finishedOn: "2027-02-14",
    },
    { ...item("Memory", "Articles", "Mind"), status: "In progress" },
    item("Atlas", "Resources", "Nature"),
    item("Deep sea", "Videos", "Nature"),
    item("Botany", "Courses", "Nature"),
  ];
  await page.route("**/api/**", (route) => {
    const req = route.request();
    if (new URL(req.url()).pathname !== "/api/desk")
      return route.fulfill({ status: 403, json: {} });
    if (req.method() === "PUT") {
      const body = req.postDataJSON();
      if (body.version !== String(version))
        return route.fulfill({ status: 409, json: {} });
      shelf = body.document.extras.shelf;
      return route.fulfill({ json: { version: String(++version) } });
    }
    if (req.headers()["x-current-version"] === String(version))
      return route.fulfill({ status: 204 });
    return route.fulfill({
      json: {
        version: String(version),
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
          // GET /api/desk normalizes old format labels before the client sees them.
          extras: { ...emptyExtras, ...migrateShelf({ shelf }) },
        },
      },
    });
  });
  await page.goto("/?live=1");
  if (page.viewportSize()!.width < 700)
    await button(page, "Navigation").click();
  await button(page.getByRole("navigation"), "Shelf").click();
  await expect(
    page.getByRole("heading", { name: "Books", exact: true }),
  ).toBeVisible();
  return () => shelf;
}

for (const width of [1366, 390]) {
  test(
    "topics mix all five formats and support format and status filters at " +
      width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await setup(page);
      await button(page, "By topic").click();
      const topics = page.getByRole("group", { name: "Shelf topics" });
      await expect(topics).not.toContainText(/Low priority|TBR|Rabbitholes/);
      await button(
        page.getByRole("group", { name: "Shelf topics" }),
        "Mind",
      ).click();
      const mosaic = page.locator(".sv-mosaic");
      const cards = mosaic.getByRole("button");
      await expect(cards).toHaveCount(5);
      for (const title of [
        "Habits",
        "Brain waves",
        "What changed?",
        "Sleep cycles",
        "Memory",
      ])
        await expect(button(mosaic, title)).toBeVisible();
      if (width < 700)
        await page.getByLabel("Filter by format").selectOption("Resources");
      else
        await page
          .getByRole("group", { name: "Topic formats" })
          .getByRole("button", { name: /^Resources/ })
          .click();
      await expect(cards).toHaveCount(1);
      await expect(cards).toHaveAccessibleName("Memory");
      await page.getByLabel("Filter by status").selectOption("Saved");
      await expect(cards).toHaveCount(0);
      await button(page, "Clear filters").click();
      await expect(cards).toHaveCount(5);
    },
  );
}

test("marking a prompt used saves the local date and undo restores its queue spot", async ({
  page,
}) => {
  const shelf = await setup(page);
  const prompt = () => shelf().find((x) => x.category === "Journal prompts");
  const before = prompt();
  await button(page, "Journal prompts").click();
  await button(page, "Mark used today").click();
  await expect(page.getByTitle("Edit date")).toHaveText("Used on Mar 1, 2027");
  await expect
    .poll(prompt)
    .toMatchObject({ status: "Finished", finishedOn: "2027-03-01" });
  await button(page, "Undo").click();
  await expect.poll(prompt).toEqual(before);
  await expect(button(page, "Mark used today")).toBeVisible();
});

test("reordering podcasts respects positions in the shared queue with interleaved books", async ({
  page,
}) => {
  const shelf = await setup(page);
  await button(page, "Podcasts").click();
  await button(page, "Reorder").click();
  await button(page, "Move Birdsong up").click();
  await expect(button(page, "Move Birdsong up")).toBeDisabled();
  await expect
    .poll(() =>
      shelf()
        .filter((x) => x.status === "Up next")
        .sort((a, b) => a.queuePosition! - b.queuePosition!)
        .map((x) => [x.title, x.queuePosition]),
    )
    .toEqual([
      ["Habits", 1],
      ["Birdsong", 2],
      ["Brain waves", 3],
      ["Oceans", 4],
      ["What changed?", 5],
    ]);
});

test("rabbit holes include explored questions and resources filter by type", async ({
  page,
}) => {
  await setup(page);
  await button(page, "Rabbit holes").click();
  await expect(button(page, "Sleep cycles")).toBeVisible();
  await expect(button(page, "Sleep cycles")).not.toContainText("Rabbitholes");
  await expect(button(page, "Clouds")).toContainText("Explored");
  await expect(page.getByRole("region", { name: "Up next" })).toHaveCount(0);
  await button(
    page.getByRole("group", { name: "Rabbit hole topics" }),
    "Nature",
  ).click();
  await expect(button(page, "Sleep cycles")).toHaveCount(0);
  await expect(button(page, "Clouds")).toBeVisible();
  await button(page, "Resources").click();
  const types = page.getByRole("group", { name: "Resource types" });
  const cards = page.locator(".sv-resources").getByRole("button");
  await expect(cards).toHaveCount(4);
  for (const [kind, title] of Object.entries({
    Articles: "Memory",
    YouTube: "Deep sea",
    Websites: "Atlas",
    Courses: "Botany",
  })) {
    await button(types, kind).click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toHaveAccessibleName(title);
  }
});
