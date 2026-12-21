import { expect, test, type Page } from "@playwright/test";

const key = "sunnys-desk:planner-v1";
test("marking a miss and rebalancing is a single reviewable, undoable change", async ({
  page,
}) => {
  await page
    .locator(".task-strip button")
    .filter({ hasText: "Routines" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Flexible routines" });
  await dialog
    .getByRole("button", { name: /Scheduled/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: /Mark missed & review/ }).click();
  await expect(dialog).toContainText("Tue, Mar 2");
  expect((await state(page)).routineRecords).toBeUndefined();
  await dialog.getByRole("button", { name: "Apply plan" }).click();
  await button(page, "Close").click();
  const block = page.locator('[data-block-id="session"]');
  await expect(block).toHaveAccessibleName("Open Practice on Tue, Mar 2");
  const [record] = (await state(page)).routineRecords;
  expect(record.moves).toBe(1);
  expect(record.misses).toEqual(["2027-03-01T16:20"]);
  await button(page, "Undo").click();
  await expect(block).toHaveAccessibleName("Open Practice on Mon, Mar 1");
  await expect
    .poll(async () => (await state(page)).routineRecords)
    .toBeUndefined();
});
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const state = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).data, key);

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/?demo=1&editor=panel");
  await expect(button(page, "Edit Prep demo")).toBeVisible();
  await page.evaluate((k) => {
    const doc = JSON.parse(localStorage.getItem(k)!);
    const since = "2027-03-01";
    doc.data.routines = [
      {
        id: "practice",
        title: "Practice",
        category: "Learning",
        since,
        period: "weekly",
        count: 1,
        minutes: 60,
        carry: false,
        priority: "normal",
        strategy: "front",
      },
    ];
    doc.data.items = [
      {
        id: "session",
        routineKey: "practice:" + since + ":0",
        title: "Practice",
        category: "Learning",
        date: since,
        kind: "task",
        start: 1020,
        end: 1080,
      },
    ];
    localStorage.setItem(k, JSON.stringify(doc));
  }, key);
  await page.reload();
  await expect(button(page, "Edit Practice")).toBeVisible();
});
test("dragging a routine keeps its obligation across reload, removal, undo and completion", async ({
  page,
}) => {
  const block = page.locator('[data-block-id="session"]');
  await expect(block).toHaveAttribute("title", /Flexible routine/);
  await page.evaluate(() => document.fonts.ready);
  await block.scrollIntoViewIfNeeded();
  const box = (await block.boundingBox())!;
  const target = (await page
    .locator(".tl-overview .calendar .lane")
    .nth(2)
    .boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, box.y + box.height / 2, {
    steps: 10,
  });
  await expect(page.locator(".calendar-drag-hint")).toContainText("Wed, Mar 3");
  await page.mouse.up();
  await expect(block).toHaveAccessibleName("Open Practice on Wed, Mar 3");
  await expect
    .poll(async () => (await state(page)).routineRecords?.[0].moves)
    .toBe(1);
  await page.reload();
  await expect(block).toHaveAccessibleName("Open Practice on Wed, Mar 3");
  await block.click();
  await button(page, "Remove block").click();
  await button(page, "Remove block").click();
  await expect(block).toHaveCount(0);
  await expect(page.getByText("0/1 done · 1h to plan")).toBeVisible();
  await button(page, "Undo").click();
  await expect(block).toBeVisible();
  await page.getByRole("checkbox", { name: "Complete Practice" }).click();
  await expect(page.getByText("1/1 done")).toBeVisible();
  await expect(block).not.toHaveAttribute("data-calendar-source", "session");
  await expect
    .poll(async () => (await state(page)).routineRecords[0].completed)
    .toBe("2027-03-01T16:20");
  await page.reload();
  await expect(page.getByText("1/1 done")).toBeVisible();
  await expect(block).toHaveCount(1);
  expect((await state(page)).routineRecords).toHaveLength(1);
});
test("Desk Assistant can review the next open routine plan without writing until applied", async ({
  page,
}) => {
  await button(page, "Edit Practice").click();
  await button(page, "Remove block").click();
  await button(page, "Remove block").click();
  await page
    .getByRole("button", { name: /Desk assistant/i })
    .first()
    .click();
  await page.getByRole("button", { name: /Review routine plan/ }).click();
  const dialog = page.getByRole("dialog", { name: "Flexible routines" });
  await expect(dialog).toContainText("Practice");
  expect(
    (await state(page)).items.some(
      (i: { routineKey?: string }) => i.routineKey,
    ),
  ).toBe(false);
  await dialog.getByRole("button", { name: "Apply plan" }).click();
  await expect(dialog).toContainText("1 scheduled");
  await button(page, "Close").click();
  await expect(page.locator('[data-block-id^="block-practice:"]')).toHaveCount(
    1,
  );
});
