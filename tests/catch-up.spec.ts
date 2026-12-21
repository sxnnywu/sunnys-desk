import { expect, test, type Page, type Locator } from "@playwright/test";

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
const earlier = (page: Page) =>
  page.getByRole("region", { name: "Earlier tasks" });
const replan = (page: Page, name: string) =>
  page.getByRole("dialog", { name: "Replan " + name });
const day = (page: Page, label: string) =>
  button(page.getByRole("group", { name: "Choose a day" }), label);

test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=timeline&mode=split&editor=inline");
  await expect(earlier(page)).toBeVisible();
});

test("moving an earlier task previews an open gap, reserves it once and supports undo", async ({
  page,
}) => {
  const row = button(page, "Edit Send meeting notes");
  const hours = page.locator(".workspace .tl-tools");
  await expect(earlier(page)).toHaveText("Earlier tasks 1");
  await button(earlier(page), "Earlier tasks 1").click();
  if (process.env.DESK_SHOTS)
    await page.screenshot({ path: process.env.DESK_SHOTS + "/earlier.png" });
  await button(earlier(page), "Replan Send meeting notes").click();
  const dialog = replan(page, "Send meeting notes");
  await expect(dialog.getByRole("status")).toContainText(
    "Mon, Mar 1 · 4:30 PM – 5:00 PM",
  );
  await expect(hours).toContainText("2h 45m unclaimed");
  await expect(row).toHaveCount(0);
  await button(dialog, "Move task").click();
  await expect(earlier(page)).toHaveCount(0);
  await expect(row).toContainText("4:30 PM");
  await expect(
    button(page, "Open Send meeting notes on Mon, Mar 1"),
  ).toHaveCount(1);
  await expect(hours).toContainText("2h 15m unclaimed");
  await button(page, "Undo").click();
  await expect(hours).toContainText("2h 45m unclaimed");
  await expect(row).toHaveCount(0);
  await expect(earlier(page)).toBeVisible();
});

test("elapsed tasks surface only while unfinished and can move to tomorrow", async ({
  page,
}) => {
  for (const name of [
    "Morning workout",
    "Lunch break",
    "Oro call",
    "Reading",
    "Wind down",
  ]) {
    await expect(button(page, "Replan " + name)).toHaveCount(0);
  }
  await page.getByRole("checkbox", { name: "Reopen Morning workout" }).click();
  await button(earlier(page), "Earlier tasks 2").click();
  await expect(earlier(page)).not.toContainText("Draft LinkedIn post");
  await button(earlier(page), "Replan Morning workout").click();
  const dialog = replan(page, "Morning workout");
  await expect(dialog.getByRole("status")).toContainText("6:00 PM – 7:00 PM");
  await button(dialog, "Tomorrow").click();
  await expect(dialog.getByRole("status")).toContainText(
    "Tue, Mar 2 · 8:00 AM – 9:00 AM",
  );
  await button(dialog, "Move task").click();
  await expect(
    button(page, "Open Morning workout on Tue, Mar 2"),
  ).toHaveAttribute("title", /8:00 AM/);
  await expect(button(page, "Open Morning workout on Mon, Mar 1")).toHaveCount(
    0,
  );
  await expect(button(earlier(page), "Earlier tasks 1")).toBeVisible();
});

test("a date change preserves the separate deadline and keeps an untimed task untimed", async ({
  page,
}) => {
  await day(page, "Wed, Mar 3").click();
  await button(page, "Replan Send proposal").click();
  const dialog = replan(page, "Send proposal");
  await button(dialog, "Choose date").click();
  await dialog.getByLabel("New date").fill("2027-02-28");
  await expect(button(dialog, "Move task")).toBeDisabled();
  await dialog.getByLabel("New date").fill("2027-03-04");
  await expect(dialog.getByRole("status")).toContainText(
    "Thu, Mar 4 · Anytime",
  );
  await expect(dialog.getByRole("status")).toContainText("Due Wed, Mar 3");
  await button(dialog, "Move task").click();
  await page.reload();
  await day(page, "Thu, Mar 4").click();
  const task = button(page, "Edit Send proposal");
  await expect(task).toContainText("Due Mar 3");
  await expect(task).toContainText("Anytime");
  await day(page, "Wed, Mar 3").click();
  await expect(task).toHaveCount(0);
});

test("a proposed time that clashes with a fixed event opens overlap review without moving either", async ({
  page,
}) => {
  await button(earlier(page), "Earlier tasks 1").click();
  await button(earlier(page), "Replan Send meeting notes").click();
  const dialog = replan(page, "Send meeting notes");
  await button(dialog, "Same time · 5:00 PM").click();
  await expect(dialog.getByRole("status")).toContainText("Overlaps Oro call");
  await button(dialog, "Review overlap").click();
  const editor = page.locator("form.ei");
  await expect(editor).toContainText("Overlapping plans");
  await expect(editor).toContainText("Oro call");
  await button(editor, "Cancel").click();
  await expect(
    button(page, "Open Send meeting notes on Mon, Mar 1"),
  ).toHaveCount(0);
  await expect(button(page, "Open Oro call on Mon, Mar 1")).toHaveAttribute(
    "title",
    /5:00 PM/,
  );
  await expect(earlier(page)).toBeVisible();
});

test("only missed repeats marked for catch-up appear, and moving one leaves the next occurrence intact", async ({
  page,
}) => {
  for (const [title, policy] of [
    ["Order flowers", "expire"],
    ["Wash linens", "catch-up"],
  ]) {
    await button(page, "Quick add").click();
    const editor = page.locator("form.ei");
    await editor.getByLabel("Title", { exact: true }).fill(title);
    await editor.getByLabel("Date", { exact: true }).fill("2027-02-28");
    await editor.getByLabel("Repeat", { exact: true }).selectOption("weekly");
    await editor.getByLabel("If missed").selectOption(policy);
    await button(editor, "Add item").click();
    await expect(editor).toHaveCount(0);
  }
  await button(earlier(page), "Earlier tasks 2").click();
  await expect(earlier(page)).not.toContainText("Order flowers");
  await button(earlier(page), "Replan Wash linens").click();
  await button(replan(page, "Wash linens"), "Move task").click();
  await expect(button(page, "Edit Wash linens")).toHaveCount(1);
  await expect(button(earlier(page), "Earlier tasks 1")).toBeVisible();
  await day(page, "Sun, Mar 7").click();
  await expect(button(page, "Edit Wash linens")).toHaveCount(1);
  await expect(button(page, "Edit Order flowers")).toHaveCount(1);
});

test("M replans a focused task, Escape returns to its row and fixed events ignore M", async ({
  page,
}) => {
  await button(page, "Edit Oro call").press("m");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const row = button(page, "Edit Prep demo");
  await row.press("m");
  const dialog = replan(page, "Prep demo");
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await button(dialog, "Tomorrow").click();
  await expect(dialog.getByRole("status")).toContainText("Tue, Mar 2");
  if (process.env.DESK_SHOTS)
    await page.screenshot({ path: process.env.DESK_SHOTS + "/replan.png" });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect(row).toContainText("9:30 PM");
});

test("phone planner supports keyboard dismissal and same-day moves of upcoming tasks", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const trigger = button(page, "Replan Prep demo");
  await trigger.click();
  const dialog = replan(page, "Prep demo");
  await expect(dialog).toBeInViewport({ ratio: 1 });
  if (process.env.DESK_SHOTS)
    await page.screenshot({
      path: process.env.DESK_SHOTS + "/replan-phone.png",
    });
  await expect
    .poll(() => dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
    .toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await button(dialog, "6:00 PM").click();
  await button(dialog, "Move task").click();
  await expect(button(page, "Edit Prep demo")).toContainText("6:00 PM");
  await expect(page.locator(".workspace .tl-tools")).toContainText(
    "2h 45m unclaimed",
  );
});
