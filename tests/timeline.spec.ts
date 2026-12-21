import { expect, test, type Page } from "@playwright/test";

const modes = ["Daily", "Continuous", "Split"] as const;
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const canvas = (page: Page) => page.locator(".workspace .timeline-canvas");

async function choose(page: Page, mode: (typeof modes)[number]) {
  await button(page, "Timeline view").click();
  await button(page, mode).click();
  await expect(button(page, "Timeline view")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(canvas(page)).toHaveAttribute("data-mode", mode.toLowerCase());
}

test.beforeEach(async ({ page }) => {
  await page.goto("/?theme=timeline");
  await expect(canvas(page)).toBeVisible();
});

test("compact timeline controls show the current view and support keyboard navigation", async ({
  page,
}) => {
  await page.goto("/?theme=timeline&mode=split");
  for (const name of ["Timeline view", "Editor", "Style"]) {
    await expect(button(page, name)).toHaveText("");
    await expect(button(page, name)).toHaveAttribute("title", /.+/);
  }
  const view = button(page, "Timeline view");
  await expect(button(page, "Daily")).toHaveCount(0);
  await view.press("Enter");
  await expect(button(page, "Split")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  await expect(button(page, "Daily")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(view).toBeFocused();
  await expect(button(page, "Split")).toHaveCount(0);
  await view.click();
  await button(page, "Editor").click();
  await expect(view).toHaveAttribute("aria-expanded", "false");
  await expect(button(page, "Inline")).toBeVisible();
  await button(page, "Style").click();
  await expect(button(page, "Inline")).toHaveCount(0);
  await expect(button(page, "Close style panel")).toBeVisible();
});

test("reduced motion keeps navigation, the timeline and menus still", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await choose(page, "Continuous");
  await button(page, "Timeline view").click();
  await expect(page.locator(".workspace .st-menu")).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(canvas(page).locator(":scope > *").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(button(page, "Timeline view")).toHaveCSS(
    "transition-duration",
    "0s",
  );
});

test("one task stays editable across Daily, Continuous, Split, undo and reload", async ({
  page,
}) => {
  await choose(page, "Daily");
  await button(page, "Edit Prep demo").click();
  await page.getByLabel("Title", { exact: true }).fill("Rehearse demo");
  await button(page, "Save changes").click();
  const edited = button(page, "Edit Rehearse demo");
  await expect(edited).toBeVisible();
  await choose(page, "Continuous");
  await expect(edited).toBeVisible();
  const complete = page.getByRole("checkbox", {
    name: "Complete Rehearse demo",
    exact: true,
  });
  await complete.click();
  await choose(page, "Split");
  await expect(edited).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Reopen Rehearse demo", exact: true }),
  ).toBeChecked();
  await button(page, "Undo").click();
  await expect(complete).not.toBeChecked();
  await page.reload();
  await expect(canvas(page)).toHaveAttribute("data-mode", "split");
  await expect(edited).toBeVisible();
  await expect(complete).not.toBeChecked();
  await choose(page, "Daily");
  await edited.click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    "Rehearse demo",
  );
});

test("choosing a day in the Split week changes the timeline and keeps that date in Daily", async ({
  page,
}) => {
  await choose(page, "Split");
  const week = canvas(page).locator(".calendar");
  await week.getByRole("button", { name: "Thu, Mar 4", exact: true }).click();
  await expect(button(page, "Edit Research notes")).toBeVisible();
  await choose(page, "Daily");
  await button(page, "Edit Research notes").click();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(
    "2027-03-04",
  );
});

test("Style previews changes immediately, remembers them across modes and resets", async ({
  page,
}) => {
  const workspace = page.locator(".workspace");
  const expectPersonalStyle = async () => {
    await expect(workspace).toHaveAttribute("data-palette", "blush");
    await expect(workspace).toHaveAttribute("data-type", "Playfair");
    await expect(workspace).toHaveAttribute("data-spacing", "Airy");
  };
  await choose(page, "Daily");
  const rowHeight = () =>
    button(page, "Edit Prep demo").evaluate((el) => el.clientHeight);
  const standardHeight = await rowHeight();
  await button(page, "Style").click();
  await button(page, "Blush").click();
  await button(page, "Playfair").click();
  await button(page, "Airy").click();
  await expectPersonalStyle();
  await button(page, "Close style panel").click();
  await expect(workspace.getByRole("heading", { level: 1 })).toHaveCSS(
    "font-family",
    /Playfair/,
  );
  await expect.poll(rowHeight).toBeGreaterThan(standardHeight);
  await choose(page, "Continuous");
  await expectPersonalStyle();
  await choose(page, "Split");
  await expectPersonalStyle();
  await page.reload();
  await expectPersonalStyle();
  await button(page, "Style").click();
  await button(page, "Reset style").click();
  await expect(workspace).toHaveAttribute("data-palette", "timeline");
  await expect(workspace).toHaveAttribute("data-type", "Newsreader");
  await expect(workspace).toHaveAttribute("data-spacing", "Standard");
});

for (const [width, height] of [
  [1366, 900],
  [390, 844],
]) {
  test(`timeline controls and content fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    for (const mode of modes) {
      await choose(page, mode);
      await expect(button(page, "Edit Prep demo")).toBeVisible();
      if (mode === "Split")
        await expect(canvas(page).locator(".calendar")).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
          message: mode + " should not require horizontal page scrolling",
        })
        .toBeLessThanOrEqual(width);
    }
  });
}

test("mobile style controls change body, color intensity, and row spacing and can revert", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?theme=timeline&mode=daily&style=1");
  await button(page, "Paper").click();
  await expect(canvas(page).locator(".tl").first()).toHaveCSS(
    "font-family",
    /system-ui/,
  );
  await button(page, "Type").click();
  await page
    .getByRole("group", { name: "Body font" })
    .getByRole("button", { name: "Bricolage" })
    .click();
  await expect(canvas(page).locator(".tl").first()).toHaveCSS(
    "font-family",
    /Bricolage/,
  );
  await button(page, "Color").click();
  const mark = canvas(page).locator(".tl-icon").first();
  const before = await mark.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await button(page, "Rich").click();
  await expect(mark).not.toHaveCSS("background-color", before);
  await button(page, "Spacing").click();
  await button(page, "Airy").click();
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-spacing",
    "Airy",
  );
  await button(page, "Revert style").click();
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-spacing",
    "Standard",
  );
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-type",
    "Newsreader",
  );
  await expect(page.locator(".workspace")).toHaveAttribute(
    "data-strength",
    "Pastel",
  );
});

test("changing spacing with a phone scrolled to Thursday preserves the active day", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?theme=timeline&mode=continuous&style=1");
  const thursday = button(page, "Thu, Mar 4");
  await thursday.click();
  await button(page, "Spacing").click();
  for (const spacing of ["Airy", "Compact", "Standard"]) {
    await button(page, spacing).click();
    await expect(page.locator(".workspace")).toHaveAttribute(
      "data-spacing",
      spacing,
    );
    await expect
      .poll(() =>
        page.evaluate(() => {
          const target = document.querySelector(
            '[data-flow-date="2027-03-04"]',
          )!;
          const days = document.querySelector(".tl-flow-strip")!;
          return Math.abs(
            target.getBoundingClientRect().top -
              days.getBoundingClientRect().bottom,
          );
        }),
      )
      .toBeLessThan(2);
    await expect(thursday).toHaveAttribute("aria-pressed", "true");
  }
  await button(page, "Close style panel").click();
  await choose(page, "Daily");
  await expect(canvas(page).locator("h1")).toContainText("Thursday");
});
