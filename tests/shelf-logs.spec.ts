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

test("a link can be saved on its own, enriched, suggested, and finished on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await navigate(page, "Shelf");
  const capture = page.getByLabel("Title, link or idea");
  const href = "https://www.example.com/show/8";
  await capture.fill(href);
  await capture.press("Enter");
  const link = page.getByRole("link", { name: "Open link for example.com" });
  await expect(link).toHaveAttribute("href", href);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  await page.getByText("example.com", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Shelf item" });
  await expect(editor.getByLabel("Link", { exact: true })).toHaveValue(href);
  await editor.getByLabel("Title", { exact: true }).fill("A river in winter");
  await editor.getByLabel("Format").selectOption("Podcast");
  await editor.getByLabel("Minutes").fill("16");
  await editor.getByLabel("Context").fill("Trail");
  await editor.getByLabel("Where to pick up").fill("00:45");
  await editor.getByLabel("Takeaway").fill("Listen for the birds.");
  await button(page, "Save changes").click();
  await expect(editor).toBeHidden();
  await page.reload();
  await navigate(page, "Shelf");
  await button(page, "Find a fit").click();
  await page.getByLabel("Minutes free").fill("15");
  await page.getByLabel("Context").fill("Trail");
  await expect(page.getByText(/Nothing fits yet/)).toBeVisible();
  await page.getByLabel("Minutes free").fill("16");
  const card = page
    .getByRole("article")
    .filter({ hasText: "A river in winter" });
  await expect(card).toContainText("16m");
  await expect(card).toContainText("00:45");
  await button(page, "Leave open").click();
  await expect(card).toHaveCount(0);
  await button(page, "Find a fit").click();
  await card.getByRole("button", { name: "Start" }).click();
  await card.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByText("Listen for the birds.")).toBeVisible();
  await expect(page.getByText(/Finished Today/)).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("shelf details work without tags, unsafe links are rejected", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "Shelf");
  await page.getByLabel("Title, link or idea").fill("A new thought");
  await button(page, "Add details").click();
  const editor = page.getByRole("dialog", { name: "Shelf item" });
  await editor
    .getByLabel("Link", { exact: true })
    .fill("https://user:password@example.com/");
  await button(page, "Save item").click();
  await expect(editor.getByRole("alert")).toContainText(
    "without sign-in details",
  );
  await editor.getByLabel("Link", { exact: true }).clear();
  await button(page, "Save item").click();
  await expect(editor).toBeHidden();
  await expect(page.getByText("A new thought", { exact: true })).toBeVisible();
  await page.getByLabel("Title, link or idea").fill("javascript:alert(1)");
  await button(page, "Save").click();
  await expect(
    page.getByRole("alert").filter({ hasText: "http" }),
  ).toBeVisible();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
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
