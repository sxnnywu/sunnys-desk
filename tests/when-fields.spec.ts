import { expect, test, type Page } from "@playwright/test";

const field = (page: Page, name: string) =>
  page.locator("form.ei").getByLabel(name, { exact: true });
const picker = (page: Page) => page.locator(".pf-pop");
const choice = (page: Page, name: string) =>
  picker(page).getByRole("button", { name, exact: true });
const add = (page: Page) =>
  page
    .locator("form.ei")
    .getByRole("button", { name: "Add item", exact: true });
const demo = "/?demo=1&editor=inline&add=1";

test("pick a day, a minute and a duration in place, then reload", async ({
  page,
}) => {
  await page.goto(demo);
  await field(page, "Title").fill("Pick a slot");
  await field(page, "Date").click();
  await choice(page, "Tomorrow").click();
  await expect(field(page, "Date")).toHaveValue("2027-03-02");
  await field(page, "Start").click();
  await choice(page, "PM").click();
  await choice(page, "4:45 PM").click();
  await expect(field(page, "Start")).toHaveValue("16:45");
  await field(page, "End").click();
  await choice(page, "+45m").click();
  await expect(field(page, "End")).toHaveValue("17:30");
  await field(page, "Start").click();
  await page.keyboard.type("445p");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveCount(0);
  await expect(field(page, "End")).toHaveValue("17:30");
  await add(page).click();
  const block = page.getByRole("button", {
    name: "Open Pick a slot on Tue, Mar 2",
    exact: true,
  });
  await expect(block).toHaveAttribute("title", /4:45 PM.*5:30 PM/);
  await page.goto("/?demo=1");
  await expect(block).toHaveAttribute("title", /4:45 PM.*5:30 PM/);
});

test("type shortcuts, tab across fields, reject bad times and escape just the picker", async ({
  page,
}) => {
  await page.goto(demo);
  await field(page, "Title").fill("Exact minutes");
  await field(page, "Date").click();
  await page.keyboard.type("fri");
  await page.keyboard.press("Tab");
  await expect(field(page, "Date")).toHaveValue("2027-03-05");
  await field(page, "Start").click();
  await page.keyboard.type("5:07p");
  await page.keyboard.press("Tab");
  await expect(field(page, "Start")).toHaveValue("17:07");
  await expect(field(page, "End")).toBeFocused();
  await page.keyboard.type("1837");
  await page.keyboard.press("Tab");
  await expect(field(page, "End")).toHaveValue("18:37");
  await field(page, "Start").click();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(field(page, "Start")).toBeVisible();
  await field(page, "End").fill("28:61");
  await add(page).click();
  await expect(field(page, "End")).toHaveAttribute("aria-invalid", "true");
  await field(page, "End").click();
  await choice(page, "Auto end").click();
  await expect(field(page, "End")).toHaveValue("");
  await expect(field(page, "End")).not.toHaveAttribute("aria-invalid", "true");
});

test("jump a month by keyboard and choose a day directly", async ({ page }) => {
  await page.goto("/?demo=1");
  await page.getByRole("button", { name: "Jump to date", exact: true }).click();
  const window = page.locator(".goto");
  await window.locator('[data-day="2027-03-01"]').press("PageDown");
  await expect(window.locator('[data-day="2027-04-01"]')).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(window).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Fri, Apr 2", pressed: true }),
  ).toBeVisible();
});

test.describe("touch picker", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 375, height: 700 },
  });
  test("type an exact minute and return to the picker to end at midnight", async ({
    page,
  }) => {
    await page.goto(demo);
    await field(page, "Start").tap();
    await choice(page, "Type time").tap();
    await expect(field(page, "Start")).toBeFocused();
    await expect(field(page, "Start")).toHaveAttribute("inputmode", "text");
    await page.keyboard.type("1152pm");
    await page.keyboard.press("Tab");
    await expect(field(page, "Start")).toHaveValue("23:52");
    await field(page, "End").tap();
    await choice(page, "12:00 AM").tap();
    await expect(field(page, "End")).toHaveValue("00:00");
    await expect(field(page, "Start")).toHaveValue("23:52");
  });
  for (const editor of ["inline", "panel"])
    test(
      editor + " sheet fits and taps commit on a phone",
      async ({ page }) => {
        await page.goto("/?demo=1&add=1&editor=" + editor);
        await field(page, "Title").fill("Pick by touch");
        await field(page, "Date").tap();
        await expect(picker(page)).toBeInViewport({ ratio: 0.99 });
        await choice(page, "Tomorrow").tap();
        await field(page, "Start").tap();
        await expect(picker(page)).toBeInViewport({ ratio: 0.99 });
        await choice(page, "PM").tap();
        await choice(page, "5:00 PM").tap();
        await expect(field(page, "Start")).toHaveValue("17:00");
        await field(page, "End").tap();
        await choice(page, "+30m").tap();
        await expect(field(page, "End")).toHaveValue("17:30");
        await add(page).tap();
        await expect(page.locator("form.ei")).toHaveCount(0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      },
    );
});
