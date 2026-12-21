import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function insights(page: Page) {
  if (await button(page, "Navigation").isVisible())
    await button(page, "Navigation").click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Insights", exact: true })
    .click();
}
const goals = (page: Page) =>
  page.getByRole("region", { name: "Goals", exact: true });

test("daily chart, spending breakdown and weekly goals stay aligned after edits and reload", async ({
  page,
}) => {
  await page.goto("/");
  await insights(page);
  const time = page.getByRole("region", { name: "Planner time" });
  await expect(time.locator("strong")).toHaveText("53h 15m");
  await time.getByRole("button", { name: /Mon, Mar 1/ }).click();
  await expect(time.locator("strong")).toHaveText("8h 45m");
  await time.getByRole("button", { name: "Last week" }).click();
  await expect(time).toContainText("Feb 22 – Feb 28");
  await time.getByRole("button", { name: "This week" }).click();
  await expect(time.locator("strong")).toHaveText("53h 15m");

  const spending = page.getByRole("region", { name: "Spending", exact: true });
  await expect(spending.getByRole("listitem")).toContainText("Eating out");
  await expect(spending.getByRole("listitem")).toContainText("$6.20");
  await expect(spending).not.toContainText("Clothes");

  await button(page, "Add goal").click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Track").selectOption("spending");
  await form.getByLabel("Weekly limit ($)").fill("50");
  await button(page, "Save goal").click();
  await expect(goals(page)).toContainText("$43.80 left");

  await page.reload();
  await insights(page);
  await expect(goals(page)).toContainText("$43.80 left");
  await button(page, "Edit Spending limit").click();
  await form.getByLabel("Weekly limit ($)").fill("5");
  await button(page, "Save goal").click();
  await expect(goals(page)).toContainText("$1.20 over");
  await button(page, "Delete Spending limit").click();
  await expect(goals(page)).toContainText("Goal removed");
  await goals(page).getByRole("button", { name: "Undo" }).click();
  await expect(goals(page)).toContainText("$1.20 over");
});

test("mobile milestone starts with an explicit date and follows manual snapshots", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 790 });
  await page.goto("/");
  await insights(page);
  await button(page, "Add goal").click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Track").selectOption("followers");
  await form.getByLabel("Target followers").fill("1000");
  const due = form.getByLabel("Target date");
  await expect(due).toHaveValue("");
  await due.fill("2027-03-06");
  await button(page, "Save goal").click();
  await expect(goals(page)).toContainText("184 to go");
  await page.getByLabel("Today's follower count").fill("933");
  await button(page, "Update today").click();
  await expect(goals(page)).toContainText("67 to go");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});
