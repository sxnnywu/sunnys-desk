import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const row = (page: Page, text: string) =>
  page
    .locator(".ex-row")
    .filter({ has: page.getByText(text, { exact: true }) });

async function navigate(page: Page, target: string) {
  if (await button(page, "Navigation").isVisible())
    await button(page, "Navigation").click();
  await page
    .getByRole("navigation")
    .getByRole("button", { name: target, exact: true })
    .click();
}

test("title-only capture, notes filtering and archived retrieval survive reload", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "Shelf");
  const title = "Why do birds migrate?";
  const capture = page.getByLabel("Title, link or idea");
  await capture.fill(title);
  await capture.press("Enter");
  await expect(capture).toHaveValue("");
  const status = page.getByLabel("Status for " + title);
  await expect(status).toHaveValue("Saved");
  await button(page, "Add notes for " + title).click();
  const editor = page.getByRole("dialog", { name: "Shelf item" });
  await expect(editor.getByLabel("Category")).toHaveValue("");
  await expect(editor.getByLabel("Date saved")).toHaveValue("2027-03-01");
  await expect(editor.getByLabel("Date started")).toHaveValue("");
  await expect(editor.getByLabel("Date finished")).toHaveValue("");
  await editor.getByLabel("Notes").fill("Observe the changing seasons.");
  await button(page, "Save changes").click();
  await status.selectOption("Archived");
  await expect(button(page, title)).toHaveCount(0);

  await page.reload();
  await navigate(page, "Shelf");
  await expect(button(page, title)).toHaveCount(0);
  const search = page.getByLabel("Search shelf");
  await search.fill("changing seasons");
  await expect(status).toHaveValue("Archived");
  await search.clear();
  await button(page, "Filters").click();
  await page.getByLabel("Filter by status").selectOption("Archived");
  await button(page, "Has notes").click();
  await expect(button(page, title)).toBeVisible();
  await status.selectOption("Saved");
  await expect(button(page, title)).toHaveCount(0);
  await page.getByLabel("Filter by status").selectOption("");
  await button(page, "Edit notes for " + title).click();
  await editor.getByLabel("Notes").fill("  \n  ");
  await button(page, "Save changes").click();
  await expect(button(page, title)).toHaveCount(0);
  await button(page, "Has notes").click();
  await expect(button(page, "Add notes for " + title)).toBeVisible();
  await expect(status).toHaveValue("Saved");
});

test("money separates sources from categories, supports edits, backdating, deletion and undo", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "Logs");
  await button(page, "Money").click();
  const amount = page.getByLabel("Amount ($)");
  const select = page.getByRole("combobox");
  await expect(select.getByRole("option")).toHaveText([
    "Groceries",
    "Eating out",
    "Clothes",
    "Rent",
    "Other",
    "+ New category",
  ]);
  await amount.fill("18.50");
  await button(page, "Add expense").click();
  await expect(row(page, "Groceries")).toContainText("−$18.50");
  await button(page, "Income").click();
  await expect(select.getByRole("option")).toHaveText([
    "Internship",
    "Content",
    "Other",
    "+ New source",
  ]);
  await select.selectOption("Content");
  await amount.fill("125");
  await button(page, "Add income").click();
  await expect(row(page, "Content")).toContainText("+$125.00");
  await button(page, "Edit Groceries").click();
  await amount.fill("19.05");
  await page.getByLabel("Date", { exact: true }).fill("2027-02-24");
  await button(page, "Save changes").click();
  await expect(page.locator(".ex-row").last()).toContainText("Feb 24");
  await button(page, "Edit Content").click();
  await amount.fill("140");
  await button(page, "Save changes").click();
  await button(page, "Delete Content").click();
  await expect(row(page, "Content")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(row(page, "Content")).toContainText("+$140.00");
  await navigate(page, "Planner");
  await expect(page.getByRole("main")).not.toContainText("$140.00");
  await page.reload();
  await navigate(page, "Logs");
  await expect(row(page, "Groceries")).toContainText("−$19.05");
  await expect(row(page, "Content")).toContainText("+$140.00");
});

test("untimed activity supports editing and undo without changing the planner’s time allocation", async ({
  page,
}) => {
  await page.goto("/");
  const allocation = page.getByRole("region", { name: "Planner time" });
  await navigate(page, "Insights");
  await expect(allocation).toContainText("53h 15m");
  await allocation.getByRole("button", { name: "Today" }).click();
  await expect(allocation).toContainText("8h 45m");
  await navigate(page, "Planner");
  const logWalk = async () => {
    await button(page, "Quick log").click();
    await button(page, "Activity").click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.locator('input[type="time"], input[type="number"]'),
    ).toHaveCount(0);
    await dialog.getByLabel("Activity", { exact: true }).fill("River walk");
    await button(page, "Log activity").click();
  };
  await logWalk();
  await button(page, "Undo").click();
  await navigate(page, "Logs");
  await expect(button(page, "Activity")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(row(page, "River walk")).toHaveCount(0);
  await navigate(page, "Planner");
  await logWalk();
  await navigate(page, "Logs");
  await button(page, "Edit River walk").click();
  await page.getByLabel("Activity", { exact: true }).fill("Hiking");
  await page.getByLabel("Notes (optional)").fill("Along the river");
  await button(page, "Save changes").click();
  await expect(row(page, "Hiking")).toContainText("Along the river");
  await button(page, "Delete Hiking").click();
  await expect(row(page, "Hiking")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(row(page, "Hiking")).toContainText("Today");
  await navigate(page, "Insights");
  await expect(allocation).toContainText("53h 15m");
  await expect(page.getByRole("main")).not.toContainText("Time logged");
  await allocation.getByRole("button", { name: "Today" }).click();
  await expect(allocation).toContainText("8h 45m");
  await expect(allocation).not.toContainText("Hiking");
  await page.getByLabel("Today's follower count").fill("950");
  await button(page, "Update today").click();
  await page.reload();
  await navigate(page, "Insights");
  await expect(page.getByText("950", { exact: true })).toBeVisible();
});

test("a meal can be captured on a phone, backdated, edited and deleted independently of activity", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Quick log").click();
  await button(page, "Meals").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Meal", { exact: true }).fill("Noodle soup");
  await dialog
    .getByRole("combobox", { name: "Meal type" })
    .selectOption("Lunch");
  await dialog.getByLabel("Date", { exact: true }).fill("2027-02-27");
  await dialog.getByLabel("Notes (optional)").fill("Add scallions next time");
  await expect(
    dialog.locator('input[type="time"], input[type="number"]'),
  ).toHaveCount(0);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await button(page, "Log meal").click();
  await expect(dialog).not.toBeVisible();
  await navigate(page, "Logs");
  await expect(row(page, "Noodle soup")).toContainText("Feb 27 · Lunch");
  await button(page, "Edit Noodle soup").click();
  await page.getByLabel("Meal", { exact: true }).fill("Udon");
  await button(page, "Save changes").click();
  await button(page, "Activity").click();
  await expect(row(page, "Udon")).toHaveCount(0);
  await button(page, "Meals").click();
  await page.reload();
  await navigate(page, "Logs");
  await expect(row(page, "Udon")).toContainText("Add scallions next time");
  await button(page, "Delete Udon").click();
  await expect(row(page, "Udon")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(row(page, "Udon")).toContainText("Lunch");
});

test("quick money shares labels and entries with Logs on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Quick log").click();
  await button(page, "Money").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").selectOption({ label: "+ New category" });
  await dialog.getByLabel("New category", { exact: true }).fill("Stamps");
  await dialog.getByLabel("Amount ($)").fill("5.95");
  await button(page, "Add expense").click();
  await expect(dialog).not.toBeVisible();
  await navigate(page, "Logs");
  await expect(row(page, "Stamps")).toContainText("−$5.95");
  await expect(
    page.getByRole("combobox").getByRole("option", { name: "Stamps" }),
  ).toHaveCount(1);
  await page.keyboard.press("l");
  await dialog.getByRole("combobox").selectOption("Stamps");
  await dialog.getByLabel("Amount ($)").fill("2.75");
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(row(page, "Stamps")).toHaveCount(2);
  await expect(row(page, "Stamps").first()).toContainText("−$2.75");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});

test("editing a historical log preserves the original details without asking for a duration", async ({
  page,
}) => {
  const key = "sunnys-desk:planner-v1";
  const old = {
    id: "legacy",
    date: "2027-02-27",
    title: "Run",
    companion: "Music",
    start: 480,
    minutes: 35,
    itemId: "workout",
  };
  await page.goto("/");
  await page.waitForFunction((key) => localStorage.getItem(key), key);
  await page.evaluate(
    ({ key, old }) => {
      const fixture = JSON.parse(localStorage.getItem(key)!);
      fixture.data.logs = [old];
      localStorage.setItem(key, JSON.stringify(fixture));
    },
    { key, old },
  );
  await page.reload();
  await navigate(page, "Logs");
  await button(page, "Activity").click();
  await expect(row(page, "Run + Music")).toContainText("35m");
  await button(page, "Edit Run").click();
  await expect(page.getByLabel("Minutes")).toHaveCount(0);
  await page.getByLabel("Notes (optional)").fill("On the trail");
  await button(page, "Save changes").click();
  await expect(row(page, "Run + Music")).toContainText("On the trail");
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)!).data.logs[0],
        key,
      ),
    )
    .toEqual({ ...old, note: "On the trail" });
});
