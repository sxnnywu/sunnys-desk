import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const form = (page: Page) => page.locator("form.ei");
const title = (page: Page) => form(page).getByLabel("Title", { exact: true });
const save = (page: Page, name: "Add item" | "Save changes") =>
  form(page).getByRole("button", { name, exact: true });

async function split(page: Page, editor: "inline" | "panel" | "quick") {
  await page.goto("/?theme=timeline&mode=split&editor=" + editor);
  await expect(page.locator(".workspace .tl-split")).toBeVisible();
}

async function chooseEditor(
  page: Page,
  name: "Inline" | "Side panel" | "Quick entry",
) {
  await button(page, "Editor").click();
  await button(page, name).click();
}

test("capture, schedule and rename the same task in three editors, then undo and reload", async ({
  page,
}) => {
  await split(page, "inline");
  await chooseEditor(page, "Quick entry");
  await button(page, "Quick add").click();
  await expect(form(page).getByLabel("Category", { exact: true })).toBeHidden();
  await title(page).fill("Call tailor");
  await save(page, "Add item").click();
  await expect(button(page, "Edit Call tailor")).toBeVisible();

  await chooseEditor(page, "Side panel");
  await button(page, "Edit Call tailor").click();
  await expect(title(page)).toHaveValue("Call tailor");
  await form(page).getByLabel("Start", { exact: true }).fill("18:15");
  await expect(form(page).getByLabel("End", { exact: true })).toHaveValue("");
  await expect(form(page)).toContainText(
    "Ends at 7:00 PM when the next item starts.",
  );
  await save(page, "Save changes").click();
  const event = button(page, "Open Call tailor on Mon, Mar 1");
  await expect(event).toHaveAttribute("title", /6:15 PM/);

  await chooseEditor(page, "Inline");
  await button(page, "Edit Call tailor").click();
  await title(page).fill("Collect jacket");
  await save(page, "Save changes").click();
  await expect(button(page, "Edit Collect jacket")).toBeVisible();
  await expect(button(page, "Open Collect jacket on Mon, Mar 1")).toBeVisible();
  await button(page, "Undo").click();
  await expect(event).toBeVisible();
  await page.reload();
  await expect(event).toHaveAttribute("title", /6:15 PM/);
  await expect(button(page, "Edit Collect jacket")).toHaveCount(0);
  await button(page, "Edit Call tailor").click();
  await expect(form(page).getByLabel("Start", { exact: true })).toHaveValue(
    "18:15",
  );
});

test("a new category and its task survive reload and are filterable", async ({
  page,
}) => {
  await split(page, "panel");
  await button(page, "Quick add").click();
  await title(page).fill("Choose glaze");
  const category = form(page).getByLabel("Category", { exact: true });
  await category.selectOption({ label: "+ New category" });
  await page.getByLabel("Category name", { exact: true }).fill("Ceramics");
  await button(page, "Create category").click();
  await expect(category.locator("option:checked")).toHaveText("Ceramics");
  await save(page, "Add item").click();
  const edit = button(page, "Edit Choose glaze");
  await expect(edit).toBeVisible();

  await page.reload();
  await expect(edit).toBeVisible();
  await button(page, "Categories").click();
  await button(page, "Ceramics").click();
  await expect(button(page, "Edit Prep demo")).toHaveCount(0);
  await edit.click();
  await expect(category.locator("option:checked")).toHaveText("Ceramics");
});

test("Work spans the week and clearing the category restores the daily list", async ({
  page,
}) => {
  await split(page, "inline");
  const workFriday = button(page, "Edit Build prototype");
  const socialMonday = button(page, "Edit Dinner with Mia");
  await expect(socialMonday).toBeVisible();
  await expect(workFriday).toHaveCount(0);
  await button(page, "Categories").click();
  await button(page, "Work").click();
  await expect(button(page, "Edit Prep demo")).toBeVisible();
  await expect(workFriday).toBeVisible();
  await expect(socialMonday).toHaveCount(0);
  await button(page, "Categories").click();
  await button(page, "All categories").click();
  await expect(socialMonday).toBeVisible();
  await expect(workFriday).toHaveCount(0);
});

for (const editor of ["inline", "panel", "quick"] as const) {
  test(editor + " editor fits and saves on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await split(page, editor);
    await button(page, "Quick add").click();
    await title(page).fill("Return library books");
    const add = save(page, "Add item");
    for (const control of [title(page), add]) {
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport();
      await expect
        .poll(() =>
          control.evaluate((el) => {
            const { left, right } = el.getBoundingClientRect();
            return left >= 0 && right <= innerWidth;
          }),
        )
        .toBe(true);
    }
    await add.click();
    await expect(button(page, "Edit Return library books")).toBeVisible();
  });
}

test("Quick entry reserves once, then places the very same time in a gap", async ({
  page,
}) => {
  await page.goto("/?editor=quick&add=1");
  await expect(title(page)).toBeFocused();
  await title(page).fill("Piano ~20m #Learning");
  await expect(form(page)).toContainText("20m flexible");
  await title(page).press("Enter");
  await expect(title(page)).toHaveValue("Piano");
  await title(page).press("Enter");
  await expect(button(page, "Edit Piano")).toContainText("Learning");
  await expect(page.locator(".tl-tools")).toContainText("2h 25m unclaimed");
  await expect(button(page, "Open Piano on Mon, Mar 1")).toHaveCount(0);
  await chooseEditor(page, "Side panel");
  await button(page, "Edit Piano").click();
  await form(page)
    .getByRole("button", { name: "4:30 PM", exact: true })
    .click();
  await save(page, "Save changes").click();
  await expect(button(page, "Open Piano on Mon, Mar 1")).toHaveAttribute(
    "title",
    /4:30 PM – 4:50 PM/,
  );
  await expect(page.locator(".tl-tools")).toContainText("2h 25m unclaimed");
  await button(page, "Undo").click();
  await expect(button(page, "Edit Piano")).toContainText("Flexible");
});

test("custom categories can be added before capture and reject duplicates", async ({
  page,
}) => {
  await split(page, "inline");
  await button(page, "Categories").click();
  await button(page, "New category").click();
  const name = page.getByLabel("Category name", { exact: true });
  await name.fill("  work ");
  await expect(
    page.getByRole("group", { name: "Weekly categories" }).getByRole("alert"),
  ).toContainText("already exists");
  await name.fill("Book club");
  await page.getByRole("radio", { name: "Mint" }).check();
  await button(page, "Create category").click();
  await expect(page.locator(".st-week-title")).toContainText("Book club");
  await button(page, "Quick add").click();
  await expect(form(page).getByLabel("Category", { exact: true })).toHaveValue(
    "Book club",
  );
  await title(page).fill("Choose a book");
  await save(page, "Add item").click();
  await expect(button(page, "Edit Choose a book")).toBeVisible();
  await page.reload();
  const row = page.locator('.tl-item[data-cat="Book club"]');
  await expect(row).toHaveCount(1);
  await expect
    .poll(() =>
      row.evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--edge").trim(),
      ),
    )
    .toBe("#73c9a6");
  await button(page, "Categories").click();
  await button(page, "Book club").click();
  await expect(button(page, "Edit Choose a book")).toBeVisible();
});

test("Quick entry previews the exact time and saves fixed event changes directly", async ({
  page,
}) => {
  await split(page, "quick");
  await button(page, "Edit Oro call").click();
  await title(page).fill("Oro call 17:15-18:00 #Work");
  await title(page).press("Enter");
  await expect(form(page)).toContainText("5:15 PM – 6:00 PM");
  await expect(form(page).getByLabel("Move this fixed event")).toHaveCount(0);
  await save(page, "Save changes").click();
  await expect(button(page, "Open Oro call on Mon, Mar 1")).toHaveAttribute(
    "title",
    /5:15 PM – 6:00 PM/,
  );
  await button(page, "Quick add").click();
  await title(page).fill("Review pitch 18:00-18:30 #Work");
  await expect(form(page)).toContainText("6:00 PM");
  await expect(form(page)).not.toContainText("Anytime");
});

test("Quick entry keeps a Sunday flight editable from the next week", async ({
  page,
}) => {
  await page.goto("/?demo=1&editor=quick&add=1");
  await title(page).fill("Flight 23:00-02:00 @+6d");
  await title(page).press("Enter");
  await expect(form(page)).toContainText(
    "Ends next day · Mon, Mar 8 at 2:00 AM · 3h",
  );
  await button(page, "Details").click();
  await expect(button(page, "Fixed event")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(form(page).getByLabel("End", { exact: true })).toHaveValue(
    "02:00",
  );
  await expect(form(page)).toContainText("Mon, Mar 8 · Sleep");
  await button(page, "Save with overlap").click();
  await expect(button(page, "Open Flight on Sun, Mar 7")).toBeVisible();
  await button(page, "Next week").last().click();
  await button(page, "Open Flight on Mon, Mar 8").click();
  await expect(form(page)).toContainText("Sun, Mar 7");
  await title(page).fill("Return flight");
  await button(page, "Save with overlap").click();
  await expect(button(page, "Open Return flight on Mon, Mar 8")).toBeVisible();
});

test("Inline rejects equal times and saves a valid fixed event edit through reload", async ({
  page,
}) => {
  await split(page, "inline");
  await button(page, "Edit Oro call").click();
  const end = form(page).getByLabel("End", { exact: true });
  await end.fill("17:00");
  await expect(form(page).getByRole("alert")).toContainText(
    "Choose a different end time",
  );
  await expect(save(page, "Save changes")).toBeDisabled();
  await end.fill("17:45");
  await save(page, "Save changes").click();
  const call = button(page, "Open Oro call on Mon, Mar 1");
  await expect(call).toHaveAttribute("title", /5:00 PM – 5:45 PM/);
  await page.reload();
  await expect(call).toHaveAttribute("title", /5:00 PM – 5:45 PM/);
});

test("switching editors keeps an inline draft and its deadline", async ({
  page,
}) => {
  await page.goto("/?editor=inline&add=1");
  await title(page).fill("Work on proposal");
  await form(page).getByLabel("Category", { exact: true }).selectOption("Work");
  await form(page).getByLabel("Date", { exact: true }).fill("2027-03-03");
  await button(page, "Due date & completion").click();
  await form(page).getByLabel("Due date", { exact: true }).fill("2027-03-05");
  await chooseEditor(page, "Side panel");
  await expect(title(page)).toHaveValue("Work on proposal");
  await expect(form(page).getByLabel("Category", { exact: true })).toHaveValue(
    "Work",
  );
  await expect(form(page).getByLabel("Date", { exact: true })).toHaveValue(
    "2027-03-03",
  );
  await expect(form(page).getByLabel("Due date", { exact: true })).toHaveValue(
    "2027-03-05",
  );
  await save(page, "Add item").click();
  await button(page, "Edit Work on proposal").click();
  await expect(form(page).getByLabel("Due date", { exact: true })).toHaveValue(
    "2027-03-05",
  );
});

test("Quick entry accepts a single time and shows the next start before saving", async ({
  page,
}) => {
  await page.goto("/?editor=quick&add=1");
  await title(page).fill("Print labels 18:10 #Work");
  await expect(form(page)).toContainText("6:10 PM · Auto end");
  await title(page).press("Enter");
  await expect(form(page)).toContainText("6:10 PM – 7:00 PM");
  await title(page).press("Enter");
  await expect(button(page, "Edit Print labels")).toContainText("50m");
});

test("Quick entry can keep shorthand in a literal title", async ({ page }) => {
  await page.goto("/?editor=quick&add=1");
  await title(page).fill("Rename #Work");
  await button(page, "Keep as typed").click();
  await title(page).press("Enter");
  await expect(button(page, "Edit Rename #Work")).toContainText("Personal");
});

test("Inline uses the clicked day and time, keeps deadlines separate and offers cancellation", async ({
  page,
}) => {
  await split(page, "inline");
  const lane = page.locator(".tl-overview .lane").nth(4);
  const viewport = page.locator(".tl-overview .calendar-overflow");
  await viewport.evaluate((el) => {
    el.scrollTop = 0;
  });
  const rect = (await lane.boundingBox())!;
  await page.mouse.click(
    rect.x + rect.width / 2,
    rect.y + (rect.height * 0.2) / 16,
  );
  await expect(form(page).getByLabel("Date", { exact: true })).toHaveValue(
    "2027-03-05",
  );
  await expect(form(page).getByLabel("Start", { exact: true })).toHaveValue(
    "08:00",
  );
  await expect(form(page).getByLabel("End", { exact: true })).toHaveValue("");
  await form(page)
    .getByRole("button", { name: "Due date & completion" })
    .click();
  await form(page).getByLabel("Due date", { exact: true }).fill("2027-03-08");
  await title(page).fill("Sketch");
  await title(page).press("Escape");
  await expect(button(page, "Edit Sketch")).toHaveCount(0);
  await expect(form(page)).toHaveCount(0);
  await button(page, "Editor").click();
  await expect(button(page, "Inline")).toHaveAttribute("aria-pressed", "true");
});
