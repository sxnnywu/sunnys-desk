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
  await choice(page, "Afternoon").click();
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

test("adjust a fixed event by day and quarter hour without opening a picker", async ({
  page,
}) => {
  await page.goto("/?demo=1&editor=inline");
  await page
    .getByRole("button", { name: "Edit Oro call", exact: true })
    .click();
  const action = (name: string) =>
    page.locator("form.ei").getByRole("button", { name, exact: true });
  await action("Date 1 day later").click();
  await expect(field(page, "Date")).toHaveValue("2027-03-02");
  await action("Start 15 minutes earlier").click();
  await expect(field(page, "Start")).toHaveValue("16:45");
  await expect(field(page, "End")).toHaveValue("17:45");
  await action("End 15 minutes later").click();
  await expect(field(page, "End")).toHaveValue("18:00");
  await expect(picker(page)).toHaveCount(0);
  await action("Save changes").click();
  const moved = page.getByRole("button", {
    name: "Open Oro call on Tue, Mar 2",
    exact: true,
  });
  await expect(moved).toHaveAttribute("title", /4:45 PM – 6:00 PM/);
  await page.reload();
  await expect(moved).toHaveAttribute("title", /4:45 PM – 6:00 PM/);
});

test("jump to a year and a month without committing until a day is selected", async ({
  page,
}) => {
  await page.goto(demo);
  await field(page, "Date").click();
  await choice(page, "Choose year, 2027").click();
  await choice(page, "2028").click();
  await choice(page, "Choose month, March").click();
  await choice(page, "February").click();
  await expect(field(page, "Date")).toHaveValue("2027-03-01");
  await expect(picker(page).locator('[data-day="2028-02-01"]')).toBeFocused();
  await choice(page, "Tuesday, February 29, 2028").click();
  await expect(field(page, "Date")).toHaveValue("2028-02-29");
});

test("time choices fit without scrolling and arrow keys cross noon", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 650 });
  await page.goto(demo);
  await field(page, "Start").click();
  await choice(page, "Morning").click();
  await choice(page, "11:45 AM").press("ArrowRight");
  await expect(choice(page, "12:00 PM")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field(page, "Start")).toHaveValue("12:00");
  await field(page, "End").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await field(page, "End").click();
  await expect(choice(page, "12:00 PM")).toBeDisabled();
  // Exact times must remain editable with the grid open on a short screen.
  await field(page, "End").click({ trial: true });
  await choice(page, "Evening").click();
  await expect(choice(page, "6:00 PM")).toBeInViewport({ ratio: 0.99 });
  await expect(choice(page, "11:45 PM")).toBeInViewport({ ratio: 0.99 });
  await expect(picker(page)).toBeInViewport({ ratio: 0.99 });
  await choice(page, "11:45 PM").click();
  await expect(field(page, "End")).toHaveValue("23:45");
});

test("event end times cross midnight by keyboard and keep their duration when moved", async ({
  page,
}) => {
  await page.goto(demo);
  const form = page.locator("form.ei");
  const end = field(page, "End");
  await field(page, "Title").fill("Flight");
  await field(page, "Start").fill("23:00");
  await form.getByRole("button", { name: "Fixed event", exact: true }).click();
  await end.click();
  await choice(page, "Evening").click();
  await expect(choice(page, "11:00 PM")).toBeDisabled();
  await choice(page, "11:45 PM").press("ArrowRight");
  await expect(choice(page, "12:00 AM")).toBeFocused();
  await expect(choice(page, "2:00 AM")).toHaveAccessibleDescription("Next day");
  await choice(page, "2:00 AM").click();
  await expect(end).toHaveValue("02:00");
  await expect(end).toHaveAccessibleDescription(
    "Ends next day · Tue, Mar 2 at 2:00 AM · 3h",
  );
  await form.getByRole("button", { name: "Start 15 minutes later" }).click();
  await expect(end).toHaveValue("02:15");
  await field(page, "Start").fill("20:00");
  await expect(end).toHaveValue("23:00");
  await expect(form).not.toContainText("Ends next day");
  await field(page, "Start").fill("23:00");
  await expect(end).toHaveValue("02:00");
});

test("typing an early end only rolls over for fixed events", async ({
  page,
}) => {
  await page.goto(demo);
  const form = page.locator("form.ei");
  await field(page, "Title").fill("Flight");
  await field(page, "Start").fill("11pm");
  await field(page, "End").fill("2am");
  await expect(form.getByRole("alert")).toContainText(
    "Choose an end after the start",
  );
  await expect(add(page)).toBeDisabled();
  await form.getByRole("button", { name: "switch to a fixed event" }).click();
  await expect(form).toContainText(
    "Ends next day · Tue, Mar 2 at 2:00 AM · 3h",
  );
  await form.getByRole("button", { name: "End 15 minutes earlier" }).click();
  await expect(field(page, "End")).toHaveValue("01:45");
});

test("keyboard users can reach midnight and adjustments keep tasks within the day", async ({
  page,
}) => {
  await page.goto(demo);
  await field(page, "Start").fill("21:00");
  await field(page, "End").click();
  await choice(page, "+1h").press("Tab");
  await expect(choice(page, "Midnight, 12:00 AM")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field(page, "End")).toHaveValue("00:00");
  for (const name of ["Start 15 minutes later", "End 15 minutes later"])
    await expect(
      page.getByRole("button", { name, exact: true }),
    ).toBeDisabled();
  await page
    .getByRole("button", { name: "Start 15 minutes earlier", exact: true })
    .click();
  await expect(field(page, "Start")).toHaveValue("20:45");
  await expect(field(page, "End")).toHaveValue("23:45");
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
    await choice(page, "Midnight, 12:00 AM").tap();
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
        await choice(page, "Afternoon").tap();
        await expect(choice(page, "12:00 PM")).toBeInViewport({ ratio: 0.99 });
        await expect(choice(page, "5:45 PM")).toBeInViewport({ ratio: 0.99 });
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
