import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function navigate(page: Page, name: string) {
  if (await button(page, "Navigation").isVisible())
    await button(page, "Navigation").click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name, exact: true })
    .click();
}

test("mobile Shelf keeps clickable descriptions, tags, notes and corrected dates across reloads", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(button(page, "Navigation")).toBeVisible();
  await navigate(page, "Shelf");
  const capture = page.getByLabel("Title, link or idea");
  const href = "https://www.example.com/show/8";
  const title = "A river in winter";
  await capture.fill(href);
  await capture.press("Enter");
  const link = page.getByRole("link", { name: "Open link for example.com" });
  await expect(link).toHaveAttribute("href", href);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  await button(page, "example.com").click();

  const editor = page.getByRole("dialog", { name: "Shelf item" });
  await expect(editor.getByRole("link")).toHaveAttribute("href", href);
  await editor.getByLabel("Title", { exact: true }).fill(title);
  await editor.getByLabel("Category").selectOption("Podcasts");
  await editor.getByLabel("Status").selectOption("In progress");
  await expect(editor.getByLabel("Date started")).toHaveValue("2027-03-01");
  await editor.getByLabel("Date started").fill("2027-02-26");
  await button(page, "Rate 4 stars").click();
  await button(page, "Favourite").click();
  const input = editor.getByLabel("Tags", { exact: true });
  for (const name of ["Birdsong", "  birdsong  "]) {
    await input.fill(name);
    await input.press("Enter");
  }
  await expect(button(page, "Remove tag Birdsong")).toHaveCount(1);
  await button(page, "Edit description").click();
  await editor
    .getByLabel("Description")
    .fill("Episode 8. Listen at " + href + ".");
  const thought = "Listen for the birds.\n\nThe river is quieter in winter.";
  await editor.getByLabel("Notes").fill(thought);
  expect(await editor.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await button(page, "Save changes").click();
  await expect(editor).toBeHidden();

  await page.reload();
  await expect(button(page, "Navigation")).toBeVisible();
  await navigate(page, "Shelf");
  await button(page, "Continue").click();
  await expect(page.getByRole("link", { name: href })).toHaveAttribute(
    "href",
    href,
  );
  await expect(button(page, "Favourite · " + title)).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await button(page, "Edit notes for " + title).click();
  await expect(editor.getByLabel("Notes")).toBeFocused();
  await expect(editor.getByLabel("Notes")).toHaveValue(thought);
  await expect(editor.getByLabel("Date started")).toHaveValue("2027-02-26");
  await expect(button(page, "Rate 4 stars")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await editor.getByLabel("Status").selectOption("Finished");
  await expect(editor.getByLabel("Date finished")).toHaveValue("2027-03-01");
  await editor.getByLabel("Date finished").fill("2027-02-28");
  await button(page, "Save changes").click();
  await expect(button(page, title)).toHaveCount(0);
  await button(page, "Library").click();
  await button(page, title).click();
  await expect(editor.getByLabel("Date finished")).toHaveValue("2027-02-28");
  await expect(editor.getByLabel("Category")).toHaveValue("Podcasts");
  await button(page, "Close").click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("Shelf links only safe web addresses and preserves punctuation and plain text", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "Shelf");
  const capture = page.getByLabel("Title, link or idea");
  for (const unsafe of [
    "javascript:alert(1)",
    "https://user:password@example.com/",
  ]) {
    await capture.fill(unsafe);
    await capture.press("Enter");
    await expect(
      page.getByRole("alert").filter({ hasText: "without sign-in details" }),
    ).toBeVisible();
  }
  await capture.fill("A new thought");
  await button(page, "Add details").click();
  const editor = page.getByRole("dialog", { name: "Shelf item" });
  const safe = "https://example.org/wiki/Flow_(psychology)";
  const text =
    "See (" +
    safe +
    ").\nhttps://user:password@example.com/ javascript:alert(1)";
  await editor.getByLabel("Description").fill(text);
  await button(page, "Save item").click();
  await button(page, "A new thought").click();
  await expect(editor.getByRole("link")).toHaveCount(1);
  await expect(editor.getByRole("link")).toHaveAttribute("href", safe);
  await button(page, "Edit description").click();
  await expect(editor.getByLabel("Description")).toHaveValue(text);
  await button(page, "Delete item").click();
  await button(page, "Keep editing").click();
  await button(page, "Delete item").click();
  await button(page, "Delete permanently").click();
  await expect(button(page, "A new thought")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(button(page, "A new thought")).toBeVisible();
});

test("meal details stay optional, keep zero, and let the owner remove one value", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await button(page, "Quick log").click();
  await button(page, "Meals").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Meal", { exact: true }).fill("Grain bowl");
  await expect(dialog.getByLabel("Calories")).toHaveCount(0);
  await button(page, "Nutrition (optional)").click();
  await dialog.getByLabel("Calories").fill("430");
  await dialog.getByLabel("Protein (g)").fill("25.5");
  await dialog.getByLabel("Fat (g)").fill("0");
  await button(page, "Nutrition (optional)").click();
  await expect(dialog).toContainText("430 kcal · 25.5 g protein · 0 g fat");
  await button(page, "Log meal").click();
  await expect(dialog).toBeHidden();
  await navigate(page, "Logs");
  await button(page, "Edit Grain bowl").click();
  await page.getByLabel("Calories").clear();
  await button(page, "Save changes").click();
  await page.reload();
  await navigate(page, "Logs");
  const row = page.locator(".ex-row").filter({ hasText: "Grain bowl" });
  await expect(row).not.toContainText("kcal");
  await expect(row).toContainText("25.5 g protein · 0 g fat");
  await button(page, "Activity").click();
  await expect(button(page, "Nutrition (optional)")).toHaveCount(0);
});

test("older empty money lists receive starter labels and retain notes on edit and undo", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("sunnys-desk:money"))
      localStorage.setItem(
        "sunnys-desk:money",
        JSON.stringify({ entries: [], labels: { Expense: [], Income: [] } }),
      );
  });
  await page.goto("/");
  await navigate(page, "Logs");
  await button(page, "Money").click();
  const choices = page.getByRole("combobox", { name: "Category", exact: true });
  await choices.selectOption("Groceries");
  await page.getByLabel("Amount ($)").fill("7.90");
  await page
    .getByLabel("Note (optional)", { exact: true })
    .fill("At the market");
  await button(page, "Add expense").click();
  await button(page, "Edit Groceries").click();
  await page
    .getByLabel("Note (optional)", { exact: true })
    .fill("Updated note");
  await button(page, "Save changes").click();
  await expect(page.getByText("Updated note", { exact: true })).toBeVisible();
  await button(page, "Undo").click();
  await page.reload();
  await navigate(page, "Logs");
  await expect(page.getByText("At the market", { exact: true })).toBeVisible();
  await expect(page.getByText("−$7.90", { exact: true })).toBeVisible();
});
