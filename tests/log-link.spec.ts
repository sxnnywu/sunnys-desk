import { expect, test } from "@playwright/test";

test("a planner block can be linked once per journal type without adding time", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const plan = page.getByRole("combobox", { name: "Planner block (optional)" });
  const meal = page.getByLabel("Meal", { exact: true });
  await page.goto("/?demo=1");
  await button("Quick log").click();
  await button("Meals").click();
  await meal.fill("Tomato soup");
  await expect(plan).not.toContainText("Wind down");
  await expect(plan).not.toContainText("Send meeting notes");
  await plan.selectOption("lunch");
  await button("Log meal").click();
  await button("Logs").click();
  const linked = page.getByText("Planned · Lunch break", { exact: true });
  await expect(linked).toHaveCount(1);
  await plan.selectOption("lunch");
  await expect(button("Log meal")).toHaveCount(0);
  await button("Edit existing meal").click();
  await expect(meal).toHaveValue("Tomato soup");
  await meal.fill("Tomato soup and toast");
  await button("Save changes").click();
  await expect(button("Edit Tomato soup and toast")).toBeVisible();
  await expect(linked).toHaveCount(1);
  await button("Activity").click();
  await page.getByLabel("Activity", { exact: true }).fill("Lunch walk");
  await plan.selectOption("lunch");
  await button("Log activity").click();
  await expect(linked).toHaveCount(1);
  await button("Edit Lunch walk").click();
  await page.getByLabel("Date", { exact: true }).fill("2027-02-28");
  await expect(plan).toHaveValue("");
  await expect(plan).toContainText("Send meeting notes");
  await button("Save changes").click();
  await expect(linked).toHaveCount(0);
  await button("Insights").click();
  await expect(
    page.getByRole("region", { name: "Planner time" }),
  ).toContainText("53h 15m");
});
