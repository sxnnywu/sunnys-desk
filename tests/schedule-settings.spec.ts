import { expect, test, type Page } from "@playwright/test";
import { defaultSchedule } from "../lib/schedule";
import type { Item } from "../lib/planner";

const key = "sunnys-desk:planner-v1";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const section = (page: Page) => page.locator(".ss");
async function settings(page: Page, tab?: string) {
  if (!(await section(page).isVisible()))
    await button(page, "Time zone").click();
  if (tab)
    await section(page).getByRole("button", { name: tab, exact: true }).click();
}
async function closeSettings(page: Page) {
  if (await section(page).isVisible()) await button(page, "Close").click();
}

async function sample(page: Page, items: Item[] = []) {
  await page.goto("/?demo=1&editor=inline");
  await page.waitForFunction((key) => localStorage.getItem(key), key);
  const schedule = { ...defaultSchedule(), mode: "manual" as const };
  await page.evaluate(
    ({ key, schedule, items }) => {
      const doc = JSON.parse(localStorage.getItem(key)!);
      Object.assign(doc.data, { schedule, items });
      localStorage.setItem(key, JSON.stringify(doc));
    },
    { key, schedule, items },
  );
  await page.reload();
  await expect(button(page, "Time zone")).toBeVisible();
}
const stored = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).data, key);

test("preview converts a Pacific appointment but leaves the saved clocks unchanged", async ({
  page,
}) => {
  await sample(page, [
    {
      id: "call",
      kind: "event",
      title: "Check in",
      category: "Work",
      date: "2027-03-01",
      start: 600,
      end: 630,
      timing: {
        zone: "America/Los_Angeles",
        instant: "2027-03-01T18:00:00.000Z",
        endInstant: "2027-03-01T18:30:00.000Z",
      },
    },
    {
      id: "run",
      kind: "task",
      title: "Local run",
      category: "Health",
      date: "2027-03-01",
      start: 480,
      end: 540,
    },
  ]);
  const call = button(page, "Open Check in on Mon, Mar 1");
  const run = button(page, "Open Local run on Mon, Mar 1");
  await expect(call).toHaveAttribute("title", /1:00 PM/);
  const before = await stored(page);
  await settings(page);
  await section(page)
    .getByLabel("Preview time zone")
    .selectOption("America/Los_Angeles");
  await closeSettings(page);
  await expect(call).toHaveAttribute("title", /10:00 AM/);
  await expect(run).toHaveAttribute("title", /8:00 AM/);
  await button(page, "End time zone preview").click();
  await expect(call).toHaveAttribute("title", /1:00 PM/);
  const after = await stored(page);
  expect(after.schedule).toEqual(before.schedule);
  expect(after.items.filter((i: Item) => !!i.timing)).toEqual(
    before.items.filter((i: Item) => !!i.timing),
  );
});

test("profile and vacation dates, notes and selected pauses survive reload", async ({
  page,
}) => {
  await sample(page);
  const panel = section(page);
  await settings(page, "Profiles");
  await button(page, "Add profile").click();
  await panel.getByLabel("Profile name").fill("Early mornings");
  await panel.getByLabel("Start date", { exact: true }).fill("2027-03-10");
  await panel.getByLabel("Start at wind-down on the first day").check();
  await panel.getByLabel("Wake up", { exact: true }).fill("05:00");
  await panel.getByLabel("Wind-down starts", { exact: true }).fill("22:00");
  await panel.getByLabel("Bedtime", { exact: true }).fill("23:00");
  await button(page, "Add activity override").click();
  await panel.getByLabel("Activity start", { exact: true }).fill("06:00");
  await panel.getByLabel("Activity end", { exact: true }).fill("08:00");
  await button(page, "Save profile").click();
  await expect
    .poll(async () => (await stored(page)).schedule.profiles)
    .toMatchObject([
      {
        name: "Early mornings",
        start: "2027-03-10",
        nightOnly: true,
        wake: 300,
        wind: 1320,
        bed: 1380,
        activities: [{ seriesId: "workouts", start: 360, end: 480 }],
      },
    ]);
  await settings(page, "Vacations");
  await button(page, "Add vacation").click();
  await panel.getByLabel("Destination", { exact: true }).fill("Maui");
  await panel.getByLabel("Start date", { exact: true }).fill("2027-03-15");
  await panel.getByLabel("End date", { exact: true }).fill("2027-03-17");
  await panel
    .getByLabel("Destination time zone")
    .selectOption("Pacific/Honolulu");
  await panel.getByLabel("Workouts").check();
  await panel.getByLabel("Notes").fill("Pack walking shoes");
  await button(page, "Save vacation").click();
  await expect
    .poll(async () => (await stored(page)).schedule.vacations)
    .toMatchObject([
      {
        destination: "Maui",
        start: "2027-03-15",
        end: "2027-03-17",
        zone: "Pacific/Honolulu",
        paused: ["workouts"],
        notes: "Pack walking shoes",
      },
    ]);
  await page.reload();
  await settings(page, "Vacations");
  await panel.getByRole("button", { name: /Maui/ }).click();
  await expect(panel.getByLabel("Notes")).toHaveValue("Pack walking shoes");
  await button(page, "Delete vacation").click();
  await expect
    .poll(async () => (await stored(page)).schedule.vacations)
    .toEqual([]);
});

test("a flight uses each airport’s local clock and stores one event", async ({
  page,
}) => {
  await sample(page);
  await button(page, "Quick add").click();
  const form = page.locator("form.ei");
  await form.getByLabel("Title", { exact: true }).fill("Night flight");
  await form.getByRole("button", { name: "Fixed event", exact: true }).click();
  await form.getByLabel("Start", { exact: true }).fill("22:00");
  await form.getByLabel("End", { exact: true }).fill("06:00");
  await form.locator(".ss-event summary").click();
  await form.getByLabel("Start time zone").selectOption("Pacific/Honolulu");
  await form
    .getByLabel("Arrival time zone")
    .selectOption("America/Los_Angeles");
  await expect(form.getByLabel("Arrival date")).toHaveValue("2027-03-02");
  await expect(form).toContainText("Arrives · Tue, Mar 2 at 6:00 AM · 6h");
  await form
    .getByRole("button", { name: /^(Save with overlap|Add item)$/ })
    .click();
  await expect
    .poll(async () =>
      (await stored(page)).items.filter(
        (row: Item) => row.title === "Night flight",
      ),
    )
    .toMatchObject([
      {
        date: "2027-03-01",
        start: 1320,
        end: 1800,
        timing: {
          zone: "Pacific/Honolulu",
          endZone: "America/Los_Angeles",
          instant: "2027-03-02T08:00:00.000Z",
          endInstant: "2027-03-02T14:00:00.000Z",
        },
      },
    ]);
});

test("an ambiguous meeting keeps the entered Eastern time through Pacific review", async ({
  page,
}) => {
  await sample(page, [
    {
      id: "ambiguous",
      kind: "event",
      title: "Team standup",
      category: "Work",
      date: "2027-03-01",
      start: 780,
      end: 810,
      reviewZone: true,
    },
  ]);
  await settings(page);
  await section(page)
    .getByRole("button", { name: /Team standup/ })
    .click();
  const form = page.locator("form.ei");
  await button(page, "1:00 PM Eastern · 10:00 AM Pacific").click();
  await expect(form.getByLabel("Start", { exact: true })).toHaveValue("10:00");
  await expect(form.getByLabel("Start time zone")).toHaveValue(
    "America/Los_Angeles",
  );
  const meeting = async () =>
    (await stored(page)).items.find((row: Item) => row.id === "ambiguous");
  expect(await meeting()).toMatchObject({ start: 780, reviewZone: true });
  await button(page, "Save changes").click();
  await expect.poll(meeting).toMatchObject({
    start: 600,
    end: 630,
    timing: {
      zone: "America/Los_Angeles",
      instant: "2027-03-01T18:00:00.000Z",
    },
  });
  expect((await meeting()).reviewZone).toBeUndefined();
  await page.reload();
  await expect(button(page, "Open Team standup on Mon, Mar 1")).toHaveAttribute(
    "title",
    /1:00 PM/,
  );
});

test("Vancouver connection uses the current IANA rules in the browser", async ({
  page,
}) => {
  await sample(page, [
    {
      id: "return",
      kind: "event",
      title: "Connecting flight",
      category: "Work",
      date: "2027-03-01",
      start: 25,
      end: 412,
      timing: {
        zone: "America/Vancouver",
        endZone: "America/Toronto",
        instant: "2027-03-01T07:25:00.000Z",
        endInstant: "2027-03-01T11:52:00.000Z",
      },
    },
  ]);
  await settings(page);
  await section(page)
    .getByLabel("Preview time zone")
    .selectOption("America/Vancouver");
  await closeSettings(page);
  await expect(
    button(page, "Open Connecting flight on Mon, Mar 1"),
  ).toHaveAttribute("title", /12:25 AM/);
});
