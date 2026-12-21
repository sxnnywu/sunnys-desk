import { test, expect, type Page } from "@playwright/test";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const form = (p: Page) => p.locator("form.ei");
const open = async (page: Page) => {
  await page.goto("/?theme=timeline&mode=split&editor=inline");
  await expect(btn(page, "Task inbox")).toBeVisible();
};
test("undated task with a deadline can become two work sessions, then archive and restore together", async ({
  page: p,
}) => {
  await open(p);
  await btn(p, "Task inbox").click();
  await p.getByLabel("Inbox task").fill("Review chapter");
  await p.getByLabel("Inbox deadline").fill("2027-03-05");
  await btn(p, "Add").click();
  await btn(p, "Close").click();
  await expect(
    p.locator(".day-heads [data-calendar-date='2027-03-05']"),
  ).toHaveAttribute("data-has-due", "true");
  await expect(
    p.locator("[data-block-id]").filter({ hasText: "Review chapter" }),
  ).toHaveCount(0);
  await btn(p, "Task inbox").click();
  await btn(p, "Schedule Review chapter").click();
  await form(p).getByLabel("Start", { exact: true }).fill("17:00");
  await form(p).getByLabel("End", { exact: true }).fill("17:30");
  await form(p).getByText("Work sessions", { exact: true }).click();
  await form(p).getByRole("button", { name: "+ Add session" }).click();
  await form(p).getByLabel("Session 2 date").fill("2027-03-03");
  await form(p).locator("button[type=submit]").click();
  const blocks = p
    .locator("[data-block-id]")
    .filter({ hasText: "Review chapter" });
  await expect(blocks).toHaveCount(2);
  await p.getByRole("checkbox", { name: "Complete Review chapter" }).click();
  await expect(
    p
      .locator("[data-block-id][data-completed=true]")
      .filter({ hasText: "Review chapter" }),
  ).toHaveCount(2);
  await btn(p, "Edit Review chapter").click();
  await form(p)
    .getByRole("button", { name: "Archive task & sessions" })
    .click();
  await expect(blocks).toHaveCount(0);
  await p.reload();
  await btn(p, "Task inbox").click();
  await btn(p, "Archive").click();
  await btn(p, "Restore Review chapter").click();
  await btn(p, "Close").click();
  await expect(blocks).toHaveCount(2);
});
test("mobile capture and recovery from trash survive a reload", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 800 });
  await open(p);
  await btn(p, "Quick add").click();
  await form(p).getByLabel("Title", { exact: true }).fill("Later idea");
  await form(p).getByLabel("Keep in inbox").check();
  await form(p).getByLabel("Due date", { exact: true }).fill("2027-03-03");
  await btn(p, "Save to inbox").click();
  await btn(p, "Task inbox").click();
  await btn(p, "Move Later idea to trash").click();
  await p.reload();
  await expect(btn(p, "Task inbox")).toBeVisible();
  await p.keyboard.press("Control+k");
  await btn(p, "Trash").click();
  await btn(p, "Restore Later idea").click();
  await btn(p, "Search").click();
  await p
    .getByLabel("Search desk", { exact: true })
    .filter({ visible: true })
    .last()
    .fill("later idea");
  await expect(
    p.getByRole("dialog").getByText("Later idea", { exact: true }),
  ).toBeVisible();
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
test("a floating goal counts completed blocks and starts fresh on Monday", async ({
  page: p,
}) => {
  await open(p);
  await btn(p, "Quick add").click();
  await form(p).getByLabel("Title", { exact: true }).fill("Practice piano");
  await form(p).getByLabel("Repeat", { exact: true }).selectOption("target");
  await form(p).getByLabel("Times a week").fill("3");
  await form(p).locator("button[type=submit]").click();
  const weekly = p.locator(".task-strip").filter({ hasText: "Weekly goals" });
  await expect(weekly).toContainText("Practice piano 0/3");
  await p.getByRole("checkbox", { name: "Complete Practice piano" }).click();
  await weekly.getByRole("button").first().click();
  await expect(weekly).toContainText("1 done · 0 planned · 2 left");
  await weekly.getByRole("button", { name: /Practice piano.*2 left/ }).click();
  await form(p).getByLabel("Date", { exact: true }).fill("2027-03-03");
  await form(p).locator("button[type=submit]").click();
  await expect(weekly).toContainText("1/3");
  await btn(p, "Next week").last().click();
  await expect(weekly).toContainText("0/3");
});
