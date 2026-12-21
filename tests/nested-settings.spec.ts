import { test, expect, type Page } from "@playwright/test";
import type { RoutineData } from "../lib/flexible";

const key = "sunnys-desk:planner-v1";
const state = (page: Page): Promise<RoutineData> =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).data, key);

async function settings(page: Page, night?: { wind: number; bed: number }) {
  await page.goto("/?demo=1");
  const settings = page.getByRole("button", {
    name: "Desk settings",
    exact: true,
  });
  if (night) {
    await expect(settings).toBeVisible();
    await page.evaluate(
      ({ key, night }) => {
        const doc = JSON.parse(localStorage.getItem(key)!);
        doc.data.boundaries = [{ date: "2027-03-01", ...night }];
        localStorage.setItem(key, JSON.stringify(doc));
      },
      { key, night },
    );
    await page.reload();
  }
  await settings.click();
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

test("Wind down previews both activities and tracks them independently without adding blocks", async ({
  page,
}) => {
  const { dialog, button } = await settings(page);
  const before = await state(page);
  await button(/^Wind down/).click();
  await expect(dialog).toContainText("11:00 PM–11:30 PM");
  await expect(dialog).toContainText("11:30 PM–12:00 AM");
  await expect(dialog).toContainText(
    "0m unstructured · No extra calendar time",
  );
  await button("Cancel").click();
  expect((await state(page)).routines).toEqual(before.routines);
  await button(/^Wind down/).click();
  await button("Apply plan").click();
  await expect(button("Find time")).toHaveCount(0);
  await expect.poll(async () => (await state(page)).routines?.length).toBe(2);
  expect((await state(page)).items).toEqual(before.items);
  await button(/^Journalling.*Scheduled/).click();
  await button("Mark complete").click();
  await expect(dialog).toContainText("1/2 done");
  await expect(button(/^Journalling.*Done/)).toBeVisible();
  await expect(button(/^Reading.*Scheduled/)).toBeVisible();
  await button("New routine").click();
  await expect(button(/^Wind down/)).toHaveCount(0);
});

test("a nested activity can use a separate free block for one day and return to Wind down", async ({
  page,
}) => {
  const { dialog, button } = await settings(page);
  await button(/^Wind down/).click();
  await button("Apply plan").click();
  await button(/^Reading.*Scheduled/).click();
  await button("Move outside Wind down").click();
  const input = dialog.getByLabel("Session start");
  await input.fill("23:10");
  await button("Move session").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await input.fill("22:10");
  await button("Move session").click();
  await button(/^Reading.*Outside Wind down.*10:10 PM/).click();
  await button("Return to Wind down").click();
  await expect(button(/^Reading.*11:30 PM/)).toBeVisible();
  await expect
    .poll(async () => (await state(page)).items.some((i) => !!i.routineKey))
    .toBe(false);
});

test("a short wind-down shows the split on a phone and warns when the minima do not fit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { dialog, button } = await settings(page, { wind: 1395, bed: 1440 });
  await button(/^Wind down/).click();
  await expect(dialog).toContainText("11:15 PM–11:35 PM");
  await expect(dialog).toContainText("11:35 PM–12:00 AM");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await button("Apply plan").click();
  await expect(button(/^Reading.*25m/)).toBeVisible();
  await button("New routine").click();
  await button(/^New routine/).click();
  await dialog.getByLabel("Routine name").fill("Stretch");
  await dialog.getByLabel("Placement").selectOption("wind-down");
  await expect(dialog.getByLabel("Order in routine")).toHaveValue("3");
  await dialog.getByLabel("Repeats").selectOption("daily");
  await dialog.getByLabel("Preferred minutes").fill("25");
  await dialog.getByLabel("Minimum minutes").fill("22");
  await button("Review plan").click();
  await expect(dialog.locator(".rf-warning")).toContainText(/47 min.*45 min/);
  await button("Cancel").click();
  await dialog.getByLabel("Minimum minutes").fill("10");
  await dialog.getByLabel("Placement").selectOption("screen-free-morning");
  await button("Review plan").click();
  await expect(dialog).toContainText("Screen-free morning");
  await expect(dialog).toContainText("7:00 AM–7:25 AM");
  await button("Apply plan").click();
  await button("Edit Stretch").click();
  await expect(dialog.getByLabel("Placement")).toHaveValue(
    "screen-free-morning",
  );
  await expect(dialog.getByLabel("Minimum minutes")).toHaveValue("10");
});

test("a single nested template can be paired later with the same overnight routine", async ({
  page,
}) => {
  const { dialog, button } = await settings(page, { wind: 1425, bed: 1485 });
  await button(/^Journaling/).click();
  await dialog.getByLabel("Placement").selectOption("wind-down");
  await expect(dialog.getByLabel("Missed sessions")).toHaveValue("expire");
  await expect(dialog.getByLabel("Preferred minutes")).toHaveValue("30");
  await expect(dialog.getByLabel("Minimum minutes")).toHaveValue("10");
  await button("Review plan").click();
  await expect(dialog).toContainText("11:45 PM–12:15 AM (+1 day)");
  await button("Apply plan").click();
  await button("New routine").click();
  await button(/^Wind down.*Add Reading/).click();
  await expect(dialog).toContainText("12:15 AM–12:45 AM (+1 day)");
  await button("Apply plan").click();
  await expect.poll(async () => (await state(page)).routines?.length).toBe(2);
});

test("a standalone routine can be moved inside Wind down without duplicating the current goal", async ({
  page,
}) => {
  const { dialog, button } = await settings(page);
  await button(/^Reading/).click();
  await button("Save without planning").click();
  await button("Save routine").click();
  await button("New routine").click();
  await expect(dialog).toContainText("Reading already has a routine");
  await expect(button(/^Wind down/)).toHaveCount(0);
  await button("Back").click();
  await button("Edit Reading").click();
  await dialog.getByLabel("Placement").selectOption("wind-down");
  await dialog.getByLabel("Minimum minutes").fill("15");
  await button("Review changes").click();
  await expect(dialog).toContainText("Tue, Mar 2 · 11:00 PM–12:00 AM");
  await button("Apply changes").click();
  await expect(button(/^Reading.*Needs time/)).toBeVisible();
  await button(/^Reading.*Starts/).click();
  await expect(button(/^Reading.*11:00 PM.*Scheduled/)).toBeVisible();
});

test("a missed night stays in history with its own time and no catch-up", async ({
  page,
}) => {
  const { dialog, button } = await settings(page);
  await button(/^Reading/).click();
  await dialog.getByLabel("Placement").selectOption("wind-down");
  await dialog.getByLabel("Start date", { exact: true }).fill("2027-02-28");
  await button("Review plan").click();
  await button("Apply plan").click();
  await button("History").click();
  await dialog.getByText("Reading · 0%").click();
  await expect(
    button(/^Sun, Feb 28.*Inside Wind down.*11:00 PM.*Expired/),
  ).toBeVisible();
  await expect(dialog).not.toContainText("to catch up");
});
