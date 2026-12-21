import { expect, test, type Page } from "@playwright/test";
import type { Proposal } from "../lib/changeTypes";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const original = {
  id: "example-item",
  title: "Pick up a parcel",
  kind: "task",
  date: "2027-03-01",
  start: "09:00",
  end: "10:00",
  category: "Errands",
  completed: false,
  automaticEnd: false,
};
const changed = {
  ...original,
  title: "Collect parcel",
  start: "09:30",
  end: "10:30",
};
const suggestion: Proposal = {
  id: "example-change",
  client: "Example",
  status: "pending",
  direct: false,
  canUndo: false,
  createdAt: "2027-03-01T12:00:00Z",
  updatedAt: "2027-03-01T12:00:00Z",
  preview: [{ before: original, after: changed }],
  reasons: ["This overlaps another task."],
};

// All owner endpoints are intercepted. MCP integration tests exercise live
// HTTP against the isolated synthetic test folder instead.
async function fixture(
  page: Page,
  proposal: Proposal,
  others: Proposal[] = [],
) {
  await page.clock.setFixedTime(new Date("2027-03-01T17:00:00Z"));
  const state = {
    proposal,
    others,
    version: "one",
    requests: [] as unknown[],
    deskWrites: 0,
  };
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === "/api/desk") {
      if (req.method() !== "GET") {
        state.deskWrites++;
        return route.fulfill({ status: 409, json: {} });
      }
      const applied = state.proposal.status === "applied";
      const document = {
        schema: 1,
        timeZone: "America/Toronto",
        prefs: {
          look: { theme: "timeline", mode: "split" },
          favorites: [],
          categories: [{ name: "Errands", color: "#81a6d7" }],
        },
        data: {
          items: [
            {
              ...(applied ? changed : original),
              start: applied ? 570 : 540,
              end: applied ? 630 : 600,
            },
          ],
          boundaries: [],
          series: [],
          logs: [],
        },
      };
      const pendingCount = [state.proposal, ...state.others].filter(
        (p) => p.status === "pending",
      ).length;
      return route.fulfill({
        json:
          req.headers()["x-current-version"] === state.version
            ? { unchanged: true, pendingCount }
            : { version: state.version, local: true, document, pendingCount },
      });
    }
    if (path === "/api/proposals") {
      if (req.method() === "POST") {
        const body = req.postDataJSON();
        state.requests.push(body);
        if (body.version !== state.version)
          return route.fulfill({ status: 409, json: { error: "Changed" } });
        const undo = body.action === "undo";
        const approve = body.action === "approve";
        state.proposal = {
          ...state.proposal,
          status: undo ? "undone" : approve ? "applied" : "dismissed",
          canUndo: approve,
        };
        if (undo) state.version = "undone";
        if (approve) state.version = "approved";
      }
      return route.fulfill({
        json: {
          version: state.version,
          proposals: [state.proposal, ...state.others],
        },
      });
    }
    if (path === "/api/connections" && req.method() === "GET") {
      const legacy = {
        id: "old",
        name: "Reader",
        createdAt: suggestion.createdAt,
        expiresAt: "2027-03-30T12:00:00Z",
        mode: "read",
        changes: false,
        redirectUri: "http://127.0.0.1/callback",
      };
      return route.fulfill({
        json: {
          connections: [
            legacy,
            {
              ...legacy,
              id: "shared",
              name: "Shared",
              changes: true,
              redirectUri: "https://chatgpt.com/connector/oauth/callback",
            },
          ],
        },
      });
    }
    return route.fulfill({ status: 403, json: {} });
  });
  return state;
}

test("mobile owner sees both sides of a change, handles a stale decision and dismisses it", async ({
  page,
}) => {
  const state = await fixture(page, suggestion);
  await page.setViewportSize({ width: 360, height: 790 });
  await page.goto("/?live=1&proposals=1");
  const dialog = page.getByRole("dialog", { name: "Schedule changes" });
  await expect(dialog).toContainText("9:00 AM – 10:00 AM");
  await expect(dialog).toContainText("9:30 AM – 10:30 AM");
  await expect(dialog).toContainText("30m later");
  await expect(dialog).toContainText("This overlaps another task.");
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(
    true,
  );
  state.version = "two";
  state.proposal = { ...suggestion, status: "stale" };
  await button(page, "Approve").click();
  await expect(dialog.getByRole("alert")).toContainText("Refresh");
  await button(page, "Refresh changes").click();
  await expect(dialog).toContainText("Out of date");
  await expect(button(page, "Approve")).toBeDisabled();
  await button(page, "Dismiss").click();
  await expect(dialog).toContainText("Dismissed.");
  await button(page, "History").click();
  await expect(dialog).toContainText("Dismissed");
  await button(page, "Close").click();
  await expect(button(page, "Schedule changes")).toHaveAttribute(
    "aria-description",
    "0 awaiting review",
  );
  expect(state.requests).toEqual([
    { id: suggestion.id, version: "one", action: "approve" },
    { id: suggestion.id, version: "two", action: "dismiss" },
  ]);
  expect(state.deskWrites).toBe(0);
});

test("a review link stays on its request when a new one arrives", async ({
  page,
}) => {
  const earlier = {
    ...suggestion,
    id: "earlier",
    client: "Earlier request",
    preview: [
      { before: changed, after: { ...changed, start: "09:00", end: "10:00" } },
      {
        before: { ...original, title: "Read", automaticEnd: true },
        after: { ...original, title: "Read", end: "09:45", automaticEnd: true },
        indirect: true,
      },
    ],
  };
  const state = await fixture(page, suggestion, [earlier]);
  await page.setViewportSize({ width: 360, height: 790 });
  await page.goto("/?live=1&proposals=1&proposal=earlier");
  const picker = page.getByRole("combobox", { name: "Choose a request" });
  const preview = page.getByRole("dialog").getByRole("article");
  await expect(picker).toHaveValue("earlier");
  await expect(preview).toContainText("Earlier request");
  await expect(preview).toContainText("30m earlier");
  await expect(preview).toContainText("Also affected");
  await expect(preview).toContainText("Ends 15m earlier");
  await expect(preview).toContainText("auto end");
  await expect(
    preview.getByText("Collect parcel", { exact: true }),
  ).toHaveCount(1);
  state.others.unshift({ ...suggestion, id: "arrived", client: "New request" });
  await button(page, "Refresh changes").click();
  await expect(picker.locator("option")).toHaveCount(3);
  await expect(picker).toHaveValue("earlier");
  await expect(button(page, "Next request")).toBeDisabled();
  await button(page, "Previous request").click();
  await expect(preview).toContainText("New request");
  await button(page, "Next request").click();
  await expect(preview).toContainText("Earlier request");
  await picker.selectOption(suggestion.id);
  await expect(preview).toContainText("Example");
  expect(
    await page
      .getByRole("dialog")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  ).toBe(true);
  expect(state.requests).toEqual([]);
});

test("approval opens that decision for undo even if another request is waiting", async ({
  page,
}) => {
  const state = await fixture(page, suggestion, [
    { ...suggestion, id: "waiting", client: "Second app" },
  ]);
  await page.goto("/?live=1&proposals=1");
  const dialog = page.getByRole("dialog", { name: "Schedule changes" });
  await button(page, "Approve").click();
  await expect(button(page, "History")).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("article")).toContainText("Approved");
  await expect(dialog.getByRole("article")).toContainText("Example");
  await button(page, "Undo").click();
  await expect(dialog).toContainText("Change undone.");
  await button(page, "Pending").click();
  await expect(dialog.getByRole("article")).toContainText("Second app");
  expect(state.requests).toEqual([
    { id: suggestion.id, version: "one", action: "approve" },
    { id: suggestion.id, version: "approved", action: "undo" },
  ]);
  expect(state.deskWrites).toBe(0);
});

test("a historical review link opens the exact decision even with pending changes", async ({
  page,
}) => {
  const approved: Proposal = {
    ...suggestion,
    id: "approved",
    client: "Review app",
    status: "applied",
    canUndo: true,
    reasons: [],
    preview: [{ before: original, after: { ...original, date: "2027-03-02" } }],
  };
  const state = await fixture(page, suggestion, [approved]);
  await page.goto("/?live=1&proposals=1&proposal=approved");
  const preview = page.getByRole("dialog").getByRole("article");
  await expect(button(page, "History")).toHaveAttribute("aria-pressed", "true");
  await expect(preview).toContainText("Approved");
  await expect(preview).toContainText("Review app");
  await expect(preview).toContainText("Mon, Mar 1, 2027");
  await expect(preview).toContainText("Tue, Mar 2, 2027");
  await expect(button(page, "Undo")).toBeVisible();
  await expect(button(page, "Approve")).toHaveCount(0);
  await button(page, "Pending").click();
  await expect(preview).toContainText("Example");
  expect(state.requests).toEqual([]);
});

test("an expired review link never substitutes another actionable change", async ({
  page,
}) => {
  const state = await fixture(page, suggestion);
  await page.goto("/?live=1&proposals=1&proposal=missing");
  await expect(page.getByRole("dialog")).toContainText(
    "This request is no longer available",
  );
  await expect(button(page, "Approve")).toHaveCount(0);
  await expect(button(page, "Dismiss")).toHaveCount(0);
  await button(page, "View schedule changes").click();
  await expect(button(page, "Approve")).toBeEnabled();
  expect(state.requests).toEqual([]);
});

test("direct edit syncs on focus and undo restores the planner without an echo save", async ({
  page,
}) => {
  const state = await fixture(page, suggestion);
  await page.goto("/?live=1");
  await expect(button(page, "Schedule changes")).toHaveAttribute(
    "aria-description",
    "1 awaiting review",
  );
  state.proposal = {
    ...suggestion,
    status: "applied",
    direct: true,
    canUndo: true,
    reasons: [],
  };
  state.version = "two";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(button(page, "Edit Collect parcel")).toBeVisible();
  await button(page, "Schedule changes").click();
  await expect(page.getByRole("dialog")).toContainText("Applied directly");
  await button(page, "Undo").click();
  await expect(page.getByRole("dialog")).toContainText("Change undone.");
  await button(page, "Close").click();
  await expect(button(page, "Edit Pick up a parcel")).toBeVisible();
  await expect(button(page, "Edit Collect parcel")).toHaveCount(0);
  expect(state.requests).toEqual([
    { id: suggestion.id, version: "two", action: "undo" },
  ]);
  expect(state.deskWrites).toBe(0);
});

test("legacy read-only grants require reconnect, shared access controls require explicit saving", async ({
  page,
}) => {
  await fixture(page, suggestion);
  await page.goto("/?live=1&connections=1");
  const dialog = page.getByRole("dialog", { name: "Connections" });
  await expect(
    dialog.getByRole("listitem").filter({ hasText: "Reader" }),
  ).toContainText("Reconnect");
  await expect(dialog.getByRole("combobox")).toHaveCount(1);
  const picker = dialog.getByLabel("Planner access for Shared");
  await expect(picker).toHaveValue("read");
  await picker.selectOption("direct");
  await expect(dialog).toContainText("ChatGPT and Dot share this access.");
  await expect(button(page, "Save access")).toBeVisible();
  await button(page, "Cancel").click();
  await expect(picker).toHaveValue("read");
});
