import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from "@playwright/test";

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

test("the grid and resized block stay put throughout a hosted save", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
  );
  await page.clock.setFixedTime(new Date("2027-03-01T21:20:00Z"));
  const workspace = await page.evaluate(() => {
    const desk = JSON.parse(localStorage.getItem("sunnys-desk:planner-v1")!);
    desk.prefs.categories = [];
    desk.data.calendar = { syncAll: true, destination: "fixture" };
    return { ...desk, schema: 1, timeZone: "America/Toronto" };
  });
  const save = Promise.withResolvers<Route>();
  await page.route("**/api/**", (route) => {
    const req = route.request();
    if (!req.url().endsWith("/api/desk")) return route.fulfill({ json: {} });
    if (req.method() === "PUT") return save.resolve(route);
    return route.fulfill({
      json: { document: workspace, version: "1", local: false },
    });
  });
  await page.goto("/?live=1");
  const reconnect = page.getByRole("button", {
    name: /Reconnect Google Calendar/,
  });
  await expect(reconnect).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const task = button(page, "Open Film a short video on Tue, Mar 2");
  const edge = task.locator(".calendar-resize");
  const top = async (el: Locator) => (await el.boundingBox())!.y;
  const grid = page.locator(".tl-overview .calendar-overflow");
  const initialGrid = await top(grid);
  const initialTask = await top(task);
  const from = await center(edge);
  await drag(page, edge, { x: from.x, y: from.y + 14 });
  await expect(page.locator(".calendar-drag-hint")).toContainText("4:45 PM");
  await page.mouse.up();
  const request = await save.promise;
  expect(await top(grid)).toBeCloseTo(initialGrid, 1);
  expect(await top(task)).toBeCloseTo(initialTask, 1);
  await request.fulfill({ json: { version: "2" } });
  await expect(reconnect).toBeEnabled();
  await expect(task).toHaveAttribute("title", /3:00 PM – 4:45 PM/);
  expect(await top(grid)).toBeCloseTo(initialGrid, 1);
  expect(await top(task)).toBeCloseTo(initialTask, 1);
});

async function placeDraft(page: Page, start: number, end: number) {
  await page.evaluate(
    ({ start, end }) => {
      const key = "sunnys-desk:planner-v1";
      const desk = JSON.parse(localStorage.getItem(key)!);
      const task = desk.data.items.find(
        (item: { id: string }) => item.id === "draft",
      );
      Object.assign(task, { start, end });
      localStorage.setItem(key, JSON.stringify(desk));
    },
    { start, end },
  );
  await page.reload();
  const source = button(page, "Open Draft LinkedIn post on Mon, Mar 1");
  await expect(source).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return source;
}

test("moving the earliest block later leaves the visible hours in place", async ({
  page,
}) => {
  const source = await placeDraft(page, 360, 420);
  await page
    .locator(".tl-overview .calendar-overflow")
    .evaluate((grid) => (grid.scrollTop = 0));
  await drag(page, source, await slot(page, 0, 9.5));
  await expect(page.locator(".calendar-drag-hint")).toContainText(
    "9:00 AM – 10:00 AM",
  );
  const preview = await center(page.locator(".calendar-ghost"));
  await page.mouse.up();
  await expect(source).toHaveAttribute("title", /9:00 AM – 10:00 AM/);
  expect((await center(source)).y).toBeCloseTo(preview.y, 0);
});

test("dragging straight across preserves exact start and end minutes", async ({
  page,
}) => {
  const source = await placeDraft(page, 936, 966);
  await expect(source).toHaveAttribute("title", /3:36 PM – 4:06 PM/);
  const { y } = await center(source);
  const { x } = await slot(page, 3, 16);
  await drag(page, source, { x, y });
  const preview = page.locator(".calendar-ghost");
  await expect(preview).toBeVisible();
  expect((await center(preview)).y).toBeCloseTo(y, 0);
  await page.mouse.up();
  const moved = button(page, "Open Draft LinkedIn post on Thu, Mar 4");
  await expect(moved).toHaveAttribute("title", /3:36 PM – 4:06 PM/);
  expect((await center(moved)).y).toBeCloseTo(y, 0);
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

test("fixed events move and resize directly, retaining their fixed status", async ({
  page,
}) => {
  const fixed = button(page, "Open Oro call on Mon, Mar 1");
  await drag(page, fixed, await slot(page, 1, 16.5));
  await page.mouse.up();
  const moved = button(page, "Open Oro call on Tue, Mar 2");
  await expect(moved).toHaveAttribute("title", /4:00 PM – 5:00 PM/);
  await drag(
    page,
    moved.locator(".calendar-resize"),
    await slot(page, 1, 17.5),
  );
  await page.mouse.up();
  await expect(moved).toHaveAttribute("title", /4:00 PM – 5:30 PM/);
  await expect(moved).toHaveAttribute("aria-description", /Fixed time/);
  await expect(page.locator("form.ei")).toHaveCount(0);
  await page.reload();
  await expect(moved).toHaveAttribute("title", /4:00 PM – 5:30 PM/);
});
test("routines stay protected and dropping outside after an overlap cancels", async ({
  page,
}) => {
  const fixed = button(page, "Open Oro call on Mon, Mar 1");
  const routine = button(page, "Open Wind down on Mon, Mar 1");
  for (const block of [routine]) {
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

test("resizing the arrival side of a fixed overnight event saves a single source row", async ({
  page,
}) => {
  await page.evaluate(() => {
    const key = "sunnys-desk:planner-v1",
      desk = JSON.parse(localStorage.getItem(key)!);
    desk.data.items.push({
      id: "flight",
      date: "2027-03-01",
      title: "Late flight",
      category: "Work",
      kind: "event",
      start: 1380,
      end: 1560,
    });
    localStorage.setItem(key, JSON.stringify(desk));
  });
  await page.reload();
  const arrival = button(page, "Open Late flight on Tue, Mar 2");
  const edge = arrival.locator(".calendar-resize");
  await edge.scrollIntoViewIfNeeded();
  await drag(page, edge, await slot(page, 1, 3));
  await page.mouse.up();
  await expect(arrival).toHaveAttribute("title", /3:00 AM/);
  await expect(button(page, "Open Late flight on Mon, Mar 1")).toHaveAttribute(
    "title",
    /11:00 PM – 3:00 AM/,
  );
  expect(
    await page.evaluate(() =>
      JSON.parse(
        localStorage.getItem("sunnys-desk:planner-v1")!,
      ).data.items.filter((i: { id: string }) => i.id === "flight"),
    ),
  ).toMatchObject([{ start: 1380, end: 1620 }]);
});

test("moving a Pacific repeat in an Eastern calendar only updates the grabbed occurrence", async ({
  page,
}) => {
  await page.evaluate(() => {
    const key = "sunnys-desk:planner-v1",
      desk = JSON.parse(localStorage.getItem(key)!);
    const template = {
      id: "test-team-pacific",
      seriesId: "series-0",
      occurrence: "2027-03-01",
      date: "2027-03-01",
      title: "Weekly team",
      category: "Work",
      kind: "event",
      start: 720,
      end: 780,
      timing: { zone: "America/Los_Angeles" },
    };
    desk.data.series = [
      {
        id: template.seriesId,
        template,
        anchor: template.date,
        skipped: [],
        rule: { frequency: "weekly", interval: 1, days: [0], missed: "expire" },
      },
    ];
    desk.data.schedule = {
      mode: "manual",
      zone: "America/Toronto",
      profiles: [],
      vacations: [],
      travel: [],
    };
    localStorage.setItem(key, JSON.stringify(desk));
  });
  await page.reload();
  const block = button(page, "Open Weekly team on Mon, Mar 1");
  await expect(block).toHaveAttribute("title", /3:00 PM – 4:00 PM/);
  await drag(page, block, await slot(page, 0, 17.5));
  await page.mouse.up();
  await expect(block).toHaveAttribute("title", /5:00 PM – 6:00 PM/);
  const data = await page.evaluate(
    () => JSON.parse(localStorage.getItem("sunnys-desk:planner-v1")!).data,
  );
  expect(
    data.items.find((i: { id: string }) => i.id === "test-team-pacific"),
  ).toMatchObject({
    exception: true,
    start: 840,
    end: 900,
    timing: {
      zone: "America/Los_Angeles",
      instant: "2027-03-01T22:00:00.000Z",
    },
  });
  expect(data.series[0].template.start).toEqual(720);
  await page
    .locator(".tl-dates")
    .getByRole("button", { name: "Next week" })
    .click();
  await expect(button(page, "Open Weekly team on Mon, Mar 8")).toHaveAttribute(
    "title",
    /3:00 PM – 4:00 PM/,
  );
});
