import { test, expect, type Page } from "@playwright/test";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=desk");
  await page.waitForFunction(() =>
    localStorage.getItem("sunnys-desk:planner-v1"),
  );
});
test("calendar edits survive gallery, compare, mixing, and reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await button(page, "Thu, Mar 4").click();
  await expect(page.locator(".day-label").first()).toContainText("Thursday");
  await button(page, "Edit Research notes").click();
  await page.getByLabel("Title", { exact: true }).fill("New idea");
  await button(page, "Save changes").click();
  await expect(button(page, "Open New idea on Thu, Mar 4")).toContainText(
    "New idea",
  );
  await button(page, "Designs").click();
  await expect(page.locator(".tile")).toHaveCount(6);
  await button(page, "Earlier styles").click();
  await expect(page.locator(".tile")).toHaveCount(15);
  await button(page, "Favorite West Coast").click();
  await button(page, "Favorite Zen").click();
  await button(page, "Compare").click();
  await expect(page.locator(".comparison .sample")).toHaveCount(2);
  await expect(page.getByLabel("Design 1")).toHaveValue("coast");
  await expect(page.getByLabel("Design 2")).toHaveValue("zen");
  await button(page, "Mix").click();
  await page.getByRole("combobox", { name: "Palette" }).selectOption("coast");
  await page
    .getByRole("combobox", { name: "Typography" })
    .selectOption("DM Serif");
  await button(page, "Apply design").click();
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-palette",
    "coast",
  );
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-type",
    "DM Serif",
  );
  await expect(page.locator(".workspace .day-list")).toContainText("New idea");
  await page.reload();
  await expect(button(page, "Open New idea on Thu, Mar 4")).toHaveCount(1);
  expect(errors).toEqual([]);
});
test("capacity, placement and release", async ({ page }) => {
  const summary = page.locator(".availability");
  await summary.click();
  await expect(page.locator(".tt-equation")).toContainText("3h 30m");
  await button(page, "Place Reading").click();
  await expect(summary).toContainText("2h 45m unclaimed");
  await summary.click();
  await expect(page.locator(".tt-equation")).toContainText("3h 10m");
  await button(page, "Release Reading").click();
  await summary.click();
  const slots = page.getByLabel("Start time for Reading");
  await expect(
    slots.getByRole("option", { name: /Wind-down|11:00 PM/ }),
  ).toHaveCount(0);
  await slots.selectOption({ label: "10:00 PM" });
  await button(page, "Place Reading").click();
  await expect(summary).toContainText("2h 45m unclaimed");
  const placed = button(page, "Open Reading on Mon, Mar 1");
  await expect(placed).toHaveAttribute("title", /10:00 PM/);
  await button(page, "Undo").click();
  await expect(placed).toHaveCount(0);
  await expect(summary).toContainText("2h 45m unclaimed");
});
test("jump dates, return, and detect conflicts for a morning exception", async ({
  page,
}) => {
  await button(page, "Jump to date").click();
  await page.getByLabel("Date", { exact: true }).fill("2027-03-24");
  await button(page, "Go to date").click();
  await expect(page.locator(".day-label").first()).toContainText("Mar 24");
  await button(page, "Back to today").click();
  await button(page, "Thu, Mar 4").click();
  await button(page, "Routines").click();
  await page.getByLabel("Wake up").fill("08:00");
  await expect(page.getByRole("dialog")).toContainText("Dentist appointment");
  await expect(page.getByRole("dialog")).toContainText("Podcasts allowed");
  await button(page, "Save with overlap").click();
  await expect(
    button(page, "Open Dentist appointment on Thu, Mar 4"),
  ).toHaveAttribute("title", /8:30 AM/);
  await button(page, "Routines").click();
  await expect(page.getByLabel("Wake up")).toHaveValue("08:00");
  await button(page, "Close").click();
  await button(page, "Fri, Mar 5").click();
  await button(page, "Routines").click();
  await expect(page.getByLabel("Wake up")).toHaveValue("07:00");
});
test("late proposal can be dismissed, accepted and undone without moving dinner", async ({
  page,
}) => {
  const demo = button(page, "Open Prep demo on Mon, Mar 1");
  await button(page, "Try agent demo").click();
  await button(page, "Dismiss").click();
  await expect(demo).toHaveAttribute("title", /9:30 PM/);
  await button(page, "Try agent demo").click();
  await button(page, "Accept change").click();
  await expect(demo).toHaveAttribute("title", /10:00 PM/);
  await expect(
    button(page, "Open Dinner with Mia on Mon, Mar 1"),
  ).toHaveAttribute("title", /7:00 PM/);
  await button(page, "Undo").click();
  await expect(demo).toHaveAttribute("title", /9:30 PM/);
});
test("phone capture, edit, check off, undo and week tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, "Quick add").click();
  await page.getByLabel("Title", { exact: true }).fill("Send a card");
  await page.getByLabel("Start", { exact: true }).fill("18:10");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add item" })
    .click();
  await button(page, "Edit Send a card").click();
  await page.getByLabel("Start", { exact: true }).fill("18:20");
  await button(page, "Save changes").click();
  await page.getByRole("checkbox", { name: "Complete Send a card" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Reopen Send a card" }),
  ).toBeChecked();
  await button(page, "Undo").click();
  await expect(
    page.getByRole("checkbox", { name: "Complete Send a card" }),
  ).not.toBeChecked();
  await button(page, "Week").click();
  await expect(button(page, "Open Send a card on Mon, Mar 1")).toHaveAttribute(
    "title",
    /6:20 PM/,
  );
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await button(page, "Thu, Mar 4").click();
  await expect(page.locator(".day-label").first()).toContainText("Thursday");
});

test("earlier completion keeps the planned date, and a fixed event moves in one save with undo", async ({
  page,
}) => {
  await button(page, "Earlier tasks").click();
  await page.getByRole("button", { name: /Send meeting notes/ }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Planned Sun, Feb 28 · Done Mon, Mar 1",
  );
  await button(page, "Close").click();
  await button(page, "Edit Oro call").click();
  await page.getByLabel("Start", { exact: true }).fill("17:15");
  await expect(page.getByLabel("Move this fixed event")).toHaveCount(0);
  await button(page, "Save changes").click();
  await expect(button(page, "Open Oro call on Mon, Mar 1")).toHaveAttribute(
    "title",
    /5:15 PM – 6:15 PM/,
  );
  await button(page, "Undo").click();
  await expect(button(page, "Open Oro call on Mon, Mar 1")).toHaveAttribute(
    "title",
    /5:00 PM/,
  );
});
test("keyboard designs, favorite gallery and phone preview keep the same edited item", async ({
  page,
}) => {
  await page.getByRole("checkbox", { name: "Complete Prep demo" }).click();
  await page.keyboard.press("]");
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-theme",
    "romance",
  );
  await button(page, "Designs").click();
  await button(page, "Phone").click();
  await button(page, "Earlier styles").click();
  await button(page, "Use Zen").click();
  await expect(page.locator(".workspace")).toHaveAttribute("data-theme", "zen");
  await expect(
    page.getByRole("checkbox", { name: "Reopen Prep demo" }),
  ).toBeChecked();
  await button(page, "Back to laptop").click();
  await button(page, "Designs").click();
  await button(page, "Use Sunny’s Desk").click();
  await expect(
    page.getByRole("checkbox", { name: "Reopen Prep demo" }),
  ).toBeChecked();
});
test("expanded week allows a drag move and undo", async ({ page }) => {
  await button(page, "Expand week").click();
  const write = button(page, "Open Write newsletter on Wed, Mar 3");
  await write.scrollIntoViewIfNeeded();
  const column = page.locator(".lane").nth(2);
  const { height } = (await column.boundingBox())!;
  const origin = (await write.boundingBox())!;
  // Moving the pointer by one hour should move the block by exactly one
  // hour, regardless of where inside the block it was grabbed.
  await page.mouse.move(origin.x + 10, origin.y + 12);
  await page.mouse.down();
  await page.mouse.move(origin.x + 10, origin.y + 12 + height / 24, {
    steps: 12,
  });
  await page.mouse.up();
  await expect(write).toHaveAttribute("title", /9:30 AM/);
  await button(page, "Undo").click();
  await expect(write).toHaveAttribute("title", /8:30 AM/);
  const edge = (await write.locator("i").boundingBox())!;
  await page.mouse.move(edge.x + 10, edge.y + 3);
  await page.mouse.down();
  await page.mouse.move(edge.x + 10, edge.y + 3 + height / 48, { steps: 8 });
  await page.mouse.up();
  await expect(write).toHaveAttribute("title", /11:00 AM/);
});
