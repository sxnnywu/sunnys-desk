import { test, expect, type Page, type Locator } from "@playwright/test";

const button = (p: Page | Locator, name: string) =>
  p.getByRole("button", { name, exact: true });
const row = (p: Page, name: string) => button(p, "Edit " + name);
const form = (p: Page) => p.locator(".workspace form.ei");
const field = (p: Page, name: string) =>
  form(p).getByLabel(name, { exact: true });
const day = (p: Page, label: string) =>
  button(p.getByRole("group", { name: "Choose a day" }), label);
async function start(p: Page) {
  await p.goto("/");
  await expect(p.locator(".tl-split")).toBeVisible();
  await expect(button(p, "Editor")).toHaveAttribute("title", /Inline/);
}
async function add(p: Page, name: string) {
  await p.keyboard.press("n");
  await expect(field(p, "Title")).toBeFocused();
  await field(p, "Title").fill(name);
}
async function recurring(p: Page, name: string) {
  await add(p, name);
  await field(p, "Repeat").selectOption("daily");
  await button(form(p), "Add item").click();
}

test("keyboard capture, next task, multiple undo and redo, and focus on time", async ({
  page: p,
}) => {
  await start(p);
  await add(p, "First errand");
  await field(p, "Category").selectOption("Work");
  await p.keyboard.press("Shift+Enter");
  await expect(field(p, "Title")).toBeFocused();
  await expect(field(p, "Category")).toHaveValue("Work");
  await field(p, "Title").fill("Second errand");
  await p.keyboard.press("Control+Enter");
  await expect(row(p, "Second errand")).toBeVisible();
  await p.keyboard.press("Meta+z");
  await expect(row(p, "Second errand")).toHaveCount(0);
  await p.keyboard.press("Meta+z");
  await expect(row(p, "First errand")).toHaveCount(0);
  await p.keyboard.press("Meta+Shift+z");
  await expect(row(p, "First errand")).toBeVisible();
  await button(p, "Redo").click();
  await expect(row(p, "Second errand")).toBeVisible();
  await row(p, "First errand").focus();
  await p.keyboard.press("ArrowDown");
  await expect(row(p, "Second errand")).toBeFocused();
  await p.keyboard.press("x");
  await expect(
    p.getByRole("checkbox", { name: "Reopen Second errand" }),
  ).toBeChecked();
  await p.keyboard.press("Enter");
  await expect(field(p, "Title")).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(row(p, "Second errand")).toBeFocused();
  await p.keyboard.press("ArrowRight");
  await expect(day(p, "Tue, Mar 2")).toHaveAttribute("aria-pressed", "true");
  await p.keyboard.press("t");
  await row(p, "Prep demo").locator(".tl-time").click();
  await expect(field(p, "Start")).toBeFocused();
  const picker = p.getByRole("dialog", { name: "Choose start" });
  await expect(picker).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(field(p, "Start")).toBeFocused();
  await p.keyboard.press("Escape");
  await p.keyboard.press("?");
  await expect(p.getByRole("dialog")).toContainText("Undo");
  await button(p.getByRole("dialog"), "Undo").click();
  await expect(
    p.getByRole("checkbox", { name: "Complete Second errand" }),
  ).not.toBeChecked();
});

test("repeat weekly on selected days, preserve one-off edits, and change future titles only", async ({
  page: p,
}) => {
  await start(p);
  await add(p, "Sketch");
  await field(p, "Repeat").selectOption("weekly");
  await button(form(p), "Wednesday").click();
  await button(form(p), "Friday").click();
  await expect(form(p)).toContainText("Mar 3");
  await button(form(p), "Add item").click();
  await p.getByRole("checkbox", { name: "Complete Sketch" }).click();
  await day(p, "Tue, Mar 2").click();
  await expect(row(p, "Sketch")).toHaveCount(0);
  await day(p, "Wed, Mar 3").click();
  await expect(
    p.getByRole("checkbox", { name: "Complete Sketch" }),
  ).not.toBeChecked();
  await row(p, "Sketch").click();
  await expect(button(form(p), "Just this one")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await field(p, "Title").fill("Sketch birds");
  await button(form(p), "Save changes").click();
  await day(p, "Fri, Mar 5").click();
  await row(p, "Sketch").click();
  await button(form(p), "This and following").click();
  await field(p, "Title").fill("Sketch flowers");
  await button(form(p), "Save changes").click();
  await p.reload();
  await expect(
    p.getByRole("checkbox", { name: "Reopen Sketch" }),
  ).toBeChecked();
  await day(p, "Wed, Mar 3").click();
  await expect(row(p, "Sketch birds")).toBeVisible();
  await button(p.locator(".tl-dates"), "Next week").click();
  await expect(row(p, "Sketch flowers")).toHaveCount(1);
  await expect(row(p, "Sketch birds")).toHaveCount(0);
});

test("skip once, pause, resume from settings and end a daily series", async ({
  page: p,
}) => {
  await start(p);
  await recurring(p, "Journal");
  await day(p, "Tue, Mar 2").click();
  await row(p, "Journal").click();
  await button(form(p), "Skip once").click();
  await expect(row(p, "Journal")).toHaveCount(0);
  await day(p, "Wed, Mar 3").click();
  await row(p, "Journal").click();
  await button(form(p), "Pause").click();
  await button(form(p), "Pause series").click();
  await day(p, "Thu, Mar 4").click();
  await expect(row(p, "Journal")).toHaveCount(0);
  await p.reload();
  await button(p, "Desk settings").click();
  await button(p, "Paused repeats").click();
  await p.getByRole("button", { name: /Journal.*Resume/ }).click();
  await day(p, "Tue, Mar 2").click();
  await expect(row(p, "Journal")).toHaveCount(0);
  await day(p, "Thu, Mar 4").click();
  await row(p, "Journal").click();
  await button(form(p), "Delete").click();
  await button(p, "Delete this and following").click();
  await day(p, "Fri, Mar 5").click();
  await expect(row(p, "Journal")).toHaveCount(0);
  await button(p, "Undo").click();
  await expect(row(p, "Journal")).toHaveCount(1);
  await day(p, "Fri, Mar 5").click();
  await expect(row(p, "Journal")).toHaveCount(1);
});

test("past checklists can expire or stay for catch-up", async ({ page: p }) => {
  await start(p);
  for (const [title, policy] of [
    ["Old workout", "expire"],
    ["Old journal", "catch-up"],
  ]) {
    await add(p, title);
    await field(p, "Date").fill("2027-02-28");
    await field(p, "Repeat").selectOption("daily");
    await field(p, "If missed").selectOption(policy);
    await button(form(p), "Add item").click();
    await p.keyboard.press("t");
  }
  const earlier = p.getByRole("region", { name: "Earlier tasks" });
  await earlier.locator("button").first().click();
  await expect(earlier).toContainText("Old journal");
  await expect(earlier).not.toContainText("Old workout");
  await expect(row(p, "Old workout")).toHaveCount(1);
  await expect(row(p, "Old journal")).toHaveCount(1);
});

test("weekly wake and wind-down protect future weeks and keep a single-day change", async ({
  page: p,
}) => {
  await start(p);
  const wake = p.getByLabel("Wake up");
  const wind = p.getByLabel("Start winding down");
  const open = () => button(p, "Routines").click();
  await open();
  await wake.fill("06:30");
  await wind.fill("22:45");
  await p.getByLabel("Apply routines to").selectOption("group");
  await button(p, "Save repeating routines").click();
  await day(p, "Sat, Mar 6").click();
  await open();
  await expect(wake).toHaveValue("07:00");
  await button(p, "Close").click();
  await day(p, "Tue, Mar 2").click();
  await open();
  await expect(wake).toHaveValue("06:30");
  await wake.fill("07:15");
  await button(p, "Save for Tue, Mar 2").click();
  await button(p.locator(".tl-dates"), "Next week").click();
  await open();
  await expect(wake).toHaveValue("06:30");
  await expect(wind).toHaveValue("22:45");
  await p.reload();
  await day(p, "Tue, Mar 2").click();
  await open();
  await expect(wake).toHaveValue("07:15");
});

test("adding a timed series previews upcoming conflicts and keeps the appointment fixed", async ({
  page: p,
}) => {
  await start(p);
  await add(p, "Coffee");
  await field(p, "Start").fill("08:30");
  await field(p, "Repeat").selectOption("daily");
  await expect(form(p)).toContainText("Dentist appointment");
  await button(form(p), "Save with overlap").click();
  await day(p, "Thu, Mar 4").click();
  await expect(row(p, "Coffee")).toContainText("Overlap");
  await expect(row(p, "Dentist appointment")).toContainText("8:30 AM");
  await row(p, "Coffee").click();
  await expect(form(p)).toBeVisible();
});

test("switching tasks offers a choice before discarding an unsaved edit", async ({
  page: p,
}) => {
  await start(p);
  await add(p, "Draft I need");
  await row(p, "Prep demo").click();
  await button(p, "Keep editing").click();
  await expect(field(p, "Title")).toHaveValue("Draft I need");
  await row(p, "Prep demo").click();
  await button(p, "Discard edits").click();
  await expect(field(p, "Title")).toHaveValue("Prep demo");
  await p.keyboard.press("Escape");
  await expect(row(p, "Draft I need")).toHaveCount(0);
});

test("weekly repeat fields and new task action fit small phones", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 800 });
  await start(p);
  await add(p, "Garden");
  await field(p, "Repeat").selectOption("weekly");
  await button(form(p), "Thursday").click();
  await field(p, "Repeat interval").fill("2");
  await field(p, "If missed").selectOption("catch-up");
  await expect(form(p)).toContainText("Mar 15");
  const overflow = await form(p).evaluate((form) => [
    form.scrollWidth - form.clientWidth,
    document.documentElement.scrollWidth - innerWidth,
  ]);
  expect(overflow).toEqual([0, 0]);
  await button(form(p), "Add & next").click();
  await expect(field(p, "Title")).toHaveValue("");
  await expect(field(p, "Repeat")).toHaveValue("");
  await button(form(p), "Cancel").click();
  await row(p, "Garden").click();
  await button(form(p), "This and following").click();
  await expect(field(p, "Repeat interval")).toHaveValue("2");
  await expect(field(p, "If missed")).toHaveValue("catch-up");
});

test("a checklist backdated across multiple weeks offers every missed occurrence", async ({
  page: p,
}) => {
  await start(p);
  await add(p, "Monday review");
  await field(p, "Date").fill("2027-02-01");
  await field(p, "Repeat").selectOption("weekly");
  await field(p, "If missed").selectOption("catch-up");
  await button(form(p), "Add item").click();
  await p.reload();
  const earlier = p.getByRole("region", { name: "Earlier tasks" });
  await earlier.locator("button").first().click();
  await expect(button(earlier, "Replan Monday review")).toHaveCount(4);
  await expect(row(p, "Monday review")).toHaveCount(1);
  await earlier
    .getByRole("checkbox", { name: "Complete earlier Monday review" })
    .first()
    .click();
  await p.reload();
  await earlier.locator("button").first().click();
  await expect(button(earlier, "Replan Monday review")).toHaveCount(3);
});
