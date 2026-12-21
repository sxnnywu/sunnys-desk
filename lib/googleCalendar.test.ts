import test from "node:test";
import {
  calendarItems,
  mirrorPlan,
  publishChanges,
} from "./googleCalendarSync.ts";
import type { Series } from "./recurrence.ts";
import assert from "node:assert/strict";
import { addDays, capacity, type Item } from "./planner.ts";
import { anchorItem, defaultSchedule, projectItem } from "./schedule.ts";
import {
  block,
  calendarPayload,
  compareLink,
  importPreview,
  instantAt,
  isDestination,
  marker,
  publishId,
  remoteBlock,
  setLink,
  windowFor,
  type GoogleEvent,
} from "./googleCalendar.ts";
import {
  authorizeCalendar,
  CalendarClient,
  CalendarError,
  type TokenAPI,
} from "./googleCalendarClient.ts";

const item: Item = {
  id: "demo-item",
  date: "2027-03-01",
  title: "Presentation",
  category: "Work",
  kind: "task",
  start: 600,
  end: 660,
};
const base = block(item, [item])!;
const state = { destination: "studio" };
const link = { itemId: item.id, eventId: "linked", base };
const event: GoogleEvent = {
  id: "linked",
  etag: '"v1"',
  summary: item.title,
  start: { dateTime: "2027-03-01T15:00:00Z" },
  end: { dateTime: "2027-03-01T16:00:00Z" },
  extendedProperties: { private: { deskBlock: "linked" } },
};
const incoming = {
  ...event,
  id: "class",
  iCalUID: "session@example.test",
  extendedProperties: undefined,
};
const range = windowFor(item.date);
const snapshot = (items: Item[], events: GoogleEvent[]) =>
  importPreview(items, [{ calendarId: "studio", events }], range);

test("timed imports preserve one source event across a viewing date change while all-day dates stay local", () => {
  const eastern = defaultSchedule("America/Toronto");
  const pacific = defaultSchedule("America/Los_Angeles");
  const events = [
    {
      id: "midnight",
      start: { dateTime: "2027-03-01T23:30:00", timeZone: pacific.zone },
      end: { dateTime: "2027-03-02T01:00:00", timeZone: pacific.zone },
    },
    { id: "day", start: { date: item.date }, end: { date: "2027-03-02" } },
  ];
  const feeds = [{ calendarId: "work", events }];
  const first = importPreview([], feeds, range, [], pacific);
  const [late, day] = first.items;
  assert.equal(first.items.length, 2);
  assert.equal(late.timing?.instant, "2027-03-02T07:30:00.000Z");
  assert.equal(late.timing?.zone, pacific.zone);
  assert.deepEqual([late.date, late.start, late.end], [item.date, 1410, 1500]);
  assert.equal(day.timing, undefined);
  const shown = projectItem(late, eastern);
  assert.deepEqual(
    [shown.date, shown.start, shown.end],
    ["2027-03-02", 150, 240],
  );
  const next = importPreview(first.items, feeds, range, [], eastern);
  assert.deepEqual(next.items, first.items);
  assert.equal(
    next.added.length + next.changed.length + next.removed.length,
    0,
  );
});

test("an imported 25-hour fall-back day keeps all elapsed minutes without oversized records", () => {
  const zone = "America/Toronto";
  const events = [
    {
      id: "fall",
      start: { dateTime: "2027-11-07T00:00:00", timeZone: zone },
      end: { dateTime: "2027-11-08T00:00:00", timeZone: zone },
    },
  ];
  const imports = importPreview(
    [],
    [{ calendarId: "work", events }],
    windowFor("2027-11-07"),
    [],
    defaultSchedule(zone),
  );
  const lengths = imports.items.map(
    (i) =>
      (Date.parse(i.timing!.endInstant!) - Date.parse(i.timing!.instant!)) /
      60000,
  );
  assert.ok(lengths.every((n) => n > 0 && n <= 1440));
  assert.equal(
    lengths.reduce((sum, n) => sum + n, 0),
    1500,
  );
});

test("travel shifts floating Google copies while anchored events and true flight instants stay linked", () => {
  const pacific = defaultSchedule("America/Los_Angeles");
  const eastern = defaultSchedule("America/Toronto");
  const shifted = mirrorPlan(
    [item],
    { ...state, links: [link] },
    item.date,
    [item],
    [event],
    pacific,
  );
  assert.equal(shifted.outgoing.length, 1);
  const historical = mirrorPlan(
    [item],
    { ...state, links: [link] },
    "2027-03-02",
    [item],
    [event],
    pacific,
  );
  assert.equal(historical.outgoing.length, 0);
  assert.equal(historical.review.length, 0);
  const published = calendarPayload(shifted.outgoing[0].data);
  assert.deepEqual(published.start, {
    dateTime: "2027-03-01T18:00:00.000Z",
    timeZone: pacific.zone,
  });
  const flight = anchorItem({
    ...item,
    kind: "event",
    start: 1380,
    end: 1740,
    timing: { zone: pacific.zone, endZone: eastern.zone },
  });
  const visible = projectItem(flight, eastern);
  const copy = block(visible, [visible], false, eastern)!;
  const payload = calendarPayload(copy);
  assert.deepEqual(payload.start, {
    dateTime: "2027-03-02T07:00:00.000Z",
    timeZone: pacific.zone,
  });
  assert.deepEqual(payload.end, {
    dateTime: "2027-03-02T10:00:00.000Z",
    timeZone: eastern.zone,
  });
  const saved = { ...link, base: copy };
  const synced = compareLink(
    saved,
    [flight],
    [{ ...event, ...payload }],
    false,
    pacific,
  );
  assert.equal(synced.status, "In sync");
  const revised = compareLink(
    saved,
    [visible],
    [{ ...event, ...payload, end: { dateTime: "2027-03-02T10:30:00Z" } }],
    false,
    eastern,
  );
  assert.equal(revised.status, "Changed in Google");
  const [updated] = setLink(
    [flight],
    state,
    item.id,
    saved,
    revised.google!,
  ).items;
  assert.equal(updated.timing?.endInstant, "2027-03-02T10:30:00.000Z");
  assert.deepEqual(
    [updated.date, updated.start, updated.end],
    [item.date, 1380, 1770],
  );
  assert.throws(
    () => instantAt("2027-11-07", 90, pacific.zone),
    /clock change/,
  );
  assert.equal(
    instantAt("2027-11-07", 90, "Pacific/Honolulu"),
    "2027-11-07T11:30:00.000Z",
  );
});

test("busy Google events use Toronto time and duplicate invitations count once", () => {
  const calendars = [
    {
      calendarId: "work",
      events: [
        incoming,
        {
          ...incoming,
          id: "declined",
          iCalUID: "declined",
          attendees: [{ self: true, responseStatus: "declined" }],
        },
        {
          ...incoming,
          id: "free",
          iCalUID: "free",
          transparency: "transparent",
        },
        event,
      ],
    },
    { calendarId: "personal", events: [{ ...incoming, id: "sameGuest" }] },
  ];
  const first = importPreview([], calendars, range);
  assert.equal(first.items.length, 1);
  const [added] = first.items;
  assert.deepEqual(
    [added.date, added.start, added.end, added.kind, added.google?.source],
    [item.date, 600, 660, "event", "import"],
  );
  const clock = { today: item.date, now: 600 };
  assert.equal(capacity(first.items, item.date, clock).committed, 60);
  const next = importPreview(first.items, calendars, range);
  assert.deepEqual(next.items, first.items);
  assert.equal(
    next.added.length + next.changed.length + next.removed.length,
    0,
  );
});

test("all-day end is exclusive, overnight times split and series exceptions replace previous copies", () => {
  const days = snapshot(
    [],
    [
      {
        id: "trip",
        summary: "Trip",
        start: { date: "2027-02-27" },
        end: { date: "2027-03-01" },
      },
    ],
  );
  assert.deepEqual(
    days.added.map((i) => [i.date, i.start, i.end]),
    [
      ["2027-02-27", 0, 1440],
      ["2027-02-28", 0, 1440],
    ],
  );
  const after = snapshot(days.items, [
    {
      id: "overnight",
      start: { dateTime: "2027-03-01T23:00:00-05:00" },
      end: { dateTime: "2027-03-02T06:00:00+00:00" },
    },
  ]);
  assert.equal(after.removed.length, 2);
  assert.deepEqual(
    after.added.map((i) => [i.date, i.start, i.end]),
    [
      ["2027-03-01", 1380, 1440],
      ["2027-03-02", 0, 60],
    ],
  );
  const changed = {
    ...incoming,
    recurringEventId: "series1",
    start: { dateTime: "2027-03-01T15:30:00Z" },
  };
  const other = {
    ...incoming,
    id: "following",
    recurringEventId: "series1",
    start: { dateTime: "2027-03-08T15:00:00Z" },
    end: { dateTime: "2027-03-08T16:00:00Z" },
  };
  const prior = snapshot([item], [incoming, other]);
  const refresh = snapshot(prior.items, [
    changed,
    { ...other, status: "cancelled" },
  ]);
  assert.equal(refresh.changed[0].start, 630);
  assert.equal(refresh.changed[0].id, prior.added[0].id);
  assert.equal(refresh.removed.length, 1);
  assert.equal(refresh.items[0], item);
});

test("publishing rejects ambiguous wall times and uses DST-correct offsets for normal times", () => {
  assert.equal(instantAt("2027-03-01", 600), "2027-03-01T15:00:00.000Z");
  assert.equal(instantAt("2027-06-01", 600), "2027-06-01T14:00:00.000Z");
  assert.throws(() => instantAt("2027-03-14", 150));
  assert.throws(() => instantAt("2027-11-07", 90));
  assert.equal(
    instantAt("2027-03-14", 1440),
    instantAt(addDays("2027-03-14", 1), 0),
  );
  const tillMidnight = { ...base, end: 1440 };
  assert.deepEqual(
    remoteBlock({ ...event, ...calendarPayload(tillMidnight) }),
    tillMidnight,
  );
  assert.equal(block({ ...item, end: null }, [item]), null);
  assert.deepEqual(block({ ...item, seriesId: "repeats" }, [item]), base);
  assert.equal(
    block({ ...item, end: null }, [{ ...item, id: "after", start: 660 }])?.end,
    660,
  );
});

test("a start-only Google marker stays free, then expands into the same event when an end becomes known", () => {
  const open = { ...item, end: null };
  const prefs = { ...state, openAsFree: true };
  const plan = mirrorPlan([open], prefs, item.date, [open], []);
  const point = plan.outgoing[0].data;
  assert.equal(point.end, point.start + 1);
  assert.equal(calendarPayload(point).transparency, "transparent");
  const google = { ...event, ...calendarPayload(point) };
  assert.deepEqual(remoteBlock(google), point);
  const pair = { ...link, base: point };
  const saved = setLink([open], prefs, item.id, pair, point);
  assert.equal(saved.items[0].end, null);
  assert.equal(compareLink(pair, [open], [google], true).status, "In sync");
  const next = { ...item, id: "later", start: 690, end: 720 };
  const update = mirrorPlan(
    [open, next],
    saved.calendar,
    item.date,
    [open, next],
    [google],
  );
  const edit = update.outgoing.find((i) => i.itemId === item.id)!;
  assert.equal(edit.previous?.event.id, google.id);
  assert.equal(edit.data.end, 690);
  assert.equal(calendarPayload(edit.data).transparency, "opaque");
  const late = block({ ...open, start: 1439 }, [], true)!;
  assert.deepEqual(remoteBlock({ ...event, ...calendarPayload(late) }), late);
});

test("two-way comparison distinguishes conflicts, deletion, and Google events with guests", async () => {
  const local = { ...item, title: "New name" };
  const edited = { ...event, summary: "Google name" };
  const status = (i: Item[], events: GoogleEvent[]) =>
    compareLink(link, i, events).status;
  assert.equal(status([item], [event]), "In sync");
  assert.equal(status([local], [event]), "Changed in Desk");
  assert.equal(status([item], [edited]), "Changed in Google");
  assert.equal(status([local], [edited]), "Both changed");
  assert.equal(status([local], []), "Removed from Google");
  assert.equal(status([], [edited]), "Removed from Desk");
  assert.equal(
    status([local], [{ ...event, attendees: [{}] }]),
    "Protected in Google",
  );
  const google = remoteBlock(edited)!;
  const a = setLink([item], state, item.id, { ...link, base: google }, google);
  assert.equal(a.items[0].title, "Google name");
  assert.equal(a.items[0].google?.source, "published");
  assert.equal(item.title, "Presentation");
  const b = setLink(a.items, a.calendar, item.id);
  assert.equal(b.items[0].google, undefined);
  assert.notEqual(
    await publishId(a.calendar, item.id),
    await publishId(b.calendar, item.id),
  );
});

const conn = (write = true) =>
  new CalendarClient(
    "owner@example.test",
    "fictional",
    Date.now() + 60000,
    write,
  );
const destination = {
  id: state.destination,
  description: marker,
  summary: "Sunny’s Desk",
  accessRole: "owner",
};

test("an overnight flight publishes once, stays out of imports and updates the same Google event", async (t) => {
  const flight: Item = {
    ...item,
    kind: "event",
    title: "Flight",
    start: 1380,
    end: 1560,
  };
  const calls: string[] = [];
  let copy: GoogleEvent = { id: "" };
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("calendarList"))
      return Response.json({ items: [destination] });
    calls.push(opts.method!);
    if (opts.method === "PATCH")
      assert.ok(url.endsWith("/events/" + copy.id + "?sendUpdates=none"));
    copy = {
      ...copy,
      ...JSON.parse(opts.body as string),
      etag: '"v' + calls.length + '"',
    };
    return Response.json(copy);
  });
  const client = conn();
  const data = block(flight, [flight])!;
  const { link } = await client.publishBlock(state, flight.id, data);
  assert.equal(copy.start?.dateTime, "2027-03-02T04:00:00.000Z");
  assert.equal(copy.end?.dateTime, "2027-03-02T07:00:00.000Z");
  assert.equal(compareLink(link, [flight], [copy]).status, "In sync");
  assert.deepEqual(snapshot([flight], [copy]).items, [flight]);

  const changed = [{ ...flight, end: 1590 }];
  const linked = { ...state, links: [link] };
  const plan = mirrorPlan(changed, linked, flight.date, changed, [copy]);
  const result = await publishChanges(
    client,
    linked,
    changed,
    plan,
    () => true,
  );
  assert.ifError(result.failure);
  assert.deepEqual(calls, ["POST", "PATCH"]);
  assert.equal(copy.end?.dateTime, "2027-03-02T07:30:00.000Z");
  assert.equal(result.calendar.links.length, 1);
  assert.equal(result.calendar.links[0].base.end, 1590);
  assert.equal(
    compareLink(result.calendar.links[0], changed, [copy]).status,
    "In sync",
  );
});

test("a linked event can end the next morning but cannot span multiple days", () => {
  const trip = { ...base, date: "2027-03-13", start: 1380, end: 1650 };
  const copy = { ...event, ...calendarPayload(trip) };
  assert.equal(copy.end.dateTime, "2027-03-14T07:30:00.000Z");
  assert.deepEqual(remoteBlock(copy), trip);
  assert.throws(() => calendarPayload({ ...trip, end: 1560 }), /clock change/);
  for (const end of [trip.start + 1440, 2880])
    assert.equal(
      remoteBlock({ ...copy, ...calendarPayload({ ...trip, end }) }),
      null,
    );
});

test("bounded import reads every page with expanded recurrences and no guest email fields", async (t) => {
  const urls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    urls.push(new URL(url));
    assert.equal(opts.method, "GET");
    return Response.json(
      urls.length === 1
        ? { nextPageToken: "more", items: [incoming] }
        : { items: [event] },
    );
  });
  const rows = await conn(false).pull("cal@example.test", range);
  assert.equal(rows.length, 2);
  assert.equal(urls[1].searchParams.get("pageToken"), "more");
  assert.equal(urls[0].searchParams.get("singleEvents"), "true");
  assert.ok(!urls[0].searchParams.get("fields")!.includes("email"));
  assert.ok(
    urls[0].searchParams.get("timeMin") && urls[0].searchParams.get("timeMax"),
  );
});

test("published copies contain only permitted fields and can retry a lost response", async (t) => {
  const id = await publishId(state, item.id);
  assert.match(id, /^[a-v0-9]{5,1024}$/);
  assert.equal(isDestination({ ...destination, primary: true }), false);
  let posted = false;
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("calendarList"))
      return Response.json({ items: [destination] });
    if (opts.method === "POST") {
      const body = JSON.parse(opts.body as string);
      assert.deepEqual(Object.keys(body).sort(), [
        "end",
        "extendedProperties",
        "id",
        "start",
        "summary",
        "transparency",
        "visibility",
      ]);
      assert.equal(body.id, id);
      assert.equal(body.visibility, "private");
      assert.equal(body.transparency, "opaque");
      assert.ok(url.endsWith("/studio/events?sendUpdates=none"));
      posted = true;
      return Response.json({}, { status: 409 });
    }
    assert.ok(url.endsWith("/events/" + id));
    return Response.json({
      ...event,
      id,
      extendedProperties: { private: { deskBlock: id } },
    });
  });
  const result = await conn().publishBlock(state, item.id, base);
  assert.ok(posted);
  assert.equal(result.link.eventId, id);
  await assert.rejects(
    conn(false).publishBlock(state, item.id, base),
    CalendarError,
  );
});

test("wrong destinations, invited events and stale ETags fail without overwriting", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("calendarList"))
      return Response.json({ items: [destination] });
    calls.push(opts.method!);
    assert.equal(
      (opts.headers as Record<string, string>)["If-Match"],
      event.etag,
    );
    return Response.json({}, { status: 412 });
  });
  await assert.rejects(
    conn().revise({ destination: "primary" }, link, event, base),
    RangeError,
  );
  await assert.rejects(
    conn().revise(state, link, { ...event, attendees: [{}] }, base),
    RangeError,
  );
  await assert.rejects(conn().revise(state, link, event, base), /changed/);
  await assert.rejects(conn().revise(state, link, event, null), /changed/);
  assert.deepEqual(calls, ["PATCH", "DELETE"]);
});

test("the web client requires matching Google identity and scopes before loading calendars", async (t) => {
  const config = { clientId: "sample", owner: "owner@example.test" };
  const api: TokenAPI = {
    initTokenClient(options) {
      assert.equal(options.include_granted_scopes, false);
      return {
        requestAccessToken: () =>
          options.callback({ access_token: "fictional", expires_in: 3600 }),
      };
    },
    hasGrantedAllScopes: () => true,
  };
  let checks = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
    checks++;
    return Response.json({
      email_verified: true,
      email: checks === 1 ? "another@example.test" : config.owner,
    });
  });
  await assert.rejects(
    authorizeCalendar(
      { ...api, hasGrantedAllScopes: () => false },
      config,
      false,
    ),
    RangeError,
  );
  assert.equal(checks, 0);
  await assert.rejects(authorizeCalendar(api, config, false), /account/);
  const client = await authorizeCalendar(api, config, false);
  assert.equal(client.publish, false);
  const outgoing = await authorizeCalendar(
    {
      ...api,
      initTokenClient(options) {
        assert.doesNotMatch(options.scope, /calendar\.events/);
        assert.match(options.scope, /calendar\.app\.created/);
        return api.initTokenClient(options);
      },
    },
    config,
    true,
  );
  await assert.rejects(outgoing.pull("other", range), CalendarError);
  assert.doesNotMatch(JSON.stringify(client), /fictional/);
});

test("sync all expands eight weeks of repeats, auto ends and distant one-offs while excluding protected time and imports", () => {
  const series: Series = {
    id: "s",
    template: {
      ...item,
      id: "one",
      seriesId: "s",
      occurrence: item.date,
      title: "Weekly seminar",
    },
    rule: { frequency: "weekly", days: [0], interval: 1, missed: "expire" },
    skipped: ["2027-03-08"],
    anchor: item.date,
  };
  const explicit: Item[] = [
    { ...item, id: "last", start: 1070, end: null },
    { ...item, id: "start", start: 540, end: null },
    { ...item, id: "flight", date: "2028-12-01" },
    { ...item, id: "morning", kind: "routine", start: 420, end: 480 },
    { ...item, id: "backlog", start: null, end: null },
    { ...item, id: "unlinked" },
    { ...item, id: "old", date: "2024-10-09" },
    {
      ...item,
      id: "import",
      google: { source: "import", calendarId: "primary", eventId: "123" },
    },
  ];
  const prefs = { excluded: ["unlinked"] };
  const items = calendarItems(explicit, [series], item.date, prefs);
  const plan = mirrorPlan(items, prefs, item.date, explicit, []);
  assert.deepEqual(
    plan.missing.map((i) => i.id),
    ["last"],
  );
  assert.equal(plan.outgoing.length, 9);
  assert.equal(plan.outgoing.find((l) => l.itemId === "start")?.data.end, 600);
  assert.equal(plan.outgoing.at(-1)?.itemId, "flight");
  assert.equal(
    plan.outgoing.filter((l) => l.data.title === "Weekly seminar").length,
    7,
  );
  assert.ok(!plan.outgoing.some((l) => l.data.date === "2027-03-08"));
});

test("batch export only follows edited Desk blocks when Google has not changed", () => {
  const local = { ...item, title: "Renamed" };
  const stateWithLink = { ...state, links: [link] };
  const changed = mirrorPlan(
    [local],
    stateWithLink,
    item.date,
    [local],
    [event],
  );
  assert.equal(changed.outgoing[0].previous?.link.eventId, link.eventId);
  for (const [items, events] of [
    [[local], [{ ...event, summary: "Another change" }]],
    [[], [event]],
    [[item], []],
    [[local], [{ ...event, attendees: [{}] }]],
  ] as [Item[], GoogleEvent[]][]) {
    const hold = mirrorPlan(items, stateWithLink, item.date, items, events);
    assert.equal(hold.outgoing.length, 0);
    assert.equal(hold.review.length, 1);
  }
});

test("batch export keeps successful links and recovers a failed second write without duplicating the calendar", async (t) => {
  let creates = 0;
  const copies: GoogleEvent[] = [];
  let fail = true;
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("calendarList"))
      return Response.json({ items: creates ? [destination] : [] });
    if (url.endsWith("/calendars")) {
      creates++;
      return Response.json(destination);
    }
    if (copies.length === 1 && fail) return Response.json({}, { status: 429 });
    const body = JSON.parse(opts.body as string);
    const recorded = { ...body, etag: '"v1"' };
    copies.push(recorded);
    return Response.json(recorded);
  });
  const items = [item, { ...item, id: "other", date: "2027-03-05" }];
  const first = await publishChanges(
    conn(),
    {},
    items,
    mirrorPlan(items, {}, item.date, items, []),
    () => true,
  );
  assert.equal(first.written, 1);
  assert.ok(first.failure);
  assert.equal(first.calendar.links.length, 1);
  fail = false;
  const next = await publishChanges(
    conn(),
    first.calendar,
    first.items,
    mirrorPlan(first.items, first.calendar, item.date, first.items, copies),
    () => true,
  );
  assert.equal(next.written, 1);
  assert.equal(next.calendar.links.length, 2);
  assert.equal(creates, 1);
  assert.equal(new Set(copies.map((c) => c.id)).size, 2);
});
