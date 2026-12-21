import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { POST } from "../app/mcp/route";
import { GET as readApi } from "../app/api/desk/route";
import { clockAt } from "../lib/clock";
import type { Proposal } from "../lib/changeTypes";
import { addDays } from "../lib/planner";
import { defaultSchedule } from "../lib/schedule";
import { localFolder } from "../server/access";
import { digest, type Grant } from "../server/mcpAuth";
import { decideChange } from "../server/scheduleChanges";
import { readDesk, updateDesk } from "../server/storage";
import type { readRoutines } from "../server/routineTools";

// Execute the actual MCP route against synthetic files, without a server,
// browser, real token, or access to the user's planner.
const token = "sd_" + "a".repeat(43);
const grant: Grant = {
  id: "fixture",
  name: "Example",
  redirectUri: "http://127.0.0.1:5123/callback",
  resource: "http://127.0.0.1:3238/mcp",
  clientHash: "unshared",
  createdAt: "2027-03-01",
  expiresAt: "2099-03-01",
  changes: true,
  mode: "direct",
  active: {
    accessHash: digest(token),
    until: Date.now() + 600000,
    generation: 1,
  },
};
const tomorrow = addDays(clockAt(new Date()).today, 1);
const yesterday = addDays(tomorrow, -2);
const document = {
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { look: { theme: "timeline" }, categories: [], favorites: [] },
  data: {
    items: [
      {
        id: "PRIVATE_SOURCE",
        title: "PRIVATE_TITLE",
        kind: "event",
        date: tomorrow,
        category: "Calendar",
        start: 720,
        end: 780,
        google: {
          source: "import",
          calendarId: "PRIVATE_CAL",
          eventId: "PRIVATE_EVENT",
        },
      },
    ],
    logs: [{ title: "PRIVATE_LOG" }],
    series: [],
    boundaries: [],
  },
};
const definition = {
  title: "Reading",
  category: "General",
  since: tomorrow,
  period: "weekly",
  count: 1,
  minutes: 30,
  time: "10:00",
  strategy: "front",
  priority: "normal",
  carry: false,
};
const create = { action: "create", routine: definition, plan: true };
type Result = ReturnType<typeof readRoutines>;
type Receipt = Proposal & { version: string; requestId: string };

async function synthetic(run: () => Promise<void>) {
  const dir = test.info().outputPath();
  const { DESK_MODE, DESK_LOCAL_DIR } = process.env;
  try {
    process.env.DESK_MODE = "local";
    process.env.DESK_LOCAL_DIR = dir;
    expect(localFolder()).toBe(dir);
    writeFileSync(
      join(dir, "desk.json"),
      JSON.stringify({ version: "initial", document }),
    );
    writeFileSync(
      join(dir, "connections.json"),
      JSON.stringify({ version: "test", document: [grant] }),
    );
    await run();
  } finally {
    if (DESK_MODE === undefined) delete process.env.DESK_MODE;
    else process.env.DESK_MODE = DESK_MODE;
    if (DESK_LOCAL_DIR === undefined) delete process.env.DESK_LOCAL_DIR;
    else process.env.DESK_LOCAL_DIR = DESK_LOCAL_DIR;
  }
}

function rpc(method: string, params: object) {
  return POST(
    new Request(grant.resource, {
      method: "POST",
      headers: {
        Host: new URL(grant.resource).host,
        Authorization: "Bearer " + token,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
    }),
  );
}

async function call(name: string, args: object, invalid = false) {
  const response = await rpc("tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const { result } = await response.json();
  expect(JSON.stringify(result)).not.toMatch(
    /PRIVATE_|accessHash|clientHash|routineRecords|requestKey|routineKey|routine-[a-f0-9]{8}-/,
  );
  expect(!!result.isError, JSON.stringify(result.content)).toBe(invalid);
  return result.structuredContent;
}
const read = async (date = tomorrow): Promise<Result> =>
  call("get_flexible_routines", { date });
const propose = async (
  requestId: string,
  version: string,
  command: object,
  invalid = false,
): Promise<Receipt> =>
  call("propose_routine_change", { requestId, version, command }, invalid);
const decide = async (
  p: Receipt,
  action: "approve" | "undo" | "dismiss" = "approve",
) => decideChange({ id: p.id, version: p.version, action }, [grant]);
const wind = (result: Result) =>
  result.parents.find((p) => p.parent === "wind-down")!;
const pair = { action: "windDownPair", date: tomorrow };
const changeNight = (start: string, end = "24:00") => ({
  action: "wind_down",
  date: tomorrow,
  start,
  end,
});
const proposeSettings = (
  requestId: string,
  version: string,
  command: object,
  invalid = false,
): Promise<Receipt> =>
  call("propose_schedule_settings", { requestId, version, command }, invalid);

test("settings require scope and approval, show resolved dates and undo cleanly", async () => {
  await synthetic(async () => {
    const date = "2099-01-12";
    const readSettings = () => call("get_schedule_settings", { date });
    const initial = await readSettings();
    expect(initial.version).toBe("initial");
    const invalid = {
      action: "set_timezone",
      mode: "manual",
      timeZone: "UTC-08:00",
    };
    await proposeSettings("invalid", initial.version, invalid, true);
    const change = {
      action: "set_timezone",
      mode: "manual",
      timeZone: "Europe/Paris",
    };
    const suggestion = await proposeSettings("zone", initial.version, change);
    expect(suggestion).toMatchObject({ status: "pending", direct: false });
    expect(await proposeSettings("zone", initial.version, change)).toEqual(
      suggestion,
    );
    expect(await readSettings()).toEqual(initial);
    await expect(
      decideChange(
        { id: suggestion.id, version: suggestion.version, action: "approve" },
        [],
      ),
    ).rejects.toThrow(/permission/);
    await decide(suggestion);
    const updated = await readSettings();
    expect(updated.preferences).toEqual({
      mode: "manual",
      timeZone: "Europe/Paris",
    });
    const undo = await decideChange(
      { id: suggestion.id, version: updated.version, action: "undo" },
      [grant],
    );
    expect(undo.document).toEqual(document);
    const vacation = {
      destination: "Test trip",
      start: date,
      end: "2099-01-13",
      timeZone: "Pacific/Honolulu",
      paused: ["workouts"],
    };
    const trip = await proposeSettings("trip", undo.version, {
      action: "create_vacation",
      vacation,
    });
    await decide(trip);
    const settings = await readSettings();
    const created = settings.vacations.find(
      (v: { destination: string }) => v.destination === vacation.destination,
    );
    expect(created).toMatchObject(vacation);
    expect(settings.vacationId).toBe(created.id);
    for (const name of [
      "get_day",
      "find_open_windows",
      "suggest_day_plan",
      "get_flexible_routines",
    ])
      expect((await call(name, { date })).timeZone).toBe(settings.timeZone);
    const week = await call("get_week_brief", { date });
    expect(
      week.days.find((d: { date: string }) => d.date === date).timeZone,
    ).toBe(settings.timeZone);
    const revised = await proposeSettings("edit-trip", settings.version, {
      action: "edit_vacation",
      id: created.id,
      vacation: { ...vacation, paused: [] },
    });
    await decide(revised);
    expect((await readSettings()).vacations).toContainEqual({
      ...created,
      paused: [],
    });
    const deletion = await proposeSettings(
      "delete-trip",
      (await readSettings()).version,
      { action: "delete_vacation", id: created.id },
    );
    await decide(deletion);
    expect((await readSettings()).vacations).toEqual(initial.vacations);
    writeFileSync(
      join(test.info().outputPath(), "connections.json"),
      JSON.stringify({
        version: "readonly",
        document: [{ ...grant, changes: false, mode: "read" }],
      }),
    );
    const refused = await rpc("tools/call", {
      name: "propose_schedule_settings",
      arguments: {
        requestId: "unauthorized",
        version: (await readSettings()).version,
        command: change,
      },
    });
    expect(refused.status).toBe(403);
  });
});

test("a return leg changes the local clock mid-vacation and keeps notes private", async () => {
  await synthetic(async () => {
    const date = "2099-01-14";
    const schedule = defaultSchedule();
    schedule.vacations.push({
      id: "PRIVATE_ID",
      start: "2099-01-10",
      end: date,
      zone: "Pacific/Honolulu",
      destination: "Trip",
      paused: [],
      notes: "PRIVATE_NOTE",
    });
    await updateDesk(
      { ...document, data: { ...document.data, schedule } },
      "initial",
    );
    const read = (time?: string) =>
      call("get_schedule_settings", { date, time });
    const change = async (action: string, fields: object) =>
      decide(
        await proposeSettings(action, (await read()).version, {
          action,
          ...fields,
        }),
      );
    const travel = { start: date, time: "11:00", timeZone: "America/Toronto" };
    await change("create_travel", { travel });
    expect((await read("10:59")).timeZone).toBe("Pacific/Honolulu");
    const returned = await read("11:00");
    expect(returned.timeZone).toBe(travel.timeZone);
    expect(returned.vacationId).toBe(returned.vacations[0].id);
    const id = returned.travel[0].id;
    await change("edit_travel", { id, travel: { ...travel, time: "16:00" } });
    expect((await read("12:00")).timeZone).toBe("Pacific/Honolulu");
    await change("delete_travel", { id });
    expect((await read()).travel).toEqual([]);
    const { id: vacationId, ...vacation } = returned.vacations[0];
    const updated = await change("edit_vacation", {
      id: vacationId,
      vacation: { ...vacation, destination: "New destination" },
    });
    expect(updated.document).toMatchObject({
      data: {
        schedule: {
          vacations: [
            { notes: "PRIVATE_NOTE", destination: "New destination" },
          ],
        },
      },
    });
  });
});

test("profile and anchored event previews resolve against the same schedule as day reads", async () => {
  await synthetic(async () => {
    const date = "2099-02-02";
    const settings = () => call("get_schedule_settings", { date });
    const profile = {
      name: "Later wake",
      start: date,
      wake: "09:00",
      morningMinutes: 30,
      wind: "22:00",
      bed: "23:00",
      activities: [{ seriesId: "workouts", start: "09:30", end: "10:30" }],
      weekdays: [{ days: [1], wake: "07:00" }],
    };
    const proposeProfile = async <T extends { action: string }>(command: T) =>
      proposeSettings(command.action, (await settings()).version, command);
    const add = await proposeProfile({ action: "create_profile", profile });
    await decide(add);
    const result = await settings();
    const id = result.profileId;
    expect(result.profiles).toContainEqual(
      expect.objectContaining({ ...profile, id }),
    );
    expect((await call("get_day", { date })).items).toContainEqual(
      expect.objectContaining({
        title: "Screen-free morning",
        start: "09:00",
        end: "09:30",
      }),
    );
    const edit = await proposeProfile({
      action: "edit_profile",
      id,
      profile: { ...profile, name: "New name" },
    });
    await decide(edit);
    expect((await settings()).profiles).toContainEqual(
      expect.objectContaining({ id, name: "New name" }),
    );
    const remove = await proposeProfile({ action: "delete_profile", id });
    await decide(remove);
    expect((await settings()).profileId).not.toBe(id);
    const suggestion = await call("apply_schedule_change", {
      version: (await settings()).version,
      requestId: "event",
      change: {
        action: "add",
        date,
        title: "Call",
        kind: "event",
        start: "10:00",
        end: "11:00",
        timeMode: "anchored",
        timeZone: "America/Los_Angeles",
      },
    });
    expect(suggestion).toMatchObject({ direct: false, status: "pending" });
    await decide(suggestion);
    const day = await call("get_day", { date });
    const event = day.items.find(
      (row: { title: string }) => row.title === "Call",
    );
    expect(event).toMatchObject({
      timeMode: "anchored",
      timeZone: "America/Los_Angeles",
      start: "13:00",
      end: "14:00",
      original: { start: "10:00", end: "11:00" },
    });
    expect(suggestion.preview[0].after.start).toBe(event.start);
    const api = (date: string, signed = true) =>
      readApi(
        new Request(new URL("/api/desk?date=" + date, grant.resource), {
          headers: {
            Host: new URL(grant.resource).host,
            "x-current-version": day.version,
            ...(signed && { "x-desk": "1" }),
          },
        }),
      );
    expect((await api(date, false)).status).toBe(403);
    expect((await api("2099-02-30")).status).toBe(400);
    const response = await api(date);
    expect(response.status).toBe(200);
    const { asOf, ...resolved } = await response.json();
    expect({ ...resolved, asOf: day.asOf }).toEqual(day);
    expect(asOf).toBeTruthy();
  });
});

test("routine tools are discoverable with existing scopes and reject read-only writes", async () => {
  await synthetic(async () => {
    writeFileSync(
      join(test.info().outputPath(), "connections.json"),
      JSON.stringify({
        version: "readonly",
        document: [{ ...grant, changes: false, mode: "read" }],
      }),
    );
    const { result } = await (await rpc("tools/list", {})).json();
    for (const name of ["get_flexible_routines", "propose_routine_change"]) {
      const readOnlyHint = name === "get_flexible_routines";
      const scopes = readOnlyHint
        ? ["planner:read"]
        : ["planner:read", "planner:changes"];
      expect(result.tools).toContainEqual(
        expect.objectContaining({
          name,
          annotations: expect.objectContaining({ readOnlyHint }),
          _meta: expect.objectContaining({
            securitySchemes: [{ type: "oauth2", scopes }],
          }),
        }),
      );
    }
    expect((await read()).routines).toEqual([]);
    const refused = await rpc("tools/call", {
      name: "propose_routine_change",
      arguments: { requestId: "example", version: "initial", command: create },
    });
    expect(refused.status).toBe(403);
    expect((await readDesk()).record.history).toBeUndefined();
  });
});

test("nested setup uses protected time once, including on filtered reads and after a move", async () => {
  await synthetic(async () => {
    const capacity = async () => {
      const { windows, committedMinutes, reservedMinutes, unclaimedMinutes } =
        await call("find_open_windows", { date: tomorrow });
      return { windows, committedMinutes, reservedMinutes, unclaimedMinutes };
    };
    const before = await capacity();
    expect(wind(await read())).toMatchObject({
      remainingMinutes: 60,
      children: [],
    });
    const suggestion = await propose("pair", "initial", pair);
    expect(suggestion).toMatchObject({ direct: false, status: "pending" });
    expect(suggestion.preview.map((p) => p.after?.title)).toEqual([
      "Journalling",
      "Reading",
      "Wind down",
    ]);
    expect((await read()).routines).toHaveLength(0);
    await decide(suggestion);
    expect(await capacity()).toEqual(before);
    const added = await read();
    const { children } = wind(added);
    expect(children).toMatchObject([
      {
        title: "Journalling",
        start: "23:00",
        end: "23:30",
        status: "scheduled",
      },
      { title: "Reading", start: "23:30", end: "24:00", status: "scheduled" },
    ]);
    const reading = added.routines.find(
      (r) => r.definition.title === "Reading",
    )!;
    const one: Result = await call("get_flexible_routines", {
      date: tomorrow,
      routineId: reading.id,
    });
    expect(one.routines).toHaveLength(1);
    expect(one.routines[0].definition.placement).toEqual({
      mode: "nested",
      parent: "wind-down",
      order: 2,
    });
    expect(one.routines[0].occurrences[0]).toMatchObject({
      id: children[1].id,
      nested: { start: "23:30", end: "24:00", remainingMinutes: 0 },
    });
    const move = {
      action: "move",
      id: children[1].id,
      date: tomorrow,
      toDate: tomorrow,
    };
    await propose(
      "busy",
      added.version,
      { ...move, start: "12:15", end: "12:45" },
      true,
    );
    await propose(
      "parent",
      added.version,
      { ...move, start: "23:15", end: "23:45" },
      true,
    );
    await decide(
      await propose("outside", added.version, {
        ...move,
        start: "10:15",
        end: "10:45",
      }),
    );
    expect((await capacity()).unclaimedMinutes).toBe(
      before.unclaimedMinutes - 30,
    );
    const detached = await read();
    expect(wind(detached).remainingMinutes).toBe(30);
    await decide(
      await propose("return", detached.version, {
        action: "unschedule",
        id: move.id,
        date: tomorrow,
      }),
    );
    expect(wind(await read()).children).toEqual(children);
    expect(await capacity()).toEqual(before);
  });
});

test("a one-night change reviews compressed slots, protects sleep and restores the original rules on undo", async () => {
  await synthetic(async () => {
    const setup = await decide(await propose("pair", "initial", pair));
    await propose(
      "past",
      setup.version,
      { ...changeNight("22:00"), date: yesterday },
      true,
    );
    await propose("overlap", setup.version, changeNight("12:15"), true);
    await propose("sleep", setup.version, changeNight("23:45", "00:45"), true);
    const earlier = await propose(
      "early",
      setup.version,
      changeNight("22:00", "23:00"),
    );
    expect(earlier.preview[0].after?.details?.join(" ")).toContain("10:30 PM");
    const applied = await decide(earlier);
    expect(wind(await read()).children).toMatchObject([
      { start: "22:00" },
      { start: "22:30" },
    ]);
    expect(wind(await read(addDays(tomorrow, 1))).start).toBe("23:00");
    const undo = await decide({ ...earlier, version: applied.version }, "undo");
    expect(undo.document).toEqual(setup.document);
    await decide(await propose("short", undo.version, changeNight("23:15")));
    const short = await read();
    expect(wind(short).children).toMatchObject([
      { start: "23:15", end: "23:35" },
      { start: "23:35", end: "24:00" },
    ]);
    const insufficient = await propose(
      "shortfall",
      short.version,
      changeNight("23:40"),
    );
    expect(insufficient.reasons.join(" ")).toMatch(/minimum/i);
    await decide(insufficient);
    const limited = await read();
    expect(wind(limited).issue).toBeTruthy();
    expect(wind(limited).children.every((c) => c.start === null)).toBe(true);
    expect(
      limited.routines.every((r) => r.progress?.unallocatedMinutes === 0),
    ).toBe(true);
    const overnight = await propose("overnight", limited.version, {
      ...changeNight("23:45", "00:45"),
      allowLessSleep: true,
    });
    expect(overnight.reasons.join(" ")).toMatch(/reduces sleep/);
    await decide(overnight);
    const night = wind(await read());
    const next = addDays(tomorrow, 1);
    expect(night.children).toMatchObject([
      { start: "23:45", end: "00:15", startDate: tomorrow, endDate: next },
      { start: "00:15", end: "00:45", startDate: next, endDate: next },
    ]);
    const day = await call("get_day", { date: next });
    expect(JSON.stringify(day.items)).toContain(night.children[1].id);
  });
});

test("night changes check the following date and undo restores exceptions, weekday defaults and saved blocks", async () => {
  await synthetic(async () => {
    const next = addDays(tomorrow, 1);
    const original = {
      ...document,
      data: {
        ...document.data,
        boundaries: [
          {
            date: tomorrow,
            wind: 1350,
            bed: 1410,
            weekdays: [0, 1, 2, 3, 4, 5, 6],
          },
          { date: tomorrow, wake: 405, wind: 1470, bed: 1530, nextWake: 465 },
        ],
        items: [
          ...document.data.items,
          {
            ...document.data.items[0],
            date: next,
            id: "PRIVATE_NEXT",
            start: 10,
            end: 20,
          },
          {
            id: "wind-carry-" + next,
            date: next,
            kind: "routine",
            title: "Wind down",
            category: "Routine",
            start: 30,
            end: 90,
          },
        ],
      },
    };
    const version = await updateDesk(original, "initial");
    await propose("nextBusy", version!, changeNight("23:45", "00:45"), true);
    const request = await propose(
      "change",
      version!,
      changeNight("00:20", "01:20"),
    );
    const applied = await decide(request);
    expect(wind(await read())).toMatchObject({
      start: "00:20",
      end: "01:20",
      startDate: next,
      endDate: next,
    });
    const following = await read(next);
    expect(wind(following)).toMatchObject({ start: "22:30", end: "23:30" });
    expect(
      following.parents.find((p) => p.parent === "screen-free-morning")?.start,
    ).toBe("07:45");
    expect((await call("get_day", { date: next })).items).toContainEqual(
      expect.objectContaining({
        kind: "routine",
        start: "00:20",
        end: "01:20",
      }),
    );
    const restored = await decide(
      { ...request, version: applied.version },
      "undo",
    );
    expect(restored.document).toEqual(original);
  });
});

test("nested results share one review, preserve independent history, and undo together", async () => {
  await synthetic(async () => {
    const today = addDays(yesterday, 1);
    const setup = await decide(
      await propose("pair", "initial", { ...pair, date: today }),
    );
    const [journal, reading] = wind(await read(today)).children;
    const done = { id: journal.id, status: "completed" };
    const report = {
      action: "report",
      date: today,
      results: [done, { id: reading.id, status: "missed" }],
    };
    await propose(
      "duplicate",
      setup.version,
      { ...report, results: [done, done] },
      true,
    );
    const suggestion = await propose("report", setup.version, report);
    expect(suggestion.status).toBe("pending");
    expect(wind(await read(today)).children[0].status).not.toBe("completed");
    const applied = await decide(suggestion);
    expect(wind(await read(today)).children).toMatchObject([
      { id: journal.id, status: "completed", completedOn: today },
      { id: reading.id, status: "missed" },
    ]);
    expect(
      wind(await read()).children.every((row) => row.status === "scheduled"),
    ).toBe(true);
    const undo = await decide(
      { ...suggestion, version: applied.version },
      "undo",
    );
    expect(undo.document).toEqual(setup.document);
    // A miss must not shift a completed sibling into the vacated slot.
    await decide(
      await propose("reverse", undo.version, {
        ...report,
        results: [
          { id: journal.id, status: "missed" },
          { id: reading.id, status: "completed" },
        ],
      }),
    );
    expect(wind(await read(today)).children[1]).toMatchObject({
      status: "completed",
      start: "23:30",
    });
  });
});

test("custom nested definitions support either parent and historical completion", async () => {
  await synthetic(async () => {
    const placement = {
      mode: "nested",
      parent: "screen-free-morning",
      order: 1,
    };
    const routine = {
      ...definition,
      time: undefined,
      period: "daily",
      since: yesterday,
      placement,
    };
    await propose(
      "invalid",
      "initial",
      {
        action: "create",
        routine: {
          ...routine,
          placement: { ...placement, order: 0 },
        },
      },
      true,
    );
    await decide(
      await propose("morning", "initial", { action: "create", routine }),
    );
    const past = await read(yesterday);
    const session = past.routines[0].occurrences[0];
    expect(session).toMatchObject({
      status: "expired",
      nested: { start: "07:00", end: "07:30" },
    });
    await decide(
      await propose("log", past.version, {
        action: "complete",
        id: session.id,
        date: yesterday,
      }),
    );
    const current = await read();
    expect(current.routines[0]).toMatchObject({
      historySummary: { required: 1, completed: 1, completionPercent: 100 },
      carriedCount: 0,
    });
    const edit = await propose("evening", current.version, {
      action: "edit",
      routineId: current.routines[0].id,
      routine: { ...routine, placement: { ...placement, parent: "wind-down" } },
    });
    await decide(edit);
    expect(wind(await read()).children[0].start).toBe("23:00");
    expect((await read(yesterday)).routines[0].occurrences[0]).toMatchObject({
      id: session.id,
      status: "completed",
      nested: { start: "07:00" },
    });
  });
});

test("routine access stays scoped, proposals retry safely and undo restores rules plus blocks", async () => {
  await synthetic(async () => {
    await call("get_flexible_routines", { historyDays: 91 }, true);
    await propose("unsafe", "initial", { ...create, direct: true }, true);
    await propose(
      "unsafe",
      "initial",
      { ...create, routine: { ...definition, count: 0 } },
      true,
    );
    await propose(
      "unsafe",
      "initial",
      {
        ...create,
        routine: { ...definition, subtypes: [{ name: "A", count: 2 }] },
      },
      true,
    );
    const p = await propose("add", "initial", create);
    expect(p).toMatchObject({ direct: false, status: "pending" });
    expect(p.preview[0].after?.details).toContain("1 × 30m · weekly");
    expect(p.preview[1].after?.start).toBe("10:00");
    expect((await read()).routines).toEqual([]);
    expect((await propose("add", "initial", create)).id).toBe(p.id);
    await propose("add", "initial", { ...create, plan: false }, true);
    await expect(
      decideChange({ id: p.id, version: p.version, action: "approve" }, []),
    ).rejects.toThrow(/permission/);
    const applied = await decide(p);
    const current = await read();
    expect(current.routines[0].progress).toMatchObject({
      required: 1,
      completed: 0,
      scheduled: 1,
      unallocatedMinutes: 0,
    });
    const row = current.routines[0].occurrences[0];
    await call(
      "apply_schedule_change",
      {
        version: current.version,
        requestId: "bypass",
        change: { action: "delete", date: row.block!.date, id: row.block!.id },
      },
      true,
    );
    await propose(
      "conflict",
      current.version,
      {
        action: "move",
        date: tomorrow,
        id: row.id,
        toDate: tomorrow,
        start: "12:15",
        end: "12:45",
      },
      true,
    );
    const retry = await propose("add", "initial", create);
    expect(retry).toMatchObject({
      id: p.id,
      version: applied.version,
      status: "applied",
      canUndo: true,
    });
    const restored = await decide(retry, "undo");
    expect(restored.document).toEqual(document);
    expect(
      (await call("get_schedule_change", { requestId: "add" })).status,
    ).toBe("undone");
  });
});

test("future edits replace the pending definition and undo restores its original blocks", async () => {
  await synthetic(async () => {
    const since = addDays(tomorrow, 35);
    const routine = { ...definition, since };
    await decide(await propose("new", "initial", { ...create, routine }));
    const before = await read(since);
    const current = before.routines[0];
    const change = await propose("update", before.version, {
      action: "edit",
      routineId: current.id,
      routine: { ...current.definition, title: "Study", minutes: 45 },
    });
    expect(change.preview[0].before).toMatchObject({
      id: current.id,
      date: since,
    });
    expect(change.preview[0].after).toMatchObject({
      title: "Study",
      date: since,
    });
    expect(change.preview[1].before?.id).toBe(current.occurrences[0].block?.id);
    expect(change.preview[1].after).toBeNull();
    const applied = await decide(change);
    const updated = await read(since);
    expect(updated.routines).toHaveLength(1);
    expect(updated.routines[0].id).toBe(change.preview[0].after?.id);
    expect(updated.routines[0].progress?.outstanding).toBe(1);
    await decide({ ...change, version: applied.version }, "undo");
    expect((await read(since)).routines).toEqual(before.routines);
  });
});

test("a miss and replanning are atomic, historical completion is separate, and new rules stale pending decisions", async () => {
  await synthetic(async () => {
    const routine = {
      ...definition,
      title: "Journal",
      since: yesterday,
      period: "daily",
      carry: true,
    };
    await decide(
      await propose("journal", "initial", { action: "create", routine }),
    );
    const d = await read(yesterday);
    const id = d.routines[0].occurrences[0].id;
    const complete = await propose("write", d.version, {
      action: "complete",
      id,
      date: yesterday,
    });
    await decide(complete);
    expect((await read(yesterday)).routines[0].occurrences[0]).toMatchObject({
      status: "completed",
      first: yesterday,
      completedOn: addDays(yesterday, 1),
    });
    const current = await read();
    expect(current.routines[0].history[0]).toMatchObject({
      first: yesterday,
      required: 1,
      completed: 1,
    });
    const next = current.routines[0].occurrences[0];
    const p = await propose("miss", current.version, {
      action: "miss",
      rebalance: true,
      id: next.id,
      date: tomorrow,
    });
    expect(p.status).toBe("pending");
    expect((await read()).routines[0].progress?.missed).toBe(0);
    const approved = await decide(p);
    expect((await read()).routines[0].progress).toMatchObject({
      missed: 1,
      scheduled: 1,
      completed: 0,
    });
    const undo = await decide({ ...p, version: approved.version }, "undo");
    expect((await read()).routines[0].progress).toMatchObject({
      missed: 0,
      scheduled: 0,
      completed: 0,
    });
    const edit = await propose("edit", undo.version, {
      action: "edit",
      routineId: current.routines[0].id,
      routine: { ...routine, minutes: 40 },
    });
    expect(edit.preview[0].after?.details).toContain("1 × 40m · daily");
    const doc = (await readDesk()).record.document as {
      data: { routines: object[] };
    };
    doc.data.routines[0] = { ...doc.data.routines[0], minutes: 20 };
    const version = await updateDesk(doc, edit.version);
    expect(
      (await call("get_schedule_change", { requestId: "edit" })).status,
    ).toBe("stale");
    await expect(decide({ ...edit, version: version! })).rejects.toThrow(
      /changed/,
    );
  });
});
