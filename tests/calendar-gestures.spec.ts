import { expect, test, type Locator, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function center(locator: Locator) {
  const rect = (await locator.boundingBox())!;
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

// Use the rendered hour ticks so the test also works with date-dependent
// start hours, Fit mode, or a scrolled grid.
async function slot(page: Page, day: number, hour: number) {
  const grid = page.locator(".tl-overview .calendar");
  const { x } = await center(grid.locator(".lane").nth(day));
  const pm = (h: number) => grid.getByText(h - 12 + " PM", { exact: true });
  const { y } = await center(pm(15));
  const tick = (await center(pm(16))).y - y;
  return { x, y: y + (hour - 15) * tick };
}

async function drag(page: Page, from: Locator, to: { x: number; y: number }) {
  const start = await center(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
}

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=timeline&mode=split");
  await expect(button(page, "Edit Prep demo")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
});

test("Split moves a task across days at the grabbed offset and saves the previewed time", async ({
  page,
}) => {
  const source = button(page, "Open Draft LinkedIn post on Mon, Mar 1");
  const target = button(page, "Open Draft LinkedIn post on Fri, Mar 5");
  await drag(page, source, await slot(page, 4, 17.78));
  await expect(page.locator(".calendar-drag-hint")).toContainText(
    "Fri, Mar 5 · 5:15 PM – 6:15 PM",
  );
  await expect(source).toHaveAttribute("title", /3:30 PM – 4:30 PM/);
  await page.mouse.up();
  await expect(source).toHaveCount(0);
  await expect(target).toHaveAttribute("title", /5:15 PM – 6:15 PM/);
  await expect(page.locator(".calendar-ghost, form.ei")).toHaveCount(0);
  await page.reload();
  await expect(target).toHaveAttribute("title", /5:15 PM – 6:15 PM/);
});

test("Split resizes in place at maximum zoom, cancels with Escape and supports Undo", async ({
  page,
}) => {
  await button(page, "Style").click();
  await page.getByRole("slider", { name: "Hour height" }).press("End");
  await button(page, "Done").click();
  const task = button(page, "Open Film a short video on Tue, Mar 2");
  const edge = task.locator("i");
  const hint = page.locator(".calendar-drag-hint");
  await edge.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const start = await center(edge);
  const resize = () => drag(page, edge, { x: start.x, y: start.y + 48 });
  await resize();
  await expect(hint).toContainText("3:00 PM – 5:00 PM");
  await page.keyboard.press("Escape");
  await expect(hint).toHaveCount(0);
  await page.mouse.up();
  await expect(task).toHaveAttribute("title", /3:00 PM – 4:30 PM/);
  await resize();
  await page.mouse.up();
  await expect(task).toHaveAttribute("title", /3:00 PM – 5:00 PM/);
  await button(page, "Undo").click();
  await expect(task).toHaveAttribute("title", /3:00 PM – 4:30 PM/);
  await expect(page.locator(".tl-overview")).toBeVisible();
});

test("list drops keep flex reservations and let untimed tasks run until the next item", async ({
  page,
}) => {
  const reading = button(page, "Edit Reading");
  await reading.scrollIntoViewIfNeeded();
  await drag(page, reading, await slot(page, 3, 15.25));
  await page.mouse.up();
  await expect(button(page, "Open Reading on Thu, Mar 4")).toHaveAttribute(
    "title",
    /3:15 PM – 3:35 PM/,
  );

  await page
    .locator(".tl-overview")
    .getByRole("button", { name: "Wed, Mar 3", exact: true })
    .click();
  const proposal = button(page, "Edit Send proposal");
  await proposal.scrollIntoViewIfNeeded();
  await drag(page, proposal, await slot(page, 2, 15.25));
  await expect(page.locator(".calendar-drag-hint")).toContainText(
    "Wed, Mar 3 · 3:15 PM – 4:00 PM",
  );
  await page.mouse.up();
  await expect(
    button(page, "Open Send proposal on Wed, Mar 3"),
  ).toHaveAttribute("title", /3:15 PM – 4:00 PM/);
});

test("dropping on a date keeps the original times even when the week is hidden", async ({
  page,
}) => {
  await button(page, "Hide week").click();
  await expect(button(page, "Show week")).toBeVisible();
  const date = button(page, "Wed, Mar 3");
  await drag(page, button(page, "Edit Prep demo"), await center(date));
  await expect(page.locator(".calendar-date-target")).toBeVisible();
  await page.mouse.up();
  await button(page, "Show week").click();
  await expect(button(page, "Open Prep demo on Wed, Mar 3")).toHaveAttribute(
    "title",
    /9:30 PM – 10:00 PM/,
  );
  await expect(page.locator("form.ei")).toHaveCount(0);
});

test("fixed blocks stay locked and dropping outside after an overlap cancels", async ({
  page,
}) => {
  const fixed = button(page, "Open Oro call on Mon, Mar 1");
  const routine = button(page, "Open Wind down on Mon, Mar 1");
  for (const block of [fixed, routine]) {
    await expect(block.locator("i")).toHaveCount(0);
    await expect(block).not.toHaveAttribute("data-calendar-source");
  }
  const task = button(page, "Open Draft LinkedIn post on Mon, Mar 1");
  await drag(page, task, await center(fixed));
  await expect(page.locator(".calendar-drag-hint")).toContainText("Overlap");
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect(task).toHaveAttribute("title", /3:30 PM – 4:30 PM/);
  await expect(page.locator(".calendar-ghost, form.ei")).toHaveCount(0);
});

test("holding a task at the lower edge scrolls the week and Escape cancels the move", async ({
  page,
}) => {
  const grid = page.locator(".tl-overview .calendar-overflow");
  const bounds = (await grid.boundingBox())!;
  const task = button(page, "Open Draft LinkedIn post on Mon, Mar 1");
  const { x } = await slot(page, 2, 16);
  const initial = await grid.evaluate((el) => el.scrollTop);
  await drag(page, task, { x, y: bounds.y + bounds.height - 7 });
  await expect
    .poll(() => grid.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(initial + 40);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(task).toHaveAttribute("title", /3:30 PM – 4:30 PM/);
  await expect(page.locator(".calendar-ghost, form.ei")).toHaveCount(0);
});

test.describe("phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("touch drag moves a calendar block without opening the editor", async ({
    page,
  }) => {
    const touch = await page.context().newCDPSession(page);
    const source = button(page, "Open Draft LinkedIn post on Mon, Mar 1");
    const origin = await center(source);
    const end = await slot(page, 3, 15.5);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [origin],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [end],
    });
    await expect(page.locator(".calendar-ghost")).toBeVisible();
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(
      button(page, "Open Draft LinkedIn post on Thu, Mar 4"),
    ).toHaveAttribute("title", /3:00 PM – 4:00 PM/);
    await expect(page.locator("form.ei")).toHaveCount(0);
  });
});
