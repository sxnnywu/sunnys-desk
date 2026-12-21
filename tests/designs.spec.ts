import { test, expect } from "@playwright/test";
import { themes, isLayout } from "../app/themes";
test("every design fits laptop and phone and allows switching on the same day", async ({
  page,
}) => {
  test.setTimeout(85000);
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  for (const theme of themes) {
    await page.goto("/?theme=" + theme.id);
    const surface = page.locator(".workspace");
    await expect(surface).toHaveAttribute("data-theme", theme.id);
    await page.evaluate(() => document.fonts.ready);
    for (const width of isLayout(theme.id)
      ? [1440, 1260, 1024, 990, 810, 768, 390, 360, 320]
      : [1330, 990, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const failed = await page.evaluate(() => {
        const checks: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth)
          checks.push("body");
        for (const s of [
          ".workspace .topbar",
          ".workspace .pane-head",
          ".workspace .day-row",
          ".workspace .glance",
          ".workspace .nb-tools",
          ".workspace .nb-table",
          ".workspace .nb-heading",
          ".workspace .cal-header",
          ".workspace .cal-split",
          ".workspace .tl-tools",
          ".workspace .wb-toolbar",
          ".workspace .dateline",
          ".workspace .mobile-controls",
        ]) {
          const node = document.querySelector(s);
          if (node && node.scrollWidth > node.clientWidth + 1) checks.push(s);
        }
        return checks;
      });
      if (failed.length) problems.push([theme.id, width, ...failed].join(" "));
      if (process.env.DESK_SHOTS && width !== 990)
        await page.screenshot({
          path: process.env.DESK_SHOTS + "/" + theme.id + "-" + width + ".png",
        });
    }
  }
  expect(problems).toEqual([]);
});
