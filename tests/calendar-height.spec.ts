import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const slider = (page: Page) =>
  page.getByRole("slider", { name: "Hour height", exact: true });

// Measure the rendered grid and a one-hour appointment in either calendar.
// Appointment blocks leave a pixel at each end for the grid lines.
async function expectHour(page: Page, pixels: number) {
  const labels = page.locator(".workspace .timeline-canvas .hour-labels");
  await expect
    .poll(() =>
      labels.evaluate((el) => {
        const [a, b] = el.querySelectorAll("span");
        return b.getBoundingClientRect().top - a.getBoundingClientRect().top;
      }),
    )
    .toBeCloseTo(pixels, 0);
  const call = button(page, "Open Oro call on Mon, Mar 1");
  await expect
    .poll(() => call.evaluate((el) => el.getBoundingClientRect().height))
    .toBeCloseTo(pixels - 2, 0);
}

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=timeline&mode=split");
  await expect(page.locator(".workspace .tl-overview")).toBeVisible();
});

test("hour height resizes the week live without changing text or row spacing, and reverts", async ({
  page,
}) => {
  await button(page, "Style").click();
  const height = slider(page);
  await expect(height).toHaveValue("56");
  const row = button(page, "Edit Prep demo");
  const rowHeight = await row.evaluate((el) => el.clientHeight);
  const event = button(page, "Open Oro call on Mon, Mar 1");
  await expectHour(page, 56);

  await height.press("Home");
  await expectHour(page, 32);
  await height.press("ArrowRight");
  await expectHour(page, 34);
  await height.press("End");
  await expectHour(page, 96);
  await expect(event).toHaveCSS("font-size", "10px");
  expect(await row.evaluate((el) => el.clientHeight)).toBe(rowHeight);

  await button(page, "Revert").click();
  await expect(height).toHaveValue("56");
  await expectHour(page, 56);
});

test("Split and expanded week share the saved scale through presets and reload", async ({
  page,
}) => {
  await button(page, "Style").click();
  await slider(page).press("End");
  await button(page, "Paper").click();
  await expectHour(page, 96);

  await button(page, "Expand week").click();
  await expect(page.locator(".workspace .week-pane.expanded")).toBeVisible();
  await expectHour(page, 96);
  await slider(page).press("ArrowLeft");
  await expectHour(page, 94);
  await button(page, "Back to Timeline").click();
  await expectHour(page, 94);
  await button(page, "Done").click();

  await page.reload();
  await expect(page.locator(".workspace .tl-overview")).toBeVisible();
  await expectHour(page, 94);
  await button(page, "Expand week").click();
  await button(page, "Style").click();
  await expect(slider(page)).toHaveValue("94");
  await expectHour(page, 94);
});

test("phone Spacing adjusts the scrollable week while the date strip stays pinned", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Style").click();
  await button(page, "Spacing").click();
  await slider(page).press("End");
  await expectHour(page, 96);
  await button(page, "Close style panel").click();
  await expect(page.getByLabel("Timeline style", { exact: true })).toBeHidden();

  const viewport = page.locator(".workspace .tl-overview .calendar-overflow");
  const dates = viewport.locator(".day-heads");
  await expect(viewport).toHaveCSS("overflow-y", /auto|scroll/);
  await expect(dates).toHaveCSS("position", "sticky");
  await viewport.evaluate((el) => {
    el.scrollTop = 0;
  });
  const top = await dates.evaluate((el) => el.getBoundingClientRect().top);
  await viewport.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect
    .poll(() => viewport.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(96);
  await expect
    .poll(() => dates.evaluate((el) => el.getBoundingClientRect().top))
    .toBeCloseTo(top, 0);
  await dates.getByRole("button", { name: "Thu, Mar 4" }).click();
  await expect(button(page, "Edit Research notes")).toBeVisible();
});

test("Fit shows the whole Split day on desktop and restores the last custom height", async ({
  page,
}) => {
  await button(page, "Style").click();
  await button(page, "Sunny").click();
  await slider(page).press("End");
  await button(page, "Fit").click();
  const viewport = page.locator(".tl-overview .calendar-overflow");
  await expect
    .poll(() => viewport.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeLessThanOrEqual(1);
  await page.reload();
  await button(page, "Style").click();
  await expect(button(page, "Fit")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Fit").click();
  await expectHour(page, 96);
});

test("a long event keeps its label as the start scrolls behind the dates", async ({
  page,
}) => {
  const area = page.locator(".tl-overview .calendar-overflow");
  await area.evaluate((el) => {
    el.scrollTop = 3 * 56;
  });
  const dates = area.locator(".day-heads");
  const title = button(page, "Open Design review on Mon, Mar 1").locator(
    ".wide-title",
  );
  const lowerEdge = await dates.evaluate(
    (el) => el.getBoundingClientRect().bottom,
  );
  await expect
    .poll(() => title.evaluate((el) => el.getBoundingClientRect().top))
    .toBeGreaterThanOrEqual(lowerEdge);
  await expect(title).toBeInViewport();
});
