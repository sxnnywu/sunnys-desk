import { expect, test, type Page, type Locator } from "@playwright/test";
import type { Reading, ShelfState } from "../lib/shelf";

const button = (parent: Page | Locator, name: string) =>
  parent.getByRole("button", { name, exact: true });
const prompt = "What do I want to notice today?";
const question = "Why do we forget our dreams?";
const editor = (page: Page) => page.getByRole("dialog", { name: "Shelf item" });

async function openDemo(page: Page) {
  const items: Reading[] = [
    {
      id: "prompt",
      title: prompt,
      category: "Journal prompts",
      status: "Up next",
      queuePosition: 1,
      tags: ["Psychology"],
    },
    {
      id: "rabbit",
      title: question,
      category: "Rabbit holes",
      status: "Saved",
      tags: ["Psychology"],
    },
  ];
  await page.addInitScript((shelf) => {
    const key = "sunnys-desk:shelf";
    if (!localStorage.getItem(key))
      localStorage.setItem(key, JSON.stringify({ shelf }));
  }, items);
  await page.goto("/?demo=1");
  await expect(button(page, "Desk settings")).toBeVisible();
  if (await button(page, "Navigation").isVisible())
    await button(page, "Navigation").click();
  await button(page.getByRole("navigation"), "Shelf").click();
}

async function saved(page: Page, id: string) {
  return page.evaluate((id) => {
    const data: ShelfState = JSON.parse(
      localStorage.getItem("sunnys-desk:shelf")!,
    );
    return data.shelf.find((item) => item.id === id)!;
  }, id);
}

test("paper journal prompts record a corrected use date without a response and can be reopened", async ({
  page,
}) => {
  await openDemo(page);
  await button(page, "Journal prompts").click();
  await button(page, "Other date").click();
  const dialog = editor(page);
  await expect(dialog.locator("textarea")).toHaveCount(0);
  const date = dialog.getByLabel("Used on", { exact: true });
  await expect(date).toHaveValue("2027-03-01");
  await date.fill("2027-03-02");
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await date.fill("2027-02-18");
  await button(dialog, "Mark as used").click();
  await expect(dialog).toBeHidden();
  const logged = await saved(page, "prompt");
  expect(logged).toMatchObject({
    status: "Finished",
    finishedOn: "2027-02-18",
  });
  expect(logged.notes).toBeUndefined();
  expect(logged.queuePosition).toBeUndefined();
  await page.reload();
  await button(page, "Journal prompts").click();
  await page
    .getByRole("button", { name: /Used on Feb 18, 2027/ })
    .first()
    .click();
  await expect(date).toHaveValue("2027-02-18");
  await date.fill("2027-02-20");
  await button(dialog, "Save date").click();
  await expect(dialog).toBeHidden();
  expect((await saved(page, "prompt")).finishedOn).toBe("2027-02-20");
  await page
    .getByRole("button", { name: /Used on Feb 20, 2027/ })
    .first()
    .click();
  await button(dialog, "Undo use").click();
  await expect(dialog).toBeHidden();
  const reopened = await saved(page, "prompt");
  expect(reopened.finishedOn).toBeUndefined();
  expect(reopened.status).toBe("Saved");
});

test("rabbit holes keep their art on mobile, support automatic matching and link to other formats", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page);
  await button(page, "Rabbit holes").click();
  const card = button(page, question);
  const drawing = card.locator(".sv-drawing svg path").first();
  const dialog = editor(page);
  await expect(card).toBeVisible();
  const original = await drawing.getAttribute("d");
  expect(original).toBeTruthy();
  await card.click();
  await expect(button(dialog, "Up next")).toHaveCount(0);
  await button(dialog, "Explored").click();
  await dialog.getByText("Choose illustration", { exact: true }).click();
  await button(dialog, "Seedling").click();
  await button(dialog, "Save changes").click();
  await expect(dialog).toBeHidden();
  expect(await saved(page, "rabbit")).toMatchObject({
    illustration: "Seedling",
    status: "Finished",
  });
  await page.reload();
  await button(page, "Rabbit holes").click();
  await expect(card).toContainText("Explored");
  await expect(drawing).not.toHaveAttribute("d", original!);
  await card.click();
  await dialog.getByText("Choose illustration", { exact: true }).click();
  await button(dialog, "Match by title or topic").click();
  await button(dialog, "Save changes").click();
  await expect(dialog).toBeHidden();
  expect((await saved(page, "rabbit")).illustration).toBeUndefined();
  await expect(drawing).toHaveAttribute("d", original!);
  await card.click();
  await dialog
    .getByRole("button", { name: /What do I want to notice/ })
    .click();
  await expect(dialog.getByLabel("Used on", { exact: true })).toBeVisible();
  await expect(dialog.locator("textarea")).toHaveCount(0);
});
