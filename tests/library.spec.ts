import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function shelf(page: Page) {
  await page.goto("/");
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
        "Pride and Prejudice",
        "Volume 0\tAuthor 0",
        "https://user:pass@example.org/",
      ].join("\n"),
    );
  await expect(paste).toContainText("140 ready · 3 skipped");
  await button(page, "Review skipped").click();
  await expect(paste.getByRole("listitem")).toHaveCount(3);
  await button(page, "Add 140 items").click();
  await expect(page.locator(".ex-library .ex-row")).toHaveCount(30);
  await button(page, "Show 30 more").click();
  await expect(page.locator(".ex-library .ex-row")).toHaveCount(60);
  await page.getByLabel("Search shelf").fill("Author 139");
  await expect(page.locator(".ex-library .ex-row")).toHaveCount(1);
  await expect(page.locator(".ex-library")).toContainText("Volume 139");
  await page.getByLabel("Filter shelf by format").selectOption("Podcast");
  await expect(page.locator(".ex-library")).toContainText("No matching items");
  await page.getByLabel("Filter shelf by format").selectOption("Book");
  await button(page, "Undo").click();
  await expect(page.locator(".ex-library")).not.toContainText("Volume 139");
  await page.reload();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Shelf", exact: true })
    .click();
  await expect(
    page.getByText("3 in progress · 3 saved for later"),
  ).toBeVisible();
});

test("the three most recent cards stay compact while ongoing podcasts keep their episodes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 790 });
  await shelf(page);
  await button(page, "Paste a list").click();
  const paste = page.getByRole("dialog", { name: "Paste a list" });
  await paste.getByLabel("Format").selectOption("Podcast");
  await paste.getByLabel("Status").selectOption("Continue");
  await paste
    .getByLabel("Titles or links")
    .fill("Evening show\nA walk in the park\nMorning show\nCampus radio");
  await button(page, "Add 4 items").click();
  await expect(page.getByRole("article")).toHaveCount(3);
  await button(page, "View all 7").click();
  await expect(page.locator(".ex-library .ex-row")).toHaveCount(7);
  await page
    .locator(".ex-library")
    .getByText("Campus radio", { exact: true })
    .click();
  const edit = page.getByRole("dialog", { name: "Shelf item" });
  await edit.getByLabel("Host or creator").fill("Alex");
  await edit.getByLabel("Series").fill("Spring shows");
  await edit.getByLabel("Episode").fill("Episode 8");
  await edit.getByLabel("Where to pick up").fill("14:55");
  await button(page, "Save changes").click();
  await expect(page.getByRole("article").first()).toContainText("Campus radio");
  await page
    .getByRole("article")
    .first()
    .getByRole("button", { name: "Update" })
    .click();
  const place = page.getByRole("dialog", { name: "Save your place" });
  await expect(place.getByLabel("Episode")).toHaveValue("Episode 8");
  await expect(place.getByLabel("Where to pick up")).toHaveValue("14:55");
  await place.getByLabel("Where to pick up").fill("23:08");
  await button(page, "Save place").click();
  await expect(place).toBeHidden();
  await shelf(page);
  await page.getByLabel("Search shelf").fill("Alex Spring Episode 8");
  const rows = page.locator(".ex-library .ex-row");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("23:08");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test("a shelf link can be added to an existing plan and removed after reload", async ({
  page,
}) => {
  await shelf(page);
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
