import { expect, test, type Locator, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const mondayBlock = (page: Page, title: string) =>
  button(page, "Open " + title + " on Mon, Mar 1");

// Compare rendered positions with the hour ticks so scrolling and zoom are
// independent of the calendar's position on the page.
const measure = (block: Locator) =>
  block.evaluate((element) => {
    const labels = element
      .closest(".calendar")!
      .querySelectorAll(".hour-labels span");
    const eight = [...labels].find((label) => label.textContent === "8 PM")!;
    const middle = (el: Element) => {
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };
    const rect = element.getBoundingClientRect();
    return {
      hour: middle(eight.nextElementSibling!) - middle(eight),
      offset: rect.top - middle(eight),
      height: rect.height,
    };
  });

test.beforeEach(async ({ page }) => {
  await page.goto("/?demo=1&theme=timeline&mode=split&editor=inline");
  await expect(page.locator(".tl-split .tl-overview")).toBeVisible();
});

test("a fixed event stands out from a flexible task in the same category", async ({
  page,
}) => {
  const fixed = mondayBlock(page, "Oro call");
  const task = mondayBlock(page, "Prep demo");
  for (const block of [fixed, task])
    await expect(block).toHaveAttribute("data-cat", "Work");

  await expect(fixed).toHaveAttribute("aria-description", /Fixed time/);
  await expect(task).toHaveAttribute("aria-description", /Flexible time/);
  await expect(fixed).toHaveCSS("border-left-style", "solid");
  await expect(fixed).not.toHaveCSS("border-left-width", "0px");
  await expect(task).toHaveCSS("border-left-width", "0px");
  const taskFill = await task.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await expect(fixed).not.toHaveCSS("background-color", taskFill);
});

test("a start-only task fills up to the next item and keeps its end blank", async ({
  page,
}) => {
  const form = page.locator("form.ei");
  await button(page, "Quick add").click();
  await form.getByLabel("Title", { exact: true }).fill("Call tailor");
  await form
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Health" });
  await form.getByLabel("Start", { exact: true }).fill("20:45");
  await button(page, "Auto end").click();
  await button(page, "Add item").click();

  const block = mondayBlock(page, "Call tailor");
  await expect(block).toHaveAttribute(
    "title",
    "Call tailor · 8:45 PM – 9:30 PM",
  );
  await expect(block.locator(".block-time")).toHaveText("8:45–9:30pm");
  await expect(block).toHaveAttribute("data-cat", "Health");
  await expect(block).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const { hour, offset, height } = await measure(block);
  expect(Math.abs(offset - 0.75 * hour)).toBeLessThan(3);
  expect(Math.abs(height - 0.75 * hour)).toBeLessThan(4);

  await page.reload();
  await block.click();
  await expect(form.getByLabel("Start", { exact: true })).toHaveValue("20:45");
  await expect(form.getByLabel("End", { exact: true })).toHaveValue("");
});

test("the last item stays compact until a later start is added, then returns on undo", async ({
  page,
}) => {
  const form = page.locator("form.ei");
  for (const [title, start] of [
    ["Reflect", "22:15"],
    ["Read", "22:50"],
  ]) {
    await button(page, "Quick add").click();
    await form.getByLabel("Title", { exact: true }).fill(title);
    await form.getByLabel("Start", { exact: true }).fill(start);
    await button(page, "Auto end").click();
    await button(page, "Add item").click();
    const last = mondayBlock(page, title);
    await expect(last).toHaveClass(/calendar-point/);
    const { height, hour } = await measure(last);
    expect(height).toBeLessThan(hour / 2);
  }
  const reflect = mondayBlock(page, "Reflect");
  await expect(reflect).toHaveAttribute(
    "title",
    "Reflect · 10:15 PM – 10:50 PM",
  );
  await expect(reflect).not.toHaveClass(/calendar-point/);
  await button(page, "Undo").click();
  await expect(reflect).toHaveAttribute("title", "Reflect · 10:15 PM");
  await expect(reflect).toHaveClass(/calendar-point/);
});

test("a 90-minute event stays proportional to the grid at different zoom levels", async ({
  page,
}) => {
  const dinner = mondayBlock(page, "Dinner with Mia");
  await button(page, "Style").click();
  const slider = page.getByRole("slider", { name: "Hour height", exact: true });
  let previous = 0;
  for (const key of ["Home", "End"]) {
    await slider.press(key);
    await expect
      .poll(async () => (await measure(dinner)).hour)
      .toBeGreaterThan(previous);
    const { height, hour } = await measure(dinner);
    expect(Math.abs(height - 1.5 * hour)).toBeLessThan(4);
    previous = hour;
  }
});

test("list categories remain readable on phones and match distinct calendar colors", async ({
  page,
}) => {
  const edge = (el: Locator) =>
    el.evaluate((node) =>
      getComputedStyle(node).getPropertyValue("--edge").trim(),
    );
  const fills = new Set<string>();
  const tags: Locator[] = [];
  for (const [title, category] of [
    ["Prep demo", "Work"],
    ["Dinner with Mia", "Social"],
  ]) {
    const block = mondayBlock(page, title);
    const tag = page
      .locator(".tl-item")
      .filter({ has: button(page, "Edit " + title) })
      .locator(".tl-category");
    await expect(tag).toHaveText(category);
    await expect(tag).toBeVisible();
    tags.push(tag);
    await expect(block).toHaveAttribute("data-cat", category);
    expect(await edge(block)).toBeTruthy();
    expect(await edge(tag)).toBe(await edge(block));
    fills.add(
      await block.evaluate((node) => getComputedStyle(node).backgroundColor),
    );
  }
  expect(fills.size).toBe(2);

  await page.setViewportSize({ width: 360, height: 800 });
  for (const tag of tags) {
    await expect(tag).toBeVisible();
    expect(
      await tag.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  }
});
