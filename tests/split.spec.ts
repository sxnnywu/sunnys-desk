import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const separator = (page: Page) =>
  page.getByRole("separator", { name: "Resize timeline and week" });

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=timeline&mode=split");
  await expect(page.locator(".workspace .tl-overview")).toBeVisible();
});

test("dragging the divider resizes both panes, persists and resets on double-click", async ({
  page,
}) => {
  const handle = separator(page);
  const width = (selector: string) =>
    page
      .locator(".workspace .tl-split " + selector)
      .evaluate((el) => el.clientWidth);
  await expect(handle).toBeVisible();
  const initial = Number(await handle.getAttribute("aria-valuenow"));
  const timeline = await width(".tl");
  const week = await width(".tl-overview");
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 72, y, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => width(".tl")).toBeGreaterThan(timeline);
  await expect.poll(() => width(".tl-overview")).toBeLessThan(week);
  const resized = Number(await handle.getAttribute("aria-valuenow"));
  expect(resized).toBeGreaterThan(initial);
  await page.reload();
  await expect(handle).toHaveAttribute("aria-valuenow", String(resized));
  await expect.poll(() => width(".tl")).toBeGreaterThan(timeline);
  await handle.dblclick();
  await expect(handle).toHaveAttribute("aria-valuenow", String(initial));
  await expect.poll(() => width(".tl")).toBe(timeline);
});

test("arrow keys adjust the list by two points and Enter restores its default", async ({
  page,
}) => {
  const handle = separator(page);
  await expect(handle).toBeVisible();
  const initial = Number(await handle.getAttribute("aria-valuenow"));
  await handle.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", String(initial + 2));
  await handle.press("ArrowLeft");
  await handle.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", String(initial - 2));
  await handle.press("Enter");
  await expect(handle).toHaveAttribute("aria-valuenow", String(initial));
});

test("calendar text changes event labels independently and survives reload", async ({
  page,
}) => {
  const event = page.locator(".workspace .tl-overview .block-event").first();
  const task = page.locator(".workspace .tl-name strong").first();
  const day = page
    .locator(".workspace .tl-overview .day-heads button b")
    .first();
  const sizes = page.getByRole("group", { name: "Calendar text", exact: true });
  await expect(event).toHaveCSS("font-size", "10px");
  await button(page, "Style").click();
  await expect(sizes).toBeVisible();
  const taskSize = await task.evaluate((el) => getComputedStyle(el).fontSize);
  const daySize = await day.evaluate((el) => getComputedStyle(el).fontSize);
  for (const size of [11, 10, 12]) {
    await sizes
      .getByRole("button", { name: size + " px", exact: true })
      .click();
    await expect(event).toHaveCSS("font-size", size + "px");
    await expect(task).toHaveCSS("font-size", taskSize);
    await expect(day).toHaveCSS("font-size", daySize);
  }
  await button(page, "Close style panel").click();
  await expect(event).toHaveCSS("font-size", "12px");
  await page.reload();
  await expect(event).toHaveCSS("font-size", "12px");
});

test("the divider is absent for a hidden week and a phone-sized stack", async ({
  page,
}) => {
  const handle = separator(page);
  await expect(handle).toBeVisible();
  await button(page, "Hide week").click();
  await expect(handle).toBeHidden();
  await button(page, "Show week").click();
  await expect(handle).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(handle).toBeHidden();
  await expect(page.locator(".workspace .tl-overview")).toBeVisible();
  await expect(button(page, "Edit Prep demo")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await button(page, "Style").click();
  await button(page, "Type").click();
  await button(page, "11 px").click();
  await expect(page.locator(".tl-overview .block-event").first()).toHaveCSS(
    "font-size",
    "11px",
  );
  await button(page, "Close style panel").click();
});

test("Style stays available in the full week and keeps the chosen split", async ({
  page,
}) => {
  const handle = separator(page);
  await handle.press("Home");
  const narrow = await handle.getAttribute("aria-valuenow");
  expect(
    await page.locator(".tl-split .tl").evaluate((el) => el.clientWidth),
  ).toBeGreaterThanOrEqual(340);
  await button(page, "Expand week").click();
  await button(page, "Style").click();
  await button(page, "Blush").click();
  await button(page, "Airy").click();
  await button(page, "11 px").click();
  await expect(page.locator(".expanded .block-event").first()).toHaveCSS(
    "font-size",
    "11px",
  );
  await button(page, "Back to Timeline").click();
  await expect(page.locator(".tl-overview .block-event").first()).toHaveCSS(
    "font-size",
    "11px",
  );
  await button(page, "10 px").click();
  await button(page, "Done").click();
  await expect(handle).toHaveAttribute("aria-valuenow", narrow!);
  await handle.press("End");
  await expect
    .poll(() => page.locator(".tl-overview").evaluate((el) => el.clientWidth))
    .toBeGreaterThanOrEqual(405);
  await handle.press("Enter");
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-palette",
    "blush",
  );
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-spacing",
    "Airy",
  );
});

test("Sunny restores custom styling without changing the calendar text size", async ({
  page,
}) => {
  await button(page, "Style").click();
  await button(page, "12 px").click();
  await button(page, "Paper").click();
  await button(page, "Sunny").click();
  const workspace = page.locator(".workspace");
  await expect(workspace).toHaveAttribute("data-type", "Newsreader");
  await expect(workspace).toHaveAttribute("data-body", "DM Sans");
  await expect(workspace).toHaveAttribute("data-palette", "blush");
  await expect(workspace).toHaveAttribute("data-strength", "Pastel");
  await expect(workspace).toHaveAttribute("data-spacing", "Airy");
  await expect(button(page, "12 px")).toHaveAttribute("aria-pressed", "true");
  await button(page, "10 px").click();
  await page.reload();
  await button(page, "Style").click();
  await expect(button(page, "Sunny")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "10 px")).toHaveAttribute("aria-pressed", "true");
});
