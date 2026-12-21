import { test, expect, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const week = (page: Page) =>
  page.getByRole("complementary", { name: "Week overview" });
async function routines(page: Page, date: string) {
  await week(page).getByRole("button", { name: date, exact: true }).click();
  await button(page, "Routines").click();
}
test("a later bedtime shows tomorrow's conflict and keeps the appointment fixed", async ({
  page,
}) => {
  await page.goto("/");
  await routines(page, "Wed, Mar 3");
  const bedtime = page.getByLabel("Bedtime", { exact: true });
  const carry = page.getByLabel("Preserve sleep duration");
  const form = page.getByRole("dialog");
  await expect(bedtime).toHaveValue("00:00");
  await bedtime.fill("01:00");
  await expect(page.getByLabel("Start winding down")).toHaveValue("00:00");
  await expect(form).toContainText("Thu, Mar 4 · Wake at 8:00 AM");
  await expect(form).toContainText("Dentist appointment");
  await carry.uncheck();
  await expect(form).toContainText("6h of sleep");
  await expect(form).not.toContainText("Dentist appointment");
  await carry.check();
  await button(page, "Sleep at 12:30 AM").click();
  await expect(bedtime).toHaveValue("00:30");
  await button(page, "Save for Wed, Mar 3").click();
  await page.reload();
  await routines(page, "Thu, Mar 4");
  await expect(page.getByLabel("Wake up")).toHaveValue("07:30");
  await button(page, "Close").click();
  await expect(button(page, "Edit Dentist appointment")).toContainText(
    "8:30 AM",
  );
});
test("early bedtimes can recur across a week boundary on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await routines(page, "Sun, Mar 7");
  await page.getByLabel("Bedtime", { exact: true }).fill("23:00");
  await expect(page.getByLabel("Start winding down")).toHaveValue("22:00");
  await expect(page.getByRole("dialog")).toContainText(
    "Mon, Mar 8 · Wake at 6:00 AM",
  );
  await page.getByLabel("Apply routines to").selectOption("week");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await button(page, "Save repeating routines").click();
  await week(page)
    .getByRole("button", { name: "Next week", exact: true })
    .click();
  await routines(page, "Mon, Mar 8");
  await expect(page.getByLabel("Wake up")).toHaveValue("06:00");
});
