import { expect, test, type Page } from "@playwright/test";

async function openRoutines(page: Page) {
  await page.goto("/?demo=1");
  await page
    .getByRole("button", { name: "Desk settings", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Flexible routines", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Flexible routines",
    exact: true,
  });
  const button = (name: string | RegExp) =>
    dialog.getByRole("button", { name, exact: typeof name === "string" });
  return { dialog, button };
}

test("a workout template can be reviewed, changed and versioned from the next Monday", async ({
  page,
}) => {
  const { dialog, button } = await openRoutines(page);
  await button(/^Workouts/).click();
  await expect(dialog.getByLabel("Quota for Arms")).toHaveValue("2");
  await expect(button("Remove step 3 Abs")).toBeVisible();
  await dialog.getByLabel("Minutes each").fill("60");
  await button("Review plan").click();
  await expect(dialog).toContainText("5 per week");
  await expect(dialog).toContainText("Workouts · Legs");
  await button("Cancel").click();
  await expect(dialog.getByLabel("Minutes each")).toHaveValue("60");
  await button("Review plan").click();
  await button("Apply plan").click();
  await expect(dialog).toContainText("0/5 done");
  await expect(dialog).toContainText("Arms 0/2");
  await expect(dialog).toContainText("5 scheduled");
  await button("Edit Workouts").click();
  await dialog.getByLabel("Routine name").fill("Strength");
  await dialog.getByLabel("Quota for Arms").fill("1");
  await button("Review changes").click();
  await button("Apply changes").click();
  await expect(dialog).toContainText("0/5 done");
  await button(/Strength.*Starts/).click();
  await expect(dialog).toContainText("0/4 done");
  await expect(dialog).toContainText("Arms 0/1");
});

test("phone preview reports an impossible day and shows removals before pausing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { dialog, button } = await openRoutines(page);
  await button(/^Journaling/).click();
  await dialog.getByLabel("Minutes each").fill("1440");
  await button("Review plan").click();
  await expect(dialog).toContainText("sessions still need time");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await button("Cancel").click();
  await dialog.getByLabel("Minutes each").fill("15");
  await button("Review plan").click();
  await button("Apply plan").click();
  await button("Edit Journaling").click();
  await dialog.getByText("Pause routine", { exact: true }).click();
  await button("Review pause").click();
  await expect(dialog).toContainText("Remove future block");
  await button("Pause routine").click();
  await expect(dialog).toContainText("Ends Mon, Mar 1");
  await expect(button("Edit Journaling")).toHaveCount(0);
});

test("an existing completed workout counts once without a duplicate calendar block", async ({
  page,
}) => {
  const { dialog, button } = await openRoutines(page);
  await button(/^Workouts/).click();
  await button("Save without planning").click();
  await button("Save routine").click();
  await button(/^Arms.*Needs time/)
    .first()
    .click();
  await dialog.getByLabel("Use an existing block").selectOption("workout");
  await button("Link block").click();
  await expect(dialog).toContainText("1/5 done");
  await expect(dialog).toContainText("Arms 1/2");
  await expect(dialog).toContainText("4 unplanned");
  await button(/^Legs.*Needs time/)
    .first()
    .click();
  await expect(
    dialog
      .getByLabel("Use an existing block")
      .locator('option[value="workout"]'),
  ).toHaveCount(0);
});
