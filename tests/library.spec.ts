import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function shelf(page: Page) {
  await page.goto("/");
  await expect(button(page, "Desk settings")).toBeVisible();
  if (await button(page, "Navigation").isVisible())
    await button(page, "Navigation").click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Shelf", exact: true })
    .click();
  await expect(button(page, "Paste a list")).toBeVisible();
}

test("paste a library, skip duplicates, search beyond the first page and undo", async ({
  page,
}) => {
  await shelf(page);
  await button(page, "Paste a list").click();
  const paste = page.getByRole("dialog", { name: "Paste a list" });
  const books = Array.from(
    { length: 140 },
    (_, i) => "Volume " + i + "\tAuthor " + i,
  );
  await paste
    .getByLabel("Titles or links")
    .fill(
      [
        ...books,
        "Volume 5",
        "Volume 0\tAuthor 0",
        "https://user:pass@example.org/",
      ].join("\n"),
    );
  await expect(paste).toContainText("140 ready · 3 skipped");
  await button(page, "Review skipped").click();
  await expect(paste.getByRole("listitem")).toHaveCount(3);
  await button(page, "Add 140 items").click();
  await expect(page.locator(".sh-table tbody tr")).toHaveCount(30);
  await button(page, "Show 30 more").click();
  await expect(page.locator(".sh-table tbody tr")).toHaveCount(60);
  await page.getByLabel("Search shelf").fill("Author 139");
  await expect(page.locator(".sh-table tbody tr")).toHaveCount(1);
  await expect(page.locator(".sh-paper")).toContainText("Volume 139");
  await button(page, "Filters").click();
  await page.getByLabel("Filter by category").selectOption("Podcasts");
  await expect(page.locator(".sh-paper")).toContainText("No matching items");
  await page.getByLabel("Filter by category").selectOption("Books");
  await button(page, "Undo").click();
  await expect(page.locator(".sh-paper")).not.toContainText("Volume 139");
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Shelf", exact: true })
    .click();
  await expect(page.getByText("Your shelf is empty")).toBeVisible();
});

test("a shelf link can be added to an existing plan and removed after reload", async ({
  page,
}) => {
  await shelf(page);
  const capture = page.getByLabel("Title, link or idea");
  await capture.fill("A brief history of colour");
  await capture.press("Enter");
  await button(page, "Plan A brief history of colour").click();
  const dialog = page.getByRole("dialog", { name: "Plan from shelf" });
  await dialog.getByLabel("Find a plan").fill("Walk");
  await button(page, "Link Walk").click();
  await expect(dialog).toBeHidden();
  await expect(button(page, "Plan A brief history of colour")).toHaveAttribute(
    "title",
    "View linked plans",
  );
  await shelf(page);
  await button(page, "Plan A brief history of colour").click();
  await button(page, "Unlink Walk").click();
  await expect(button(page, "Plan A brief history of colour")).toHaveAttribute(
    "title",
    "Plan from shelf",
  );
});

test("Up next persists drag and keyboard moves, ignores pins and drops started items", async ({
  page,
}) => {
  await shelf(page);
  await button(page, "Paste a list").click();
  const paste = page.getByRole("dialog");
  await paste.getByLabel("Category").selectOption("Podcasts");
  await paste.getByLabel("Status").selectOption("Up next");
  await paste.getByLabel("Titles or links").fill("Morning\nAfternoon\nEvening");
  await button(page, "Add 3 items").click();
  await button(page, "Up next").click();
  const titles = page.locator(".sh-name button");
  await button(page, "Pinned · Evening").click();
  await expect(titles).toHaveText(["Morning", "Afternoon", "Evening"]);
  await button(page, "Move Afternoon").dragTo(button(page, "Move Morning"));
  await expect(titles).toHaveText(["Afternoon", "Morning", "Evening"]);
  await button(page, "Move Evening").press("ArrowUp");
  await expect(titles).toHaveText(["Afternoon", "Evening", "Morning"]);
  await shelf(page);
  await button(page, "Up next").click();
  await expect(titles).toHaveText(["Afternoon", "Evening", "Morning"]);
  await button(page, "Start").first().click();
  await button(page, "Start").first().click();
  await expect(titles).toHaveText(["Morning"]);
  await button(page, "Continue").click();
  await expect(titles).toHaveText(["Evening", "Afternoon"]);
  await page.getByLabel("Status for Evening").selectOption("Paused");
  await expect(button(page, "Evening")).toBeHidden();
  await page.getByText("Paused (1)").click();
  await expect(button(page, "Evening")).toBeVisible();
  await page.getByLabel("Status for Evening").selectOption("Up next");
  await button(page, "Up next").click();
  await expect(titles).toHaveText(["Morning", "Evening"]);
});

test("collections track membership, pins and merges, including on narrow screens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 790 });
  await shelf(page);
  for (const [title, tags] of [
    ["First", ["Science", "Space"]],
    ["Second", ["Science"]],
  ] as const) {
    await page.getByLabel("Title, link or idea").fill(title);
    await button(page, "Add details").click();
    const dialog = page.getByRole("dialog");
    for (const name of tags) {
      const tag = dialog.getByLabel("Tags", { exact: true });
      await tag.fill(name);
      await tag.press("Enter");
    }
    await button(page, "Save item").click();
  }
  await button(page, "Space 1").click();
  const titles = page.locator(".sh-name button");
  await expect(titles).toHaveText(["First"]);
  await button(page, "Manage collections").click();
  await button(page, "Pin Space").click();
  await button(page, "Rename Space").click();
  await page.getByLabel(/Rename .*Space/).fill("Physics");
  await button(page, "Save name").click();
  await button(page, "Merge Science").click();
  await page.getByLabel(/Merge .*Science/).selectOption("Physics");
  await button(page, "Merge collections").click();
  await button(page, "Done").click();
  await shelf(page);
  await button(page, "Physics 2").click();
  await expect(titles).toHaveText(["Second", "First"]);
  await button(page, "Manage collections").click();
  await expect(button(page, "Unpin Physics")).toBeVisible();
  await button(page, "Remove Physics").click();
  await button(page, "Remove tag").click();
  await button(page, "Done").click();
  await expect(titles).toHaveCount(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("old browser shelves keep episode details and notes after migration and reload", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("sunnys-desk:shelf"))
      localStorage.setItem(
        "sunnys-desk:shelf",
        JSON.stringify([
          {
            id: "original",
            kind: "Podcast",
            title: "Campus radio",
            status: "Continue",
            creator: "Alex",
            series: "Spring shows",
            episode: "Episode 8",
            resume: "23:08",
            note: "Listen again",
            url: "https://example.org/radio",
          },
        ]),
      );
  });
  await shelf(page);
  await button(page, "Continue").click();
  await expect(page.locator(".sh-description")).toContainText("23:08");
  await button(page, "Revisit · Campus radio").click();
  await shelf(page);
  await page.getByLabel("Search shelf").fill("Alex Spring Episode 8");
  await button(page, "Filters").click();
  await button(page, "Revisit").click();
  await button(page, "Has notes").click();
  await page.getByLabel("Filter by category").selectOption("Podcasts");
  await page.getByLabel("Filter by status").selectOption("In progress");
  await button(page, "Campus radio").click();
  await expect(page.getByRole("dialog").getByLabel("Notes")).toHaveValue(
    "Listen again",
  );
  await expect(page.getByRole("link")).toHaveAttribute(
    "href",
    "https://example.org/radio",
  );
});

test("Library combines filters and sorting and fits different themes and screen sizes", async ({
  page,
}) => {
  test.setTimeout(85000);
  const { themes } = await import("../app/themes");
  const title = "A ".repeat(90) + "long headline";
  const tags = [
    "Science",
    "Psychology",
    "A very long name that should fit without making the page wider",
  ];
  await page.addInitScript(
    ({ title, tags }) => {
      const item = {
        title,
        tags,
        category: "Film & TV",
        status: "In progress",
        favourite: true,
        contentInspiration: true,
        rating: 4,
        notes: "Searchable",
        savedOn: "2025-02-01",
      };
      localStorage.setItem(
        "sunnys-desk:shelf",
        JSON.stringify([
          { ...item, id: "a" },
          { ...item, id: "b", title: "Zero to one", rating: 5 },
          { ...item, id: "c", title: "Another one", rating: 3 },
          { ...item, id: "d", title: "No notes", notes: "" },
        ]),
      );
    },
    { title, tags },
  );
  for (const theme of themes) {
    await page.setViewportSize({ width: 1300, height: 900 });
    await page.goto("/?theme=" + theme.id);
    await expect(page.locator(".workspace")).toHaveAttribute(
      "data-theme",
      theme.id,
    );
    await button(page, "Shelf").click();
    await button(page, "Filters").click();
    await expect(page.getByLabel("Filter by category")).toBeVisible();
    for (const width of [1300, 860, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 860 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        theme.id + " at " + width,
      ).toBeLessThanOrEqual(width);
    }
  }
  await page.getByLabel("Search shelf").fill("searchable");
  await page.getByLabel("Filter by category").selectOption("Film & TV");
  await page.getByLabel("Filter by status").selectOption("In progress");
  await page.getByLabel("Filter by rating").selectOption("4");
  await page.getByLabel("Filter by tag").selectOption("Science");
  await page.getByLabel("Filter by tag").selectOption("Psychology");
  await button(page, "Favourite").click();
  await button(page, "Content inspiration").click();
  await page.getByLabel("Sort library by").selectOption("rating");
  const titles = page.locator(".sh-name button");
  await expect(titles).toHaveText(["Zero to one", title]);
  await button(page, "Sort ascending").click();
  await expect(titles).toHaveText([title, "Zero to one"]);
});
