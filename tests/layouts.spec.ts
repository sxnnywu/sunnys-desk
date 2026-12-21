import { test, expect, type Page } from "@playwright/test";
import { layouts } from "../app/themes";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("Notebook density and cover are remembered, and an edit survives all five layouts", async ({
  page,
}) => {
  await page.goto("/?theme=notebook");
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-theme",
    "notebook",
  );
  const row = page.locator(".nb-table .day-row").first();
  const height = async () => row.evaluate((el) => el.clientHeight);
  const standard = await height();
  await page.locator(".nb-spacing").click();
  expect(await height()).toBeGreaterThan(standard);
  await page.locator(".nb-spacing").click();
  expect(await height()).toBeLessThan(standard);
  await button(page, "Hide cover").click();
  await expect(page.locator(".nb-cover")).toHaveCount(0);
  await button(page, "Thu, Mar 4").click();
  await page
    .locator(".nb-table .row-title")
    .filter({ hasText: "Research notes" })
    .click();
  await page.getByLabel("Title", { exact: true }).fill("Library notes");
  await button(page, "Save changes").click();
  for (const layout of [...layouts.slice(1), layouts[0]]) {
    await page.keyboard.press("]");
    await expect(page.locator(".workspace")).toHaveAttribute(
      "data-theme",
      layout.id,
    );
    await expect(page.locator(".workspace")).toContainText("Library notes");
  }
  await page.reload();
  await expect(button(page, "Show cover")).toBeVisible();
  await expect(page.locator(".nb-spacing")).toHaveText("Compact");
});

test("compare and mix title, palette, spacing and cover without changing the body font", async ({
  page,
}) => {
  await page.goto("/?theme=notebook&gallery=1");
  await button(page, "Favorite Notebook").click();
  await button(page, "Favorite Timeline").click();
  await button(page, "Compare").click();
  await expect(page.locator(".comparison .nb-table")).toHaveCount(1);
  await expect(page.locator(".comparison .tl-chain")).toHaveCount(1);
  await button(page, "Mix").click();
  await button(page, "Blush").click();
  await page.getByLabel("Title font").selectOption("Newsreader");
  await page.getByRole("combobox", { name: "Spacing" }).selectOption("Airy");
  await page.getByLabel("Meadow cover").uncheck();
  await button(page, "Apply design").click();
  const space = page.locator(".workspace");
  await expect(space).toHaveAttribute("data-palette", "blush");
  await expect(space).toHaveAttribute("data-spacing", "Airy");
  await expect(space.locator("h1")).toHaveCSS("font-family", /Newsreader/);
  await expect(space.locator(".row-time").first()).toHaveCSS(
    "font-family",
    /DM Sans/,
  );
  await expect(space.locator(".nb-cover")).toHaveCount(0);
  await page.keyboard.press("]");
  await page.keyboard.press("[");
  await expect(space).toHaveAttribute("data-palette", "blush");
});

test("calendar day selection, next week, and phone agenda stay in sync", async ({
  page,
}) => {
  await page.goto("/?theme=calendar");
  await expect(page.locator(".cal-layout")).toBeVisible();
  await button(page, "Thu, Mar 4").click();
  await expect(page.locator(".cal-agenda")).toContainText("Research notes");
  await button(page, "Next week").click();
  await expect(page.locator(".cal-agenda")).toContainText("Mar 11");
  await button(page, "Today").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Tue, Mar 2").click();
  await expect(page.locator(".cal-agenda")).toBeVisible();
  await expect(page.locator(".cal-agenda")).toContainText("Pilates class");
  await button(page, "Next day").click();
  await expect(page.locator(".cal-agenda")).toContainText("Write newsletter");
  await button(page, "Week").click();
  await expect(page.locator(".cal-layout .calendar")).toBeVisible();
});

test("phone Notebook can edit, jump to the week, and return to a different day", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?theme=notebook");
  await page
    .locator(".nb-table .row-title")
    .filter({ hasText: "Prep demo" })
    .click();
  await page.getByLabel("Title", { exact: true }).fill("New demo");
  await button(page, "Save changes").click();
  await button(page, "Week").click();
  await expect(button(page, "Open New demo on Mon, Mar 1")).toBeVisible();
  await button(page, "Thu, Mar 4").click();
  await expect(page.locator(".nb-heading")).toContainText("Thursday");
  await expect(page.locator(".nb-table")).toContainText("Research notes");
});
