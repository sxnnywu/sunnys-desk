"use client";

import Script from "next/script";
import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, conflicts, label, time, type Item } from "../lib/planner";
import { scheduleClock, type Schedule } from "../lib/schedule";
import type { Series } from "../lib/recurrence";
import {
  calendarItems,
  candidates,
  mirrorPlan,
  publishChanges,
} from "../lib/googleCalendarSync";
import {
  block,
  compareLink,
  imported,
  importPreview,
  isDestination,
  setLink,
  windowFor,
  type Block,
  type CalendarEntry,
  type CalendarState,
  type GoogleEvent,
  type Link,
} from "../lib/googleCalendar";
import {
  authorizeCalendar,
  CalendarError,
  type CalendarClient,
  type CalendarConfig,
  type TokenAPI,
} from "../lib/googleCalendarClient";
import "./googleCalendar.css";

type Props = {
  items: Item[];
  schedule?: Schedule;
  calendar?: CalendarState;
  series?: Series[];
  live: boolean;
  date: string;
  save: (items: Item[], calendar: CalendarState, message: string) => void;
};
type Preview = ReturnType<typeof importPreview>;
type Review = ReturnType<typeof compareLink>;
type Action =
  "all" | "publish" | "pull" | "push" | "delete" | "unlink" | "clear";
const empty: CalendarState = {};
const noSeries: Series[] = [];
let session: CalendarClient | undefined;
let backgroundNote = "";
const when = (i: Block) =>
  label(i.date, { month: "short", day: "numeric" }) +
  " · " +
  time(i.start) +
  (i.freeMarker ? " · Free marker" : " – " + time(i.end)) +
  (i.end > 1440 ? " (+1 day)" : "");
function access() {
  return (
    window as unknown as { google?: { accounts?: { oauth2?: TokenAPI } } }
  ).google?.accounts?.oauth2;
}
function eligible(entry: CalendarEntry, state: CalendarState) {
  return !isDestination(entry) && entry.id !== state.destination;
}

type SyncProps = Omit<Props, "live" | "save"> & {
  save: (items: Item[], calendar: CalendarState) => void;
  active: boolean;
  open: () => void;
};
// Mount only in the authenticated planner. A tab token cannot outlive a
// reload. Wait for the desk to be idle and saved before following edits.
export function GoogleCalendarSync({
  items,
  schedule,
  series = noSeries,
  calendar,
  date,
  active,
  open,
  save,
}: SyncProps) {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!active) return;
    const update = () =>
      setNotice(
        !session?.publish || session.expires <= Date.now()
          ? "Reconnect Google Calendar"
          : backgroundNote
            ? "Review Google Calendar changes"
            : "",
      );
    const start = window.setTimeout(update, 0);
    const timer = window.setInterval(update, 15000);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [active]);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const api = session;
    if (!active || !api?.publish || !calendar?.syncAll || !calendar.destination)
      return;
    let cancelled = false;
    let running = false;
    const current = () =>
      !cancelled &&
      !document.hidden &&
      api === session &&
      api.expires > Date.now();
    async function sync() {
      if (!api || !calendar?.destination || !current() || running) return;
      running = true;
      try {
        const scheduled = calendarItems(
          items,
          series,
          date,
          calendar,
          schedule,
        );
        const { fresh, edits } = candidates(
          scheduled,
          calendar,
          date,
          items,
          schedule,
        );
        if (!fresh.length && !edits.length) {
          const placed = new Set(
            scheduled.filter((i) => i.start !== null).map((i) => i.id),
          );
          if (calendar.links?.some((l) => !placed.has(l.itemId)))
            backgroundNote = "Review removed blocks in Google Calendar.";
          return;
        }
        const response = await fetch("/api/calendar", {
          cache: "no-store",
          headers: { "x-desk": "1" },
        });
        if (
          !response.ok ||
          (await response.json()).owner !== api.owner ||
          !current()
        )
          return;
        const events = await api.published(calendar.destination);
        if (!current()) return;
        const plan = mirrorPlan(
          scheduled,
          calendar,
          date,
          items,
          events,
          schedule,
        );
        backgroundNote = plan.review.length
          ? plan.review.length + " calendar changes need review."
          : "";
        if (!plan.outgoing.length && !plan.matched.length) return;
        const result = await publishChanges(
          api,
          calendar,
          items,
          plan,
          current,
        );
        if (!current()) return;
        if (result.written || plan.matched.length)
          latest.current(result.items, result.calendar);
        if (result.failure) throw result.failure;
      } catch (error) {
        if (error instanceof CalendarError && error.status === 401)
          session = undefined;
        backgroundNote =
          "Check the Google Calendar preview before resuming sync.";
      } finally {
        running = false;
      }
    }
    const timer = window.setTimeout(sync, 2500);
    const poll = window.setInterval(sync, 300000);
    const focus = () => {
      if (!document.hidden) void sync();
    };
    document.addEventListener("visibilitychange", focus);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [active, calendar, items, date, series, schedule]);
  // Pausing sync during an edit or save must not move the calendar beneath it.
  return notice ? (
    <div className="gc-reconnect" inert={!active}>
      <button type="button" onClick={open}>
        {notice} →
      </button>
    </div>
  ) : null;
}

export function GoogleCalendar({
  items,
  schedule,
  calendar = empty,
  series = noSeries,
  live,
  date,
  save,
}: Props) {
  const [config, setConfig] = useState<CalendarConfig>();
  const [ready, setReady] = useState(false);
  const [client, setClient] = useState<CalendarClient>();
  const [catalog, setCatalog] = useState<CalendarEntry[]>([]);
  const [selected, setSelected] = useState<string[]>(calendar.selected ?? []);
  const [remote, setRemote] = useState<GoogleEvent[]>();
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [choice, choose] = useState("");
  const [openAsFree, setOpenAsFree] = useState(!!calendar.openAsFree);
  const previewSettings = useMemo(
    () => ({ ...calendar, openAsFree }),
    [calendar, openAsFree],
  );
  const [review, ask] = useState<{ action: Action; id: string }>();
  const alive = useRef(true);
  const pending = useRef(false);
  const range = windowFor(date);
  const links = calendar.links ?? [];
  const today = scheduleClock(schedule).today;
  const scheduled = useMemo(
    () => calendarItems(items, series, today, calendar, schedule),
    [items, series, today, calendar, schedule],
  );
  const plan = useMemo(
    () =>
      !links.length || remote
        ? mirrorPlan(
            scheduled,
            previewSettings,
            today,
            items,
            remote ?? [],
            schedule,
          )
        : undefined,
    [scheduled, previewSettings, today, items, remote, links.length, schedule],
  );
  const existing = items.filter(imported);
  const publishable = scheduled
    .filter(
      (i) =>
        !i.google &&
        !links.some((l) => l.itemId === i.id) &&
        i.date >= today &&
        block(i, scheduled, false, schedule),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.start! - b.start!);
  const pick = publishable.find((i) => i.id === choice);
  const chosen = block(pick, scheduled, false, schedule);
  const stale = calendar.selected?.some(
    (id) => !catalog.some((c) => c.id === id),
  );
  const connected = !!client;
  const key = JSON.stringify([selected, range.first, calendar.destination]);
  const lastKey = useRef(key);
  lastKey.current = key;

  function disconnect() {
    session = undefined;
    backgroundNote = "";
    setClient(undefined);
    setCatalog([]);
    setRemote(undefined);
    setPreview(undefined);
    setSelected(calendar.selected ?? []);
    setError("");
    setNote("");
    ask(undefined);
  }
  async function run(title: string, action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(title);
    setError("");
    setNote("");
    try {
      await action();
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof CalendarError && error.status === 401) disconnect();
      setPreview(undefined);
      setRemote(undefined);
      setError(
        error instanceof RangeError || error instanceof CalendarError
          ? error.message
          : "Couldn’t reach Google. Refresh to check what changed.",
      );
      ask(undefined);
    } finally {
      pending.current = false;
      if (alive.current) setBusy("");
    }
  }
  async function refresh(api: CalendarClient, includeImports: boolean) {
    const entries = await api.calendars();
    if (!alive.current || key !== lastKey.current) return;
    setCatalog(entries);
    let events: GoogleEvent[] | undefined;
    if (calendar.destination && links.length) {
      if (
        entries.some((c) => c.id === calendar.destination && isDestination(c))
      )
        events = await api.published(calendar.destination);
    }
    if (!alive.current || key !== lastKey.current) return;
    setRemote(events);
    if (!includeImports || !api.imports) return;
    if (
      selected.some(
        (id) => !entries.some((c) => c.id === id && eligible(c, calendar)),
      )
    )
      throw new RangeError(
        "A selected calendar is no longer available. Remove it from the selection before refreshing.",
      );
    const sources = [];
    for (const id of selected) {
      sources.push({
        calendarId: id,
        events: await api.pull(id, range, schedule),
      });
      if (!alive.current || key !== lastKey.current) return;
    }
    if (selected.length || existing.length)
      setPreview(importPreview(items, sources, range, series, schedule));
    else setNote("Choose a calendar to preview its events.");
  }
  function connect(
    publishing: boolean,
    imports = !publishing || !!selected.length,
  ) {
    const api = access();
    if (!config || !api) return;
    run("Waiting for Google…", async () => {
      const next = await authorizeCalendar(api, config, publishing, imports);
      if (!alive.current) return;
      session = next;
      backgroundNote = "";
      setClient(next);
      await refresh(next, selected.length > 0);
    });
  }
  useEffect(() => {
    alive.current = true;
    if (!live) return;
    let active = true;
    fetch("/api/calendar", { cache: "no-store", headers: { "x-desk": "1" } })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data: CalendarConfig = await res.json();
        if (!active) return;
        setConfig(data);
        if (
          session &&
          session.owner === data.owner &&
          session.expires > Date.now()
        ) {
          const current = session;
          setClient(current);
          run("Checking calendars…", () =>
            refresh(current, selected.length > 0),
          );
        } else session = undefined;
      })
      .catch(() => {
        if (active)
          setError(
            "Open the hosted desk and sign in as its owner to connect Google Calendar.",
          );
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [live]);
  useEffect(() => {
    if (!client) return;
    const expires = window.setTimeout(
      () => {
        disconnect();
        setNote("Google access expired. Reconnect to refresh.");
      },
      Math.max(0, client.expires - Date.now()),
    );
    return () => window.clearTimeout(expires);
  }, [client]);
  useEffect(() => {
    if (!client || review || (!selected.length && !links.length)) return;
    const timer = window.setInterval(() => {
      if (document.hidden || pending.current) return;
      run("Checking calendars…", () => refresh(client, selected.length > 0));
    }, 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [client, review, key, links.length, items, calendar]);
  function toggle(id: string) {
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((c) => c !== id)
        : [...previous, id],
    );
    setPreview(undefined);
    setError("");
    setNote("");
    ask(undefined);
  }
  function commit(next: Item[], state: CalendarState, message: string) {
    if (!alive.current) return;
    ask(undefined);
    setPreview(undefined);
    choose("");
    setNote(message);
    setError("");
    save(next, state, message);
  }
  function applyImports() {
    if (!preview) return;
    commit(
      preview.items,
      { ...calendar, ...range, selected, lastImport: new Date().toISOString() },
      "Google events refreshed",
    );
  }
  function act(action: Action, id = "", row?: Review) {
    if (review?.action !== action || review.id !== id) {
      ask({ action, id });
      return;
    }
    run("Saving…", async () => {
      if (action === "all" && plan && client?.publish) {
        const result = await publishChanges(
          client,
          previewSettings,
          items,
          plan,
          () => alive.current && client === session,
          (n, total) => setBusy("Publishing " + (n + 1) + " of " + total + "…"),
        );
        backgroundNote = "";
        setRemote(undefined);
        commit(
          result.items,
          result.calendar,
          result.written +
            " blocks synced · " +
            plan.review.length +
            " for review",
        );
        if (result.failure) throw result.failure;
        return;
      }
      if (action === "clear") {
        setSelected([]);
        commit(
          importPreview(items, [], range, series).items,
          {
            ...calendar,
            selected: [],
            lastImport: undefined,
            first: undefined,
            until: undefined,
          },
          "Imported blocks removed from Desk",
        );
        return;
      }
      let state = calendar,
        link: Link | undefined,
        apply: Block | undefined;
      let message = "Google link updated";
      if (action === "publish" && chosen && pick && client?.publish) {
        const result = await client.publishBlock(state, id, chosen);
        state = { ...state, destination: result.destination };
        link = result.link;
        message = "Block published";
      } else if (action === "unlink") {
        message = "Link removed. Calendar copies were left alone.";
      } else if (row && row.event && client) {
        if (action === "pull" && row.google && row.desk) {
          apply = row.google;
          link = { ...row.link, base: apply };
          message = "Desk updated from Google";
        } else if (action === "push" && row.desk && client.publish) {
          await client.revise(state, row.link, row.event, row.desk);
          link = { ...row.link, base: row.desk };
          message = "Google copy updated";
        } else if (action === "delete" && !row.item && client.publish) {
          await client.revise(state, row.link, row.event, null);
          message = "Google copy deleted";
        } else return;
      } else return;
      const current =
        apply && row?.item && !items.some((i) => i.id === id)
          ? [...items, row.item]
          : items;
      const next = setLink(current, state, id, link, apply);
      if (action === "publish" || action === "push" || action === "delete")
        setRemote(undefined);
      commit(next.items, next.calendar, message);
    });
  }
  function actionButton(
    action: Action,
    text: string,
    confirm: string,
    id = "",
    row?: Review,
  ) {
    const confirming = review?.action === action && review.id === id;
    return confirming ? (
      <div className="gc-confirm">
        <p>{confirm}</p>
        <div className="gc-row">
          <button className="btn small" onClick={() => ask(undefined)}>
            Cancel
          </button>
          <button
            className="btn small primary"
            onClick={() => act(action, id, row)}
          >
            Confirm · {text}
          </button>
        </div>
      </div>
    ) : (
      <button
        className="btn small"
        disabled={!!review}
        onClick={() => act(action, id, row)}
      >
        {text}
      </button>
    );
  }
  function linked(link: Link) {
    const row =
      remote &&
      compareLink(
        link,
        scheduled,
        remote,
        calendar.openAsFree,
        schedule,
        today,
      );
    const canEdit = row && row.status !== "Protected in Google";
    const conflict =
      row?.item &&
      row.google &&
      conflicts(scheduled, { ...row.item, ...row.google }).length;
    const renameSession =
      row?.item?.taskId && row?.google?.title !== row.desk?.title;
    const overnightTask =
      row?.google && row.google.end > 1440 && row.item?.kind !== "event";
    const canChoose =
      canEdit && row.item && row.google && row.desk && row.status !== "In sync";
    return (
      <li key={link.itemId}>
        <strong>{row?.item?.title ?? link.base.title}</strong>
        <small>{row?.status ?? "Refresh to compare both copies"}</small>
        {row && row.status !== "In sync" && (
          <>
            {row.desk && (
              <small>
                Desk · {row.desk.title} · {when(row.desk)}
              </small>
            )}
            {row.google && (
              <small>
                Google · {row.google.title} · {when(row.google)}
              </small>
            )}
            {canChoose && !!conflict && (
              <p className="gc-warning">
                The Google time overlaps another block in Desk.
              </p>
            )}
            {row.status === "Protected in Google" && (
              <p>
                Review guests, recurring changes or a missing ownership marker
                in Google.
              </p>
            )}
            {row.status === "Unsupported time" && (
              <p>
                Use timed, busy blocks. Overnight events must be shorter than a
                day.
              </p>
            )}
          </>
        )}
        <div className="gc-row">
          {canChoose && row.item?.routineKey && (
            <small>
              Move this session in Flexible routines to keep it linked to its
              goal.
            </small>
          )}
          {canChoose && renameSession && (
            <small>
              Rename this multi-session task in Desk first, or use the Desk
              title.
            </small>
          )}
          {canChoose && overnightTask && (
            <small>Only fixed events can end the next day in Desk.</small>
          )}
          {canChoose &&
            !row.item?.routineKey &&
            !renameSession &&
            !overnightTask &&
            actionButton(
              "pull",
              "Use Google",
              row.google?.freeMarker
                ? "Use the marker’s title and start in Desk? The end stays automatic."
                : "Replace the Desk title and time with Google’s version? This sets an explicit end.",
              link.itemId,
              row,
            )}
          {canChoose &&
            client?.publish &&
            row.status !== "Same edit on both" &&
            actionButton(
              "push",
              "Use Desk",
              "Replace the Google title and time with the Desk version?",
              link.itemId,
              row,
            )}
          {canEdit &&
            !row.item &&
            row.event &&
            client?.publish &&
            actionButton(
              "delete",
              "Delete Google copy",
              "This removes the linked event from your Google calendar.",
              link.itemId,
              row,
            )}
          {actionButton(
            "unlink",
            "Unlink",
            "Stop syncing this pair? Both existing copies stay where they are.",
            link.itemId,
          )}
        </div>
      </li>
    );
  }

  if (!live)
    return <p>Google Calendar is available in your private hosted desk.</p>;
  const delta = preview && [...preview.added, ...preview.changed];
  const overlaps =
    delta?.filter((i) => conflicts(preview!.items, i).length).length ?? 0;
  return (
    <div className="gc-content">
      {config && (
        <Script
          src="https://accounts.google.com/gsi/client"
          onReady={() => setReady(true)}
          onError={() =>
            setError("Google sign-in couldn’t load. Try again after a refresh.")
          }
        />
      )}
      <p>
        Sync your schedule to a separate Sunny’s Desk calendar. Other calendars
        stay read-only.
      </p>
      <div role="status">{busy || note}</div>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={!!busy}>
        <section>
          {connected ? (
            <div className="gc-row">
              <button
                className="btn small primary"
                disabled={!!review}
                onClick={() =>
                  run("Checking calendars…", () => refresh(client, true))
                }
              >
                Refresh preview
              </button>
              <button className="btn small" onClick={disconnect}>
                Disconnect
              </button>
            </div>
          ) : (
            <button
              className="btn primary"
              disabled={!config || !ready}
              onClick={() => connect(true)}
            >
              {calendar.lastImport || links.length ? "Reconnect" : "Connect"}{" "}
              Google Calendar
            </button>
          )}
          {!connected && (
            <button
              className="btn small"
              disabled={!config || !ready}
              onClick={() => connect(false)}
            >
              Connect for read-only imports
            </button>
          )}
          {backgroundNote && <p className="gc-warning">{backgroundNote}</p>}
          <p>
            {connected
              ? "Previews refresh every five minutes while this panel is open. Confirm changes to apply them."
              : "Google access is temporary. Reconnect after a reload or when access expires."}
          </p>
          <p>
            Disconnect ends access in this tab. Saved blocks stay in your
            private desk until you remove them.
          </p>
        </section>
        <section>
          <h3>
            Desk → Google {calendar.syncAll ? "· All scheduled blocks" : ""}
          </h3>
          <p>
            Copy titles and times from today onward, including every dated
            future block and the next eight weeks of repeats. No guests, notes,
            Google imports or sleep routines.
          </p>
          {calendar.lastPush && (
            <small>
              Last export · {new Date(calendar.lastPush).toLocaleString()}
            </small>
          )}
          {calendar.syncAll && (
            <>
              <small>
                New and changed blocks sync while the desk is open and
                connected. Review Google edits, conflicts and deletions below.
              </small>
              <button
                className="btn small"
                disabled={!!review}
                onClick={() =>
                  commit(
                    items,
                    { ...calendar, syncAll: false },
                    "Automatic publishing paused",
                  )
                }
              >
                Pause automatic sync
              </button>
            </>
          )}
          {connected && !client.publish && (
            <button
              className="btn small"
              disabled={!!review}
              onClick={() => connect(true, true)}
            >
              Enable publishing
            </button>
          )}
          {client?.publish && (
            <div>
              <label>
                <input
                  type="checkbox"
                  checked={openAsFree}
                  disabled={!!review}
                  onChange={(e) => setOpenAsFree(e.target.checked)}
                />
                Show start-only items as Free markers
              </label>
              <small>
                When there’s no next start that day, show one minute in Google
                without blocking time. Sync to save this choice. Existing copies
                stay in Google.
              </small>
            </div>
          )}
          {plan && (
            <div className="gc-preview">
              <strong>
                {plan.outgoing.length} to send · {plan.review.length} for review
              </strong>
              <p>
                Blank ends follow the next start.{" "}
                {plan.missing.length
                  ? plan.missing.length +
                    " open blocks need an end before they can sync."
                  : "Untimed tasks stay in Desk."}
              </p>
              {!!(plan.outgoing.length + plan.missing.length) && (
                <details>
                  <summary>Review scheduled blocks</summary>
                  <ul>
                    {plan.outgoing.map(({ itemId, data, previous }) => (
                      <li key={itemId}>
                        {previous ? "Update" : "Add"} · {data.title}
                        <small>{when(data)}</small>
                      </li>
                    ))}
                    {plan.missing.map((i) => (
                      <li key={i.id}>
                        Needs end · {i.title}
                        <small>
                          {label(i.date)} · {time(i.start!)}
                        </small>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {client?.publish &&
                (!calendar.syncAll ||
                  openAsFree !== !!calendar.openAsFree ||
                  !!plan.outgoing.length ||
                  !!plan.matched.length) &&
                actionButton(
                  "all",
                  "Sync all scheduled blocks",
                  "Create or update your Sunny’s Desk calendar for these and future scheduled blocks? Automatic publishing continues while connected.",
                )}
            </div>
          )}
          {client?.publish && !plan && (
            <p>
              Refresh the preview to check your existing links before syncing.
            </p>
          )}
          {client?.publish && !calendar.syncAll && (
            <details>
              <summary>Or publish one block</summary>
              <select
                aria-label="Block to publish"
                disabled={!!review}
                value={choice}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">Choose a timed block…</option>
                {publishable.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title} · {when(block(i, scheduled, false, schedule)!)}
                  </option>
                ))}
              </select>
              {pick &&
                chosen &&
                actionButton(
                  "publish",
                  "Publish block",
                  "Publish “" +
                    chosen.title +
                    "” · " +
                    when(chosen) +
                    "? Creates the Sunny’s Desk calendar if needed.",
                  pick.id,
                )}
            </details>
          )}
        </section>
        {!!existing.length && (
          <section>
            <h3>
              {existing.length} imported{" "}
              {existing.length === 1 ? "block" : "blocks"}
            </h3>
            {calendar.lastImport && (
              <small>
                Updated {new Date(calendar.lastImport).toLocaleString()}
              </small>
            )}
            {actionButton(
              "clear",
              "Remove imported blocks",
              "Remove all Google imports from Desk? Nothing changes in Google.",
            )}
          </section>
        )}
        {connected && !client.imports && (
          <section>
            <h3>Google → Desk</h3>
            <p>
              To preview events from other calendars, allow read-only access to
              their events.
            </p>
            <button
              className="btn small"
              disabled={!!review}
              onClick={() => connect(client.publish, true)}
            >
              Enable event imports
            </button>
          </section>
        )}
        {connected && client.imports && (
          <section>
            <h3>Google → Desk</h3>
            <p>
              {label(range.first)} – {label(addDays(range.until, -1))} · Local
              time for each date
            </p>
            <small>
              Google grants read access to your calendars. Desk requests events
              only from your selections and linked copies. Saved titles appear
              in backups.
            </small>
            {catalog
              .filter((c) => eligible(c, calendar))
              .map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(c.id)}
                    disabled={!!review}
                    onChange={() => toggle(c.id)}
                  />
                  {c.summary}
                </label>
              ))}
            {stale &&
              selected
                .filter((id) => !catalog.some((c) => c.id === id))
                .map((id) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      checked
                      disabled={!!review}
                      onChange={() => toggle(id)}
                    />
                    Unavailable calendar · uncheck to remove
                  </label>
                ))}
            {!preview && selected.length > 0 && (
              <button
                className="btn small"
                disabled={!!review}
                onClick={() =>
                  run("Checking calendars…", () => refresh(client, true))
                }
              >
                Preview events
              </button>
            )}
            {preview && (
              <div className="gc-preview">
                <strong>
                  {preview.added.length} new · {preview.changed.length} changed
                  · {preview.removed.length} removed
                </strong>
                <p>
                  Replaces the entire previous import, including dates outside
                  this window. Free, declined and cancelled events are skipped.
                  Busy all-day events reserve the full day.
                </p>
                {!!overlaps && (
                  <p className="gc-warning">
                    {overlaps} incoming blocks overlap other plans or protected
                    time.
                  </p>
                )}
                {!!(delta!.length + preview.removed.length) && (
                  <details>
                    <summary>Review blocks</summary>
                    <ul>
                      {[...delta!, ...preview.removed].map((i) => (
                        <li key={i.id}>
                          {preview.removed.includes(i) ? "Remove" : "Import"} ·{" "}
                          {i.title}
                          <small>{when(i as Block)}</small>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <button
                  className="btn primary small"
                  disabled={!!review}
                  onClick={applyImports}
                >
                  Apply to Desk
                </button>
              </div>
            )}
          </section>
        )}
        {!!links.length && (
          <section>
            <h3>Linked blocks</h3>
            <p>
              Review changes in either direction. Removing a block never deletes
              its other copy automatically.
            </p>
            {connected &&
              calendar.destination &&
              catalog.length > 0 &&
              !catalog.some(
                (c) => c.id === calendar.destination && isDestination(c),
              ) && (
                <p className="gc-warning">
                  The linked calendar is unavailable. Check its name and
                  description in Google, then refresh.
                </p>
              )}
            {!!plan?.review.length && (
              <ul>{plan.review.map((row) => linked(row.link))}</ul>
            )}
            <details>
              <summary>
                Manage {links.length} linked{" "}
                {links.length === 1 ? "block" : "blocks"}
              </summary>
              <ul>
                {links
                  .filter(
                    (l) =>
                      !plan?.review.some((r) => r.link.itemId === l.itemId),
                  )
                  .map(linked)}
              </ul>
            </details>
          </section>
        )}
      </fieldset>
    </div>
  );
}
