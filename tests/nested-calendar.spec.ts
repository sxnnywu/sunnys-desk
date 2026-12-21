import { test, expect, type Page } from "@playwright/test";
import { DEMO_CLOCK } from "../lib/clock";
import { prepareRoutine } from "../lib/routineChanges";
import type { RoutineData } from "../lib/flexible";

const key = "sunnys-desk:planner-v1";
const date = DEMO_CLOCK.today;
const dayList = (page: Page) =>
  page.getByRole("group", { name: "Wind-down sessions" }).first();
const monday = (page: Page) =>
  page.locator('[data-block-id="wind-2027-03-01"]');

async function sample(
  page: Page,
  wind = 1380,
  bed = 1440,
  hourHeight?: number,
) {
  const empty: RoutineData = {
    items: hourHeight
      ? [
          {
            id: "dinner",
            title: "Dinner",
            kind: "event",
            category: "Social",
            date,
            start: 1320,
            end: 1380,
          },
        ]
      : [],
    boundaries: [{ date, wind, bed }],
    series: [],
  };
  const data = prepareRoutine(
    empty,
    { action: "windDownPair", date },
    DEMO_CLOCK,
    "sample",
  ).data;
  await page.goto("/?demo=1&editor=panel");
  await expect(
    page.getByRole("button", { name: "Desk settings", exact: true }),
  ).toBeVisible();
  await page.evaluate(
    ({ key, data, hourHeight }) => {
      const doc = JSON.parse(localStorage.getItem(key)!);
      Object.assign(doc.data, data);
      if (hourHeight)
        Object.assign(doc.prefs.look, {
          hourHeight,
          calendarText: 11,
          fitCalendar: false,
        });
      localStorage.setItem(key, JSON.stringify(doc));
    },
    { key, data, hourHeight },
  );
  await page.reload();
  await expect(dayList(page)).toBeVisible();
}

test("a short Week block shows full names in order with no overlapping native tooltips", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1560, height: 950 });
  await sample(page, 1380, 1440, 44);
  const block = monday(page);
  const dinner = page.locator('[data-block-id="dinner"]');
  await expect(dinner).toHaveAccessibleDescription(/10:00 PM.*11:00 PM/);
  await expect(dinner).not.toHaveAttribute("title");
  await expect(block.locator("[title]")).toHaveCount(0);
  const names = block.locator(".nr-name");
  await expect(names).toHaveText(["Journalling", "Reading"]);
  await expect(names.first()).toBeVisible();
  await expect(names.last()).toBeVisible();
  const labels = await names.evaluateAll((rows) =>
    rows.map((row) => ({
      top: row.getBoundingClientRect().top,
      bottom: row.getBoundingClientRect().bottom,
      clipped: row.scrollWidth > row.clientWidth,
    })),
  );
  expect(labels[0].bottom).toBeLessThanOrEqual(labels[1].top);
  expect(labels.some((row) => row.clipped)).toBe(false);
  await block.getByRole("checkbox", { name: /Complete Reading/ }).click();
  await expect(
    dayList(page).getByRole("checkbox", { name: /Reading/ }),
  ).toBeChecked();
  await expect(
    dayList(page).getByRole("checkbox", { name: /Journalling/ }),
  ).not.toBeChecked();
});

test("the smallest Week zoom opens a readable checklist in one click", async ({
  page,
}) => {
  await sample(page, 1380, 1440, 32);
  const parent = monday(page).getByRole("button", { name: /Open Wind down/ });
  await expect(parent).toContainText("2 activities");
  await expect(monday(page).getByRole("checkbox")).toHaveCount(0);
  await parent.click();
  const list = page
    .getByRole("dialog")
    .getByRole("group", { name: "Wind-down sessions" });
  await expect(
    list.getByRole("checkbox", { name: /Journalling/ }),
  ).toBeVisible();
  await expect(list.getByRole("checkbox", { name: /Reading/ })).toBeVisible();
});

test("the side panel blocks unrelated tasks inside the parent, even with no end time", async ({
  page,
}) => {
  await sample(page);
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  const form = page.locator("form.ei");
  await form.getByLabel("Title", { exact: true }).fill("Other task");
  await form.getByLabel("Start", { exact: true }).fill("23:10");
  await expect(form.getByRole("alert")).toContainText("Wind down is protected");
  await form.getByLabel("End", { exact: true }).fill("23:40");
  await expect(
    form.getByRole("button", { name: "Choose another time" }),
  ).toBeDisabled();
  await form.getByLabel("Start", { exact: true }).fill("22:15");
  await expect(form.getByRole("button", { name: "Add item" })).toBeEnabled();
});

test("a fixed flight can overlap wind-down without changing the routine or the next day", async ({
  page,
}) => {
  await sample(page);
  const boundaries = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).data.boundaries,
      key,
    );
  const before = await boundaries();
  const form = page.locator("form.ei");
  const save = form.getByRole("button", { name: "Save with overlap" });
  const flight = page.getByRole("button", {
    name: "Open Flight on Mon, Mar 1",
    exact: true,
  });
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  await form.getByLabel("Title", { exact: true }).fill("Flight");
  await form.getByLabel("Start", { exact: true }).fill("23:10");
  await form.getByRole("button", { name: "switch to a fixed event" }).click();
  await expect(
    form.getByRole("button", { name: "Fixed event", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(save).toBeEnabled();
  await form.getByLabel("End", { exact: true }).fill("23:40");
  await expect(
    form.getByRole("status").filter({ hasText: "Overlapping plans" }),
  ).toContainText("Wind down");
  await save.click();
  await expect(flight).toHaveAccessibleDescription(
    /11:10 PM.*11:40 PM.*Fixed time/,
  );
  await flight.click();
  await form.getByLabel("End", { exact: true }).fill("00:00");
  await save.click();
  await expect(flight).toHaveAccessibleDescription(/11:10 PM.*12:00 AM/);
  await page.reload();
  await expect(flight).toHaveAccessibleDescription(
    /11:10 PM.*12:00 AM.*Fixed time/,
  );
  await expect(dayList(page)).toContainText("0/2 done");
  expect(await boundaries()).toEqual(before);
});

test("one overnight event can be edited and deleted from the following day", async ({
  page,
}) => {
  await sample(page, 1380, 1440, 60);
  const form = page.locator("form.ei");
  const field = (name: string) => form.getByLabel(name, { exact: true });
  const save = form.getByRole("button", { name: "Save with overlap" });
  const flight = (day: string) =>
    page.getByRole("button", {
      name: "Open Flight on " + day,
      exact: true,
    });
  const departure = flight("Mon, Mar 1");
  const arrival = flight("Tue, Mar 2");
  const saved = () =>
    page.evaluate(
      (key) =>
        JSON.parse(localStorage.getItem(key)!).data.items.filter(
          (item: { title: string }) => item.title === "Flight",
        ),
      key,
    );
  await page.getByRole("button", { name: "Quick add", exact: true }).click();
  await field("Title").fill("Flight");
  await form.getByRole("button", { name: "Fixed event", exact: true }).click();
  await field("Start").fill("23:00");
  await field("End").fill("02:00");
  await expect(form).toContainText(
    "Ends next day · Tue, Mar 2 at 2:00 AM · 3h",
  );
  await save.click();
  await expect(departure).toHaveAccessibleDescription(
    /11:00 PM.*2:00 AM.*\+1 day/,
  );
  await expect(arrival).toHaveAccessibleDescription(
    /12:00 AM.*2:00 AM.*From Mon, Mar 1/,
  );
  await expect(departure.locator(".block-time")).toBeVisible();
  await expect(departure.locator(".block-time")).toContainText("+1d");
  await expect(arrival.locator(".block-time")).toHaveText("Until 2am");
  const id = await departure.getAttribute("data-block-id");
  await expect(arrival).toHaveAttribute("data-block-id", id!);
  await expect
    .poll(saved)
    .toMatchObject([{ id, date, start: 1380, end: 1560 }]);
  await page.reload();
  await arrival.click();
  await expect(field("Date")).toHaveValue(date);
  await expect(field("Start")).toHaveValue("23:00");
  await expect(field("End")).toHaveValue("02:00");
  await field("End").fill("02:30");
  await save.click();
  await expect(departure).toHaveAccessibleDescription(/11:00 PM.*2:30 AM/);
  await expect(arrival).toHaveAccessibleDescription(/12:00 AM.*2:30 AM/);
  await expect
    .poll(saved)
    .toMatchObject([{ id, date, start: 1380, end: 1590 }]);
  await arrival.click();
  await form.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete item", exact: true }).click();
  await expect(departure).toHaveCount(0);
  await expect(arrival).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(arrival).toHaveAccessibleDescription(/2:30 AM/);
  await expect
    .poll(saved)
    .toMatchObject([{ id, date, start: 1380, end: 1590 }]);
});

test("Daybook and Week check the same sessions, persist progress and undo independently", async ({
  page,
}, info) => {
  await sample(page);
  const day = dayList(page),
    week = monday(page);
  await expect(day).toContainText("0/2 done");
  await expect(day.getByRole("checkbox")).toHaveCount(2);
  await expect(week.getByRole("checkbox")).toHaveCount(2);
  await day.getByRole("checkbox", { name: "Complete Journalling" }).click();
  await expect(
    week.getByRole("checkbox", { name: /Reopen Journalling/ }),
  ).toBeChecked();
  await expect(day).toContainText("1/2 done");
  const reading = week.getByRole("checkbox", { name: /Complete Reading/ });
  await expect(reading).not.toBeChecked();
  await reading.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("daybook-week.png") });
  await reading.click();
  await expect(day).toContainText("2/2 done");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(day).toContainText("1/2 done");
  await page.reload();
  await expect(
    day.getByRole("checkbox", { name: "Reopen Journalling" }),
  ).toBeChecked();
  await expect(
    day.getByRole("checkbox", { name: "Complete Reading" }),
  ).not.toBeChecked();
  await week.getByRole("checkbox", { name: /Reopen Journalling/ }).click();
  await expect(day).toContainText("0/2 done");
});

test("wind-down previews adjust with the parent and don't save draft completion times", async ({
  page,
}) => {
  await sample(page);
  await monday(page)
    .getByRole("button", { name: /Open Wind down/ })
    .click();
  const dialog = page.getByRole("dialog");
  const wind = dialog.getByLabel("Start winding down");
  await wind.fill("23:15");
  const draft = dialog.getByRole("group", { name: "Wind-down sessions" });
  await expect(draft).toContainText("20m");
  await expect(draft).toContainText("25m");
  await expect(draft.getByRole("checkbox").first()).toBeDisabled();
  await wind.fill("23:40");
  await expect(draft).toContainText(/25 min.*20 min/);
  await wind.fill("23:35");
  await dialog.getByRole("button", { name: "Save for Mon, Mar 1" }).click();
  await expect(dayList(page)).toContainText("10m");
  await expect(dayList(page)).toContainText("15m");
  await expect(dayList(page)).toContainText("0/2 done");
});

test("a midnight carry shows only its own slices, with a shared completion record", async ({
  page,
}) => {
  await sample(page, 1425, 1485);
  const carry = page.locator('[data-block-id="wind-carry-2027-03-02"]');
  // Very short cells open the full checklist through the parent.
  await expect(monday(page).locator(".nr-cell")).toHaveCount(1);
  await expect(carry.locator(".nr-cell")).toHaveCount(2);
  await dayList(page)
    .getByRole("checkbox", { name: /Journalling/ })
    .click();
  await expect(
    carry.getByRole("button", { name: /Open Wind down/ }),
  ).toHaveAccessibleDescription(/1\/2 done.*Journalling.*Done.*Reading/);
  await carry.getByRole("button", { name: /Open Wind down/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("checkbox", { name: /Journalling/ }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("checkbox", { name: /Reading/ }),
  ).not.toBeChecked();
});

test("phone Daybook keeps separate touch targets and shows the shortfall", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await sample(page, 1420);
  const day = dayList(page);
  await expect(day).toContainText(/25 min.*20 min/);
  await day.getByRole("checkbox", { name: /Journalling/ }).click();
  await expect(day).toContainText("1/2 done");
  await expect(
    day.getByRole("checkbox", { name: /Reading/ }),
  ).not.toBeChecked();
  await page.screenshot({ path: info.outputPath("mobile-daybook.png") });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
