import { expect, test } from "@playwright/test";
import { clockAt } from "../lib/clock";
import { marker, type GoogleEvent } from "../lib/googleCalendar";

// Reload must reopen the mocked hosted desk, not the loopback demo fixture.
test.use({ storageState: { cookies: [], origins: [] } });

test("Calendar previews busy events and publishes the schedule only after approval", async ({
  page,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname),
    "Local mocked workspace only",
  );
  const { today } = clockAt(new Date());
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
          id: "a",
          title: "Demo block",
          date: today,
          category: "General",
          kind: "task",
          start: 600,
          end: null,
        },
        {
          id: "b",
          title: "Second block",
          date: today,
          category: "General",
          kind: "task",
          start: 660,
          end: 720,
        },
        {
          id: "open",
          title: "No end",
          date: today,
          category: "General",
          kind: "task",
          start: 1300,
          end: null,
        },
      ],
      series: [],
      boundaries: [],
      logs: [],
    },
  };
  const events: GoogleEvent[] = [];
  const owner = "owner@example.test";
  const saved: string[] = [];
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.route("**/api/**", (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname;
    if (path === "/api/desk") {
      if (req.method() === "PUT") {
        saved.push(req.postData()!);
        return route.fulfill({ json: { version: String(saved.length) } });
      }
      return route.fulfill({
        json: {
          document: saved.length ? JSON.parse(saved.at(-1)!).document : desk,
          version: String(saved.length),
          pendingCount: 0,
          local: false,
        },
      });
    }
    if (path === "/api/calendar")
      return route.fulfill({ json: { owner, clientId: "fake-client" } });
    return route.fulfill({ json: {} });
  });
  await page.route("https://accounts.google.com/**", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `
    window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:({callback})=>({requestAccessToken:()=>callback({access_token:"pretend-calendar-token",expires_in:3600})})}}}
  `,
    }),
  );
  await page.route("https://openidconnect.googleapis.com/**", (r) =>
    r.fulfill({ json: { email: owner, email_verified: true } }),
  );
  await page.route("https://www.googleapis.com/**", (r) => {
    const req = r.request(),
      path = new URL(req.url()).pathname;
    if (path.endsWith("/calendarList"))
      return r.fulfill({
        json: {
          items: [
            { id: "classes", summary: "Classes", accessRole: "reader" },
            {
              id: "out",
              summary: "Sunny’s Desk",
              accessRole: "owner",
              description: marker,
            },
          ],
        },
      });
    if (path.endsWith("/classes/events"))
      return r.fulfill({
        json: {
          items: [
            {
              id: "seminar",
              summary: "Seminar",
              start: { dateTime: today + "T17:00:00Z" },
              end: { dateTime: today + "T18:00:00Z" },
            },
          ],
        },
      });
    if (path.includes("/out/events/") && req.method() === "PATCH") {
      const event = events.find((e) => path.endsWith("/" + e.id));
      if (!event) return r.fulfill({ status: 404 });
      Object.assign(event, req.postDataJSON(), { etag: '"version2"' });
      return r.fulfill({ json: event });
    }
    if (path.endsWith("/out/events")) {
      if (req.method() === "POST") {
        const event = { ...req.postDataJSON(), etag: '"version1"' };
        events.push(event);
        return r.fulfill({ json: event });
      }
      return r.fulfill({ json: { items: events } });
    }
    return r.abort();
  });
  await page.goto("/?live=1");
  await button("Desk settings").click();
  await button("Google Calendar").click();
  await button("Connect Google Calendar").click();
  await expect(page.getByRole("checkbox", { name: "Classes" })).toHaveCount(0);
  await button("Enable event imports").click();
  await page.getByRole("checkbox", { name: "Classes" }).check();
  await button("Preview events").click();
  await expect(page.getByText("1 new · 0 changed · 0 removed")).toBeVisible();
  await button("Apply to Desk").click();
  await expect(page.getByText(/2 to send · 0 for review/)).toBeVisible();
  await expect(page.getByText(/1 open block/)).toBeVisible();
  const markers = page.getByRole("checkbox", {
    name: "Show start-only items as Free markers",
  });
  await markers.check();
  await expect(page.getByText(/3 to send · 0 for review/)).toBeVisible();
  await markers.uncheck();
  await expect(page.getByText(/2 to send · 0 for review/)).toBeVisible();
  await button("Sync all scheduled blocks").click();
  expect(events.length).toBe(0);
  await button("Confirm · Sync all scheduled blocks").click();
  await expect(button("Pause automatic sync")).toBeVisible();
  expect(events.map((e) => e.summary)).toEqual(["Demo block", "Second block"]);
  await button("Refresh preview").click();
  await expect(page.getByText(/0 to send · 0 for review/)).toBeVisible();
  await expect
    .poll(() => saved.some((data) => data.includes("syncAll")))
    .toBe(true);
  expect(saved.join("")).not.toContain("pretend-calendar-token");
  events[0].summary = "Renamed in Google";
  await button("Refresh preview").click();
  await expect(page.getByText("Changed in Google")).toBeVisible();
  await button("Use Google").click();
  await button("Confirm · Use Google").click();
  await expect
    .poll(() => saved.some((data) => data.includes("Renamed in Google")))
    .toBe(true);
  expect(events.length).toBe(2);
  await button("Close").click();
  await button("Edit Second block").click();
  const form = page.locator("form.ei");
  await form.getByLabel("Title", { exact: true }).fill("Updated in Desk");
  await form.locator("button[type=submit]").click();
  await expect
    .poll(() => events[1]?.summary, { timeout: 8500 })
    .toBe("Updated in Desk");
  await page.keyboard.press("Control+z");
  await expect
    .poll(() => events[1]?.summary, { timeout: 8500 })
    .toBe("Second block");
  expect(events.length).toBe(2);
  await expect
    .poll(
      () =>
        JSON.parse(saved.at(-1)!).document.data.calendar.links.find(
          (l: { itemId: string }) => l.itemId === "b",
        )?.base.title,
    )
    .toBe("Second block");
  await page.reload();
  await page.getByRole("button", { name: /Reconnect Google Calendar/ }).click();
  await expect(button("Reconnect Google Calendar")).toBeVisible();
});
