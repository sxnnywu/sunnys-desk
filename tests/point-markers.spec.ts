import { expect, test, type Locator, type Page } from "@playwright/test";

const demo = "/?demo=1&editor=inline";
const key = "sunnys-desk:planner-v1";
const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
const cue = (page: Page, date = "Mon, Mar 1") =>
  button(page, "Open Carousel cue on " + date);
const editor = (page: Page) => page.locator("form.ei");
const source = {
  id: "fixture-1",
  start: "2027-03-01T17:23:00",
  end: null,
  url: "https://www.notion.so/fixture-1",
  notes: "First line\nSecond line",
  status: "In progress",
  category: "Content",
};

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ page }) => {
  await page.goto(demo);
  await expect(button(page, "Edit Prep demo")).toBeVisible();
  await page.waitForFunction((key) => localStorage.getItem(key), key);
  await page.evaluate(
    ({ key, source }) => {
      const fixture = JSON.parse(localStorage.getItem(key)!);
      fixture.data.items.push({
        id: "fixture-1",
        title: "Carousel cue",
        kind: "task",
        inProgress: true,
        source,
        category: "Content",
        date: "2027-03-01",
        start: 1043,
        end: null,
      });
      localStorage.setItem(key, JSON.stringify(fixture));
    },
    { key, source },
  );
  await page.goto(demo);
  await expect(cue(page)).toBeVisible();
});

test("imported rows keep editable status and notes without a Notion link", async ({
  page,
}) => {
  await expect(cue(page)).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 7:00 PM",
  );
  await expect(cue(page)).toHaveClass(/conflict/);
  const row = button(page, "Edit Carousel cue");
  await expect(row).toContainText("In progress");
  await expect(row).toContainText("1h 37m");
  await expect(row).toContainText("7:00 PM");
  await row.click();
  const form = editor(page);
  await expect(form.getByLabel("Status", { exact: true })).toHaveValue(
    "in-progress",
  );
  await form.getByLabel("Status", { exact: true }).selectOption("not-started");
  await expect(form.getByRole("link", { name: /notion/i })).toHaveCount(0);
  await expect(form.locator(`a[href="${source.url}"]`)).toHaveCount(0);
  await form.getByText("Notes from Notion").click();
  await expect(form.getByText("First line Second line")).toBeVisible();
  await form.getByLabel("Start", { exact: true }).clear();
  await form.getByLabel("Start", { exact: true }).fill("18:07");
  await expect(form.getByLabel("End", { exact: true })).toHaveValue("");
  await button(form, "Save changes").click();
  await page.goto(demo);
  await expect(cue(page)).toHaveAttribute(
    "title",
    "Carousel cue · 6:07 PM – 7:00 PM",
  );
  expect(
    await page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)!).data.items.find(
          (i: { id: string }) => i.id === "fixture-1",
        ).source.url,
      key,
    ),
  ).toBe(source.url);
  await expect(cue(page)).not.toHaveClass(/conflict/);
  await expect(row).not.toContainText("In progress");
  await row.click();
  await editor(page).getByLabel("Status").selectOption("in-progress");
  await button(form, "Save changes").click();
  await expect(row).toContainText("In progress");
});

test("a start one minute later shortens the previous item without widening either block", async ({
  page,
}) => {
  await button(page, "Quick add").click();
  const form = editor(page);
  await form.getByLabel("Title", { exact: true }).fill("Send link");
  await form.getByLabel("Start", { exact: true }).fill("17:24");
  await expect(button(form, "Auto end")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(form).toContainText("Oro call");
  await button(form, "Save with overlap").click();
  const marker = button(page, "Open Send link on Mon, Mar 1");
  await expect(marker).toHaveAttribute(
    "title",
    "Send link · 5:24 PM – 7:00 PM",
  );
  await expect(cue(page)).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 5:24 PM",
  );
  const a = (await cue(page).boundingBox())!;
  const b = (await marker.boundingBox())!;
  expect(a.x).toBeCloseTo(b.x, 0);
  expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1);
  expect(a.height).toBeLessThan(2);
});

test("moving preserves the precise minute, and only an explicit resize adds an end", async ({
  page,
}) => {
  const marker = cue(page);
  await marker.scrollIntoViewIfNeeded();
  const rect = (await marker.boundingBox())!;
  const target = (await page
    .locator(".tl-overview .lane")
    .nth(2)
    .boundingBox())!;
  const x = target.x + target.width / 2,
    y = rect.y + rect.height / 2;
  await page.mouse.move(rect.x + rect.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 8 });
  await expect(page.locator(".calendar-drag-hint")).toContainText(
    "Wed, Mar 3 · 5:23 PM – 6:00 PM",
  );
  const ghost = (await page.locator(".calendar-ghost").boundingBox())!;
  await page.mouse.up();
  const moved = cue(page, "Wed, Mar 3");
  await expect(moved).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 6:00 PM",
  );
  await expect(moved).toHaveAttribute("aria-description", /Until next item/);
  expect((await moved.boundingBox())!.height).toBeCloseTo(ghost.height, 0);
  const saved = await page.evaluate(
    (key) =>
      JSON.parse(localStorage.getItem(key)!).data.items.find(
        (item: { id: string }) => item.id === "fixture-1",
      ),
    key,
  );
  expect(saved).toMatchObject({
    date: "2027-03-03",
    start: 1043,
    end: null,
    source,
  });
  const edge = (await moved.locator(".calendar-resize").boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    edge.x + edge.width / 2,
    edge.y + edge.height / 2 + 14,
    { steps: 6 },
  );
  // The automatic end is dinner's start. Extending it creates a clash.
  await expect(page.locator(".calendar-drag-hint")).toContainText(
    "5:23 PM – 6:15 PM",
  );
  await page.mouse.up();
  await expect(editor(page)).toContainText("Overlapping plans");
  await expect(moved).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 6:00 PM",
  );
  await button(editor(page), "Save with overlap").click();
  await expect(moved).toHaveAttribute("title", /5:23 PM – 6:15 PM/);
  await button(page, "Undo").click();
  await expect(moved).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 6:00 PM",
  );
  await expect(moved).toHaveAttribute("aria-description", /Until next item/);
});

test("replanning an imported start uses the destination day's next item", async ({
  page,
}) => {
  await button(page, "Replan Carousel cue").click();
  const dialog = page.getByRole("dialog", { name: "Replan Carousel cue" });
  await button(dialog, "Tomorrow").click();
  await expect(dialog.getByRole("status")).toContainText(
    "Tue, Mar 2 · 5:23 PM – 6:00 PM",
  );
  await button(dialog, "Move task").click();
  await expect(cue(page, "Tue, Mar 2")).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 6:00 PM",
  );
});

test("dragging from the list changes the start only, and dropping outside cancels", async ({
  page,
}) => {
  const row = button(page, "Edit Carousel cue");
  await row.scrollIntoViewIfNeeded();
  const from = (await row.boundingBox())!;
  const grid = page.locator(".tl-overview .calendar");
  const lane = (await grid.locator(".lane").nth(3).boundingBox())!;
  const tick = (await grid.getByText("4 PM", { exact: true }).boundingBox())!;
  const drag = async () => {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(lane.x + lane.width / 2, tick.y + tick.height / 2, {
      steps: 10,
    });
    await expect(page.locator(".calendar-drag-hint")).toContainText(
      "Thu, Mar 4 · 4:00 PM – 4:30 PM",
    );
    await expect(page.locator(".calendar-ghost")).not.toHaveClass(
      /calendar-point/,
    );
  };
  await drag();
  await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect(cue(page)).toHaveAttribute(
    "title",
    "Carousel cue · 5:23 PM – 7:00 PM",
  );
  await drag();
  await page.mouse.up();
  await expect(cue(page, "Thu, Mar 4")).toHaveAttribute(
    "title",
    "Carousel cue · 4:00 PM – 4:30 PM",
  );
});

test("point status and notes fit a narrow editor", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await button(page, "Edit Carousel cue").click();
  const form = editor(page);
  await form.getByText("Notes from Notion").click();
  await expect(form.getByLabel("Status")).toBeVisible();
  await expect(button(form, "Auto end")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect
    .poll(() => form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    .toBe(true);
});

test("deleting the next event keeps the visible end through undo, redo and reload", async ({
  page,
}) => {
  const dinner = button(page, "Edit Dinner with Mia");
  const range = "Carousel cue · 5:23 PM – 7:00 PM";
  const savedEnd = () =>
    page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)!).data.items.find(
          (row: { id: string }) => row.id === "fixture-1",
        ).end,
      key,
    );
  await expect(cue(page)).toHaveAttribute("title", range);
  await dinner.click();
  await button(editor(page), "Delete").click();
  await button(page, "Delete item").click();
  await expect(dinner).toHaveCount(0);
  await expect(cue(page)).toHaveAttribute("title", range);
  await expect.poll(savedEnd).toBe(1140);
  await page.keyboard.press("Meta+z");
  await expect(dinner).toBeVisible();
  await expect.poll(savedEnd).toBeNull();
  await page.keyboard.press("Meta+Shift+z");
  await expect(dinner).toHaveCount(0);
  await expect.poll(savedEnd).toBe(1140);
  await page.goto(demo);
  await expect(cue(page)).toHaveAttribute("title", range);
});
