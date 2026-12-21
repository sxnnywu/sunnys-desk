import { test, expect, type Page } from "@playwright/test";
import { clockAt } from "../lib/clock";
import { addDays } from "../lib/planner";

const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const assistant = (p: Page) =>
  p.getByRole("dialog", { name: "Desk assistant" });
const sample = async (p: Page) => {
  await p.goto("/?demo=1&mode=split&editor=inline");
  await btn(p, "Desk assistant").click();
  await expect(assistant(p)).toContainText("2h 45m unclaimed");
};
test("a preview can be declined, edited, accepted and undone without double-counting time", async ({
  page: p,
}) => {
  await sample(p);
  const reading = assistant(p).getByLabel("Include Reading");
  await expect(reading).toBeChecked();
  await btn(p, "Dismiss").click();
  await expect(p.locator('[data-block-id="reading"]')).toHaveCount(0);
  await p.keyboard.press("a");
  await assistant(p).getByLabel("Include X").uncheck();
  await btn(p, "Apply 1 change").click();
  await expect(p.locator('[data-block-id="reading"]')).toHaveCount(1);
  await expect(p.locator('[data-block-id="x"]')).toHaveCount(0);
  await btn(p, "Desk assistant").click();
  await expect(assistant(p)).toContainText("2h 45m unclaimed");
  await expect(assistant(p)).toContainText("25m reserved");
  await btn(p, "Dismiss").click();
  await p.keyboard.press("Control+z");
  await expect(p.locator('[data-block-id="reading"]')).toHaveCount(0);
});

test("a phone can scan the week, review a delay, and leave a focus window open", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 780 });
  await sample(p);
  const root = assistant(p);
  await root.getByRole("button", { name: "Week", exact: true }).click();
  await expect(root.locator(".da-week button")).toHaveCount(7);
  await root.getByRole("button", { name: /Tue 02/ }).click();
  await expect(root).toContainText("Tomorrow");
  await root.getByRole("button", { name: "Previous day" }).click();
  await btn(p, "Running late").click();
  await root.getByRole("button", { name: /Staying put/ }).click();
  await expect(root).toContainText("Dinner with Mia");
  await root.getByLabel("Minutes").selectOption("15");
  await expect(root.getByLabel("Include Prep demo")).toBeVisible();
  await btn(p, "Focus time").click();
  await expect(root).toContainText("6:00 PM – 7:00 PM");
  expect(await root.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await btn(p, "Leave open").click();
  await expect(root).toHaveCount(0);
  await btn(p, "Desk assistant").click();
  await btn(p, "Focus time").click();
  await btn(p, "Review focus block").click();
  const form = p.locator("form.ei");
  await expect(form.getByLabel("Start", { exact: true })).toHaveValue("18:00");
  await expect(form.getByLabel("End", { exact: true })).toHaveValue("19:00");
  await expect(
    p.locator("[data-block-id]").filter({ hasText: "Focus time" }),
  ).toHaveCount(0);
});
test("a free window can use an inbox task without creating a copy", async ({
  page: p,
}) => {
  await sample(p);
  await btn(p, "Dismiss").click();
  await btn(p, "Task inbox").click();
  await p.getByLabel("Inbox task").fill("Finish outline");
  await btn(p, "Add").click();
  await btn(p, "Close").click();
  await btn(p, "Desk assistant").click();
  await btn(p, "Focus time").click();
  await assistant(p)
    .getByLabel("Use focus time for")
    .selectOption({ label: "Finish outline" });
  await btn(p, "Review focus block").click();
  const form = p.locator("form.ei");
  await expect(form.getByLabel("Title", { exact: true })).toHaveValue(
    "Finish outline",
  );
  await form.locator("button[type=submit]").click();
  await expect(
    p.locator("[data-block-id]").filter({ hasText: "Finish outline" }),
  ).toHaveCount(1);
  await btn(p, "Task inbox").click();
  await expect(btn(p, "Schedule Finish outline")).toHaveCount(0);
});

test("hosted preview checks its original version and exposes no private fields in the assistant prompt", async ({
  page: p,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
  );
  const tomorrow = addDays(clockAt(new Date()).today, 1);
  const desk = {
    schema: 1,
    timeZone: "America/Toronto",
    prefs: {
      look: { theme: "timeline", mode: "split" },
      favorites: [],
      categories: [],
    },
    data: {
      items: [
        {
          id: "test-id",
          title: "Example private work",
          kind: "task",
          date: tomorrow,
          start: null,
          end: null,
          category: "General",
        },
      ],
      series: [],
      boundaries: [],
      logs: [],
    },
  };
  let version = "base",
    writes = 0;
  await p.route("**/api/desk", (route) => {
    if (route.request().method() !== "GET") writes++;
    return route.fulfill({
      json: { document: desk, version, pendingCount: 1, local: false },
    });
  });
  await p.goto("/?live=1&assistant=1");
  const root = assistant(p);
  await expect(root).toContainText("1 awaiting review");
  await root.getByRole("button", { name: "Next day" }).click();
  await expect(root.getByLabel("Include Example private work")).toBeChecked();
  await root.getByText("Ask ChatGPT, Dot or Codex").click();
  await expect(root.locator("blockquote")).toContainText(tomorrow);
  await expect(root.locator("blockquote")).not.toContainText("private work");
  version = "other";
  await btn(p, "Apply 1 change").click();
  await expect(root.getByRole("alert")).toContainText("may have changed");
  expect(writes).toBe(0);
});
