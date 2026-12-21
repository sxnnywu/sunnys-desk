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

test("save a question, continue it, record a takeaway, and find it again after a reload", async ({
  page,
}) => {
  await page.goto("/");
  await navigate(page, "Shelf");
  const title = "Why do birds migrate?";
  await page.getByLabel("Title, link or idea").fill(title);
  await button(page, "Save").click();
  await row(page, title).getByRole("button", { name: "Start" }).click();
  await page.getByText(title, { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Shelf item" });
  await expect(editor.getByLabel("Format")).toHaveValue("Question");
  await editor.getByLabel("Takeaway").fill("Observe the changing seasons.");
  await editor.getByLabel("Where to pick up").fill("Read chapter 2");
  await editor.getByLabel("Status").selectOption("Finished");
  await button(page, "Save changes").click();
  await expect(row(page, title)).toContainText("Read chapter 2");
  await page.reload();
  await navigate(page, "Shelf");
  await button(page, "Finished").click();
  await page.getByText(title, { exact: true }).click();
  await expect(editor.getByLabel("Takeaway")).toHaveValue(
    "Observe the changing seasons.",
  );
  await editor.getByLabel("Status").selectOption("Dropped");
  await button(page, "Save changes").click();
  await expect(button(page, "Dropped")).toHaveAttribute("aria-pressed", "true");
  await row(page, title).getByRole("button", { name: "Resume" }).click();
  await expect(
    page.getByRole("article").filter({ hasText: title }),
  ).toContainText("Read chapter 2");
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

test("quick log can be undone; activity edits, deletion and undo carry through to Insights", async ({
  page,
}) => {
  await page.goto("/");
  const addReplies = async () => {
    await button(page, "Quick log").click();
    await button(page, "X replies · 10m").click();
    await button(page, "Log activity").click();
  };
  await addReplies();
  await button(page, "Undo").click();
  await navigate(page, "Logs");
  await expect(row(page, "X replies")).toHaveCount(0);
  await navigate(page, "Planner");
  await addReplies();
  await button(page, "Dismiss message").click();
  await navigate(page, "Logs");
  await expect(row(page, "X replies")).toContainText("10m");
  await button(page, "Edit X replies").click();
  await page.getByLabel("Start time").fill("16:05");
  await page.getByLabel("Minutes").fill("15");
  await button(page, "Save changes").click();
  await expect(row(page, "X replies")).toContainText("15m");
  await button(page, "Delete X replies").click();
  await expect(row(page, "X replies")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(row(page, "X replies")).toContainText("15m");
  await navigate(page, "Insights");
  await expect(page.locator(".ex-sum")).toContainText("4h");
  await expect(
    page.locator(".ex-number").filter({ hasText: "Unplanned time" }),
  ).toContainText("15m");
  await page.getByLabel("Today's follower count").fill("950");
  await button(page, "Update today").click();
  await page.reload();
  await navigate(page, "Insights");
  await expect(page.getByText("950", { exact: true })).toBeVisible();
  await expect(
    page.locator(".ex-topic").filter({ hasText: "X replies" }),
  ).toContainText("15m");
});

test("overlapping activities count once across interests on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await button(page, "Quick log").click();
  await button(page, "Walk + podcast · 30m").click();
  await expect(page.getByRole("dialog")).toContainText("share 30m");
  await button(page, "Log activity").click();
  await button(page, "Dismiss message").click();
  await navigate(page, "Logs");
  await page.getByLabel("Activity", { exact: true }).fill("Sketching");
  await page.getByLabel("Minutes").fill("20");
  await page.getByLabel("Start time").fill("16:00");
  await button(page, "Log activity").click();
  await navigate(page, "Insights");
  // 3h45 of sample activity + 30m walk with simultaneous audio and sketching.
  await expect(page.locator(".ex-sum")).toContainText("4h 15m");
  for (const entry of ["Podcast", "Walk"]) {
    await expect(
      page.locator(".ex-topic").filter({ hasText: entry }),
    ).toContainText("1h 15m");
  }
  await expect(
    page.locator(".ex-topic").filter({ hasText: "Sketching" }),
  ).toContainText("20m");
  await expect(
    page.locator(".ex-number").filter({ hasText: "Unplanned time" }),
  ).toContainText("30m");
  await navigate(page, "Logs");
  await button(page, "Money").click();
  await page.getByRole("combobox").selectOption({ label: "+ New category" });
  await page.getByLabel("New category", { exact: true }).fill("Stamps");
  await page.getByLabel("Amount ($)").fill("5.95");
  await button(page, "Add expense").click();
  await expect(row(page, "Stamps")).toContainText("−$5.95");
  await expect(
    page.getByRole("combobox").getByRole("option", { name: "Stamps" }),
  ).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});
