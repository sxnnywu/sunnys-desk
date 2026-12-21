import { test, expect, type Page } from "@playwright/test";
import { DEMO_CLOCK } from "../lib/clock";
import { prepareRoutine } from "../lib/routineChanges";
import type { RoutineData } from "../lib/flexible";

const key = "sunnys-desk:planner-v1";
const date = DEMO_CLOCK.today;
const dayList = (page: Page) =>
  page.getByRole("group", { name: "Wind-down sessions" }).first();
const monday = (page: Page) =>
  page.locator('[data-block-id="wind-2027-03-01"]');

async function sample(page: Page, wind = 1380, bed = 1440) {
  const empty: RoutineData = {
    items: [],
    boundaries: [{ date, wind, bed }],
    series: [],
  };
  const data = prepareRoutine(
    empty,
    { action: "windDownPair", date },
    DEMO_CLOCK,
    "sample",
  ).data;
  await page.goto("/?demo=1&editor=panel");
  await expect(
    page.getByRole("button", { name: "Desk settings", exact: true }),
  ).toBeVisible();
  await page.evaluate(
    ({ key, data }) => {
      const doc = JSON.parse(localStorage.getItem(key)!);
      Object.assign(doc.data, data);
      localStorage.setItem(key, JSON.stringify(doc));
    },
    { key, data },
  );
  await page.reload();
  await expect(dayList(page)).toBeVisible();
}

test("the side panel blocks unrelated tasks inside the parent, even with no end time", async ({
  page,
}) => {
  await sample(page);
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  const form = page.locator("form.ei");
  await form.getByLabel("Title", { exact: true }).fill("Other task");
  await form.getByLabel("Start", { exact: true }).fill("23:10");
  await expect(form.getByRole("alert")).toContainText("Wind down is protected");
  await form.getByLabel("End", { exact: true }).fill("23:40");
  await expect(
    form.getByRole("button", { name: "Choose another time" }),
  ).toBeDisabled();
  await form.getByLabel("Start", { exact: true }).fill("22:15");
  await expect(form.getByRole("button", { name: "Add item" })).toBeEnabled();
});

test("Daybook and Week check the same sessions, persist progress and undo independently", async ({
  page,
}, info) => {
  await sample(page);
  const day = dayList(page),
    week = monday(page);
  await expect(day).toContainText("0/2 done");
  await expect(day.getByRole("checkbox")).toHaveCount(2);
  await expect(week.getByRole("checkbox")).toHaveCount(2);
  await day.getByRole("checkbox", { name: "Complete Journalling" }).click();
  await expect(
    week.getByRole("checkbox", { name: /Reopen Journalling/ }),
  ).toBeChecked();
  await expect(day).toContainText("1/2 done");
  const reading = week.getByRole("checkbox", { name: /Complete Reading/ });
  await expect(reading).not.toBeChecked();
  await reading.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("daybook-week.png") });
  await reading.click();
  await expect(day).toContainText("2/2 done");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(day).toContainText("1/2 done");
  await page.reload();
  await expect(
    day.getByRole("checkbox", { name: "Reopen Journalling" }),
  ).toBeChecked();
  await expect(
    day.getByRole("checkbox", { name: "Complete Reading" }),
  ).not.toBeChecked();
  await week.getByRole("checkbox", { name: /Reopen Journalling/ }).click();
  await expect(day).toContainText("0/2 done");
});

test("wind-down previews adjust with the parent and don't save draft completion times", async ({
  page,
}) => {
  await sample(page);
  await monday(page)
    .getByRole("button", { name: /Open Wind down/ })
    .click();
  const dialog = page.getByRole("dialog");
  const wind = dialog.getByLabel("Start winding down");
  await wind.fill("23:15");
  const draft = dialog.getByRole("group", { name: "Wind-down sessions" });
  await expect(draft).toContainText("20m");
  await expect(draft).toContainText("25m");
  await expect(draft.getByRole("checkbox").first()).toBeDisabled();
  await wind.fill("23:40");
  await expect(draft).toContainText(/25 min.*20 min/);
  await wind.fill("23:35");
  await dialog.getByRole("button", { name: "Save for Mon, Mar 1" }).click();
  await expect(dayList(page)).toContainText("10m");
  await expect(dayList(page)).toContainText("15m");
  await expect(dayList(page)).toContainText("0/2 done");
});

test("a midnight carry shows only its own slices, with a shared completion record", async ({
  page,
}) => {
  await sample(page, 1425, 1485);
  const carry = page.locator('[data-block-id="wind-carry-2027-03-02"]');
  // Very short cells open the full checklist through the parent.
  await expect(monday(page).locator(".nr-cell")).toHaveCount(1);
  await expect(carry.locator(".nr-cell")).toHaveCount(2);
  await dayList(page)
    .getByRole("checkbox", { name: /Journalling/ })
    .click();
  await expect(
    carry.getByRole("button", { name: /Open Wind down/ }),
  ).toHaveAccessibleDescription(/1\/2 done.*Journalling.*Done.*Reading/);
  await carry.getByRole("button", { name: /Open Wind down/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("checkbox", { name: /Journalling/ }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("checkbox", { name: /Reading/ }),
  ).not.toBeChecked();
});

test("phone Daybook keeps separate touch targets and shows the shortfall", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await sample(page, 1420);
  const day = dayList(page);
  await expect(day).toContainText(/25 min.*20 min/);
  await day.getByRole("checkbox", { name: /Journalling/ }).click();
  await expect(day).toContainText("1/2 done");
  await expect(
    day.getByRole("checkbox", { name: /Reading/ }),
  ).not.toBeChecked();
  await page.screenshot({ path: info.outputPath("mobile-daybook.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
