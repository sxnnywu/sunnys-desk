import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("a departing dialog releases focus and cannot close a new editor", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?demo=1&editor=panel");
  const trigger = button(page, "Desk settings");
  await trigger.click();
  const settings = page.getByRole("dialog", { name: "Desk settings" });
  await expect(settings).toHaveCSS("opacity", "1");
  await button(page, "Close").click();
  await expect(trigger).toBeFocused();
  await button(page, "Quick add").click();
  const title = page.getByRole("dialog").getByLabel("Title", { exact: true });
  await title.fill("Draft for Thursday");
  await expect(page.locator(".motion-layer[inert]")).toHaveCount(0);
  await expect(title).toHaveValue("Draft for Thursday");
  await expect(title).toBeFocused();
});

test("reduced motion skips snapshots, dialog fades and delayed removal", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?demo=1&mode=split");
  await button(page, "Desk settings").click();
  await expect(page.getByRole("dialog")).toHaveCSS("transition-duration", "0s");
  await page.keyboard.press("Escape");
  await button(page, "Insights").click();
  await expect(
    page.getByRole("region", { name: "Planner time" }),
  ).toBeVisible();
  await expect(
    page.locator("[data-desk-transition], .motion-layer[inert]"),
  ).toHaveCount(0);
  await expect(page.locator(".ex-page")).toHaveCSS("animation-name", "none");
});

test("a closing earlier list is inert and can be immediately reopened", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?demo=1&mode=split");
  const toggle = button(page, "Earlier tasks 1");
  const list = page.locator(".tl-earlier");
  await toggle.click();
  await expect(list).toHaveCSS("opacity", "1");
  const closing = await toggle.evaluate((el: HTMLButtonElement) => {
    el.click();
    return new Promise<boolean>((resolve) =>
      queueMicrotask(() => {
        const layer = document.querySelector(".tl-earlier");
        resolve(
          !!layer?.closest("[inert]") && layer.getAnimations().length > 0,
        );
      }),
    );
  });
  expect(closing).toBe(true);
  await toggle.click();
  await expect(button(page, "Replan Send meeting notes")).toBeVisible();
  await toggle.click();
  await expect(list).toHaveCount(0);
});

test("rapid continuous navigation settles on the last day with or without motion", async ({
  page,
}) => {
  await page.goto("/?demo=1&mode=continuous");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await button(page, "Wed, Mar 3").click();
    await button(page, "Tue, Mar 2").click();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const date = document.querySelector('[data-flow-date="2027-03-02"]')!;
          const strip = document.querySelector(".tl-flow-strip")!;
          return Math.abs(
            date.getBoundingClientRect().top -
              strip.getBoundingClientRect().bottom,
          );
        }),
      )
      .toBeLessThan(2);
    await expect(button(page, "Tue, Mar 2")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
});
