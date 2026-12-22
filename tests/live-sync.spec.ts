import { expect, test, type Page } from "@playwright/test";
import { rmSync } from "node:fs";
import { GET as desk } from "../app/api/desk/route";
import { GET as proposals } from "../app/api/proposals/route";
import { emptyExtras } from "../lib/extrasData";
import { decideChange } from "../server/scheduleChanges";
import { call, grant, syntheticDesk } from "./mcpFixture";

const date = "2099-03-01";
const withinPoll = { timeout: 7000 };
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

// Run owner and MCP handlers on the same isolated per-test files. The
// browser must only read them, even when it materializes a new planner week.
async function openDesk(page: Page, run: () => Promise<void>) {
  const document = {
    schema: 1,
    timeZone: "America/Toronto",
    prefs: {
      look: { theme: "timeline", mode: "split" },
      favorites: [],
      categories: [{ name: "Example", color: "#abc123" }],
    },
    data: { items: [], logs: [], series: [], boundaries: [] },
    extras: { ...emptyExtras, logView: "Meals" },
  };
  const session = {
    ...grant,
    available: ["meals:log", "shelf:manage"],
    permissions: ["meals:log", "shelf:manage"],
  };
  await syntheticDesk(document, session, async () => {
    const host = new URL(grant.resource);
    const writes: string[] = [];
    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (req.method() !== "GET") writes.push(path);
      const get =
        path === "/api/desk"
          ? desk
          : path === "/api/proposals"
            ? proposals
            : null;
      if (!get || req.method() !== "GET")
        return route.fulfill({ status: 403, json: {} });
      const response = await get(
        new Request(new URL(path, host), {
          headers: { ...req.headers(), host: host.host, origin: host.origin },
        }),
      );
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    try {
      await page.clock.install({ time: new Date(date + "T17:00:00Z") });
      await page.goto("/?live=1");
      await expect(button(page, "Schedule changes")).toHaveAttribute(
        "aria-description",
        "0 awaiting review",
      );
      await run();
      expect(writes).toEqual([]);
    } finally {
      await page.close();
      for (const name of ["desk.json", "previous.json", "connections.json"])
        rmSync(test.info().outputPath(name), { force: true });
    }
  });
}

const saveBook = (title: string) =>
  call("save_learning_item", {
    requestId: crypto.randomUUID(),
    title,
    category: "Books",
  });
const shelf = async (page: Page) => {
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Shelf", exact: true })
    .click();
  await expect(page.getByLabel("Title, link or idea")).toBeVisible();
};
const wake = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("focus")));

test("AI saves and edits reach the open Shelf and its topic without reloading", async ({
  page,
}) => {
  await openDesk(page, async () => {
    await shelf(page);
    await button(page, "Rabbit holes").click();
    const question = "How do plants share nutrients?";
    const prompt = "Where do I feel rooted?";
    await call("save_learning_item", {
      requestId: "garden",
      title: question,
      category: "Rabbit holes",
      tags: ["Nature"],
      illustration: "Seedling",
    });
    await expect(button(page, question)).toBeVisible(withinPoll);
    await button(page, "By topic").click();
    await expect(
      page.getByRole("heading", { name: "Nature", exact: true }),
    ).toBeVisible();
    await call("save_learning_item", {
      requestId: "roots",
      title: prompt,
      category: "Journal prompts",
      tags: ["Nature"],
      status: "Up next",
    });
    await expect(button(page, prompt)).toContainText("Up next", withinPoll);
    const {
      items: [item],
    } = await call("find_learning_items", {
      section: "Journal prompts",
      tags: ["Nature"],
    });
    await call("update_learning_item", {
      requestId: "used",
      id: item.id,
      version: item.version,
      status: "Finished",
      finishedOn: "2025-02-28",
    });
    await expect(button(page, prompt)).toContainText("Used", withinPoll);
    await expect(button(page, question)).toBeVisible();
    await button(page, "By format").click();
    await button(page, "Journal prompts").click();
    await expect(page.getByText("Used on Feb 28, 2025").first()).toBeVisible();
  });
});

test("a collection merge updates the open manager, drops the retired filter and reflects an archive", async ({
  page,
}) => {
  await openDesk(page, async () => {
    await shelf(page);
    const title = "Island life";
    await call("save_learning_item", {
      requestId: "island",
      title,
      tags: ["Islands", "Travel"],
    });
    await expect(button(page, "Islands 1")).toBeVisible(withinPoll);
    await button(page, "Islands 1").click();
    await page.getByLabel("Search shelf").fill("island");
    await button(page, "Manage collections").click();
    const dialog = page.getByRole("dialog", { name: "Manage collections" });
    await expect(button(page, "Rename Islands")).toBeVisible();
    const { version } = await call("list_shelf_collections", {});
    await call("manage_shelf_collection", {
      requestId: "merge",
      version,
      action: "merge",
      name: "Islands",
      target: "Travel",
    });
    await expect(button(page, "Rename Islands")).toHaveCount(0, withinPoll);
    await expect(
      dialog.getByRole("button", { name: "Travel 1" }),
    ).toBeVisible();
    await button(page, "Done").click();
    await expect(page.getByLabel("Search shelf")).toHaveValue("island");
    // Search results include archived items. Check the default Library.
    await page.getByLabel("Search shelf").clear();
    await expect(button(page, title)).toBeVisible();
    const {
      items: [item],
    } = await call("find_learning_items", { tags: ["Travel"] });
    await call("update_learning_item", {
      requestId: "archive",
      id: item.id,
      version: item.version,
      status: "Archived",
    });
    await expect(button(page, title)).toHaveCount(0, withinPoll);
    await expect(page.getByText("All items archived")).toBeVisible();
    await button(page, "View archived items").click();
    await expect(button(page, title)).toBeVisible();
  });
});

test("visible idle tabs get empty conditional responses, hidden tabs stop and reconnect catches up", async ({
  page,
  context,
}) => {
  await openDesk(page, async () => {
    await shelf(page);
    const polls: number[] = [];
    page.on("response", (r) => {
      if (r.url().endsWith("/api/desk")) polls.push(r.status());
    });
    const response = page.waitForResponse("**/api/desk");
    await page.clock.fastForward(4100);
    const idle = await response;
    expect(idle.request().headers()["x-desk-revision"]).toBeTruthy();
    expect(await idle.body()).toHaveLength(0);
    expect(polls).toEqual([204]);
    const hide = (hidden: boolean) =>
      page.evaluate((hidden) => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          value: hidden,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await hide(true);
    await saveBook("Hidden");
    await page.clock.runFor(16500);
    expect(polls).toEqual([204]);
    await hide(false);
    await expect(button(page, "Hidden")).toBeVisible({ timeout: 2500 });
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await saveBook("Reconnected");
    await page.clock.runFor(8500);
    expect(polls).toEqual([204, 200]);
    await context.setOffline(false);
    await expect(button(page, "Reconnected")).toBeVisible({ timeout: 2500 });
    expect(polls).toEqual([204, 200, 200]);
  });
});

test("concurrent wake events share one request and a late response never replaces a draft", async ({
  page,
}) => {
  await openDesk(page, async () => {
    await shelf(page);
    await saveBook("Draft");
    await wake(page);
    await expect(button(page, "Draft")).toBeVisible();
    await saveBook("Arrived while editing");
    let calls = 0;
    let release!: () => void;
    const stalled = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/desk", async (route) => {
      calls++;
      await stalled;
      await route.fallback();
    });
    await wake(page);
    await expect.poll(() => calls).toBe(1);
    await wake(page);
    await wake(page);
    await button(page, "Draft").click();
    const dialog = page.getByRole("dialog", { name: "Shelf item" });
    await dialog.getByLabel("Notes").fill("Unsaved notes");
    const response = page.waitForResponse("**/api/desk");
    release();
    await response;
    await page.clock.fastForward(4200);
    expect(calls).toBe(1);
    await expect(dialog.getByLabel("Notes")).toHaveValue("Unsaved notes");
    await expect(button(page, "Arrived while editing")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await button(page, "Discard edits").click();
    await expect(button(page, "Arrived while editing")).toBeVisible(withinPoll);
  });
});

test("MCP edits update the open day, week, Insights and meal log without focus or reload", async ({
  page,
}) => {
  await openDesk(page, async () => {
    const change = {
      action: "add",
      title: "Read article",
      category: "Example",
      date,
      start: "11:00",
      end: "11:20",
    };
    const added = await call("apply_schedule_change", {
      requestId: "article",
      version: "initial",
      change,
    });
    expect(added.status).toBe("applied");
    await expect(button(page, "Edit Read article")).toBeVisible(withinPoll);
    await expect(
      page.getByRole("button", { name: /^Open Read article on / }),
    ).toBeVisible();

    await button(page, "Insights").click();
    const time = page.getByRole("region", { name: "Planner time" });
    const today = time.getByRole("button", { name: "Today" });
    await today.click();
    const total = time.locator("strong");
    await expect(total).toHaveText("20m");
    const second = await call("apply_schedule_change", {
      requestId: "notes",
      version: added.version,
      change: { ...change, title: "Take notes", start: "13:00", end: "13:30" },
    });
    expect(second.status).toBe("applied");
    await expect(total).toHaveText("50m", withinPoll);
    await expect(today).toHaveAttribute("aria-pressed", "true");

    await button(page, "Logs").click();
    await expect(page.getByText("No meals yet.")).toBeVisible();
    await call("log_meal", {
      requestId: "soup",
      date,
      title: "Bean soup",
      meal: "Lunch",
    });
    await expect(button(page, "Edit Bean soup")).toBeVisible(withinPoll);
  });
});

test("pending-only changes refresh the badge and open inbox, then remote approval updates nested routines", async ({
  page,
}) => {
  await openDesk(page, async () => {
    const badge = button(page, "Schedule changes");
    const pair = await call("propose_routine_change", {
      requestId: "pair",
      version: "initial",
      command: { action: "windDownPair", date },
    });
    expect(pair).toMatchObject({ status: "pending", version: "initial" });
    await expect(badge).toHaveAttribute(
      "aria-description",
      "1 awaiting review",
      withinPoll,
    );
    await badge.click();
    const dialog = page.getByRole("dialog", { name: "Schedule changes" });
    await expect(dialog).toContainText("Journalling");
    const another = await call("propose_schedule_change", {
      requestId: "visit",
      version: "initial",
      changes: [
        {
          action: "add",
          title: "Studio visit",
          date,
          start: "10:00",
          end: "10:30",
        },
      ],
    });
    expect(another).toMatchObject({ status: "pending", version: "initial" });
    const picker = dialog.getByRole("combobox", { name: "Choose a request" });
    await expect(picker).toHaveValue(pair.id, withinPoll);
    await expect(picker.locator("option")).toHaveCount(2);
    await button(page, "Close").click();

    const sessions = page
      .getByRole("group", { name: "Wind-down sessions" })
      .first();
    await expect(sessions).toBeHidden();
    await decideChange(
      { id: pair.id, version: pair.version, action: "approve" },
      [grant],
    );
    await expect(
      sessions.getByRole("checkbox", { name: /Journalling/ }),
    ).toBeVisible(withinPoll);
    await expect(
      sessions.getByRole("checkbox", { name: /Reading/ }),
    ).toBeVisible();
    await expect(
      page.locator(`[data-block-id="wind-${date}"] .nr-open`),
    ).toHaveAccessibleDescription(/Journalling[\s\S]*Reading/);
  });
});

test("the shared check retries a failed inbox read on an unchanged desk", async ({
  page,
}) => {
  await openDesk(page, async () => {
    await page.route(
      "**/api/proposals",
      (route) => route.fulfill({ status: 503, json: {} }),
      { times: 1 },
    );
    await button(page, "Schedule changes").click();
    const dialog = page.getByRole("dialog", { name: "Schedule changes" });
    await expect(dialog.getByRole("alert")).toContainText("Couldn’t load");
    const retry = page.waitForResponse(
      (r) => r.url().endsWith("/api/proposals") && r.status() === 200,
    );
    await page.clock.fastForward(4100);
    await retry;
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await expect(button(page, "Pending")).toBeEnabled();
  });
});

test("remote schedule changes update the open time zone, profiles and vacation tabs without echo saves", async ({
  page,
}) => {
  await openDesk(page, async () => {
    const apply = async (command: object) => {
      const { version } = await call("get_schedule_settings", { date });
      const { id } = await call("propose_schedule_settings", {
        requestId: crypto.randomUUID(),
        version,
        command,
      });
      await decideChange({ id, version, action: "approve" }, [grant]);
      await page.clock.fastForward(4100);
    };
    await button(page, "Time zone").click();
    const panel = page.locator(".ss");
    await expect(panel).toBeVisible();
    await apply({
      action: "set_timezone",
      mode: "manual",
      timeZone: "Europe/Paris",
    });
    await expect(panel.getByLabel("Local time zone")).toHaveValue(
      "Europe/Paris",
    );
    await panel.getByRole("button", { name: "Profiles", exact: true }).click();
    await apply({
      action: "create_profile",
      profile: {
        name: "Studio mornings",
        start: date,
        wake: "09:00",
        morningMinutes: 30,
        wind: "22:00",
        bed: "23:00",
        activities: [],
      },
    });
    await expect(panel).toContainText("Studio mornings");
    await panel.getByRole("button", { name: "Vacations", exact: true }).click();
    await apply({
      action: "create_vacation",
      vacation: {
        destination: "Test trip",
        start: date,
        end: "2099-03-03",
        timeZone: "Pacific/Honolulu",
        paused: ["workouts"],
      },
    });
    await expect(panel).toContainText("Test trip");
    await expect(panel).toContainText("Pacific/Honolulu");
  });
});
