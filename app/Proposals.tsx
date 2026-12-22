"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Inbox,
  RefreshCw,
  Undo2,
} from "lucide-react";
import type {
  ChangePreview,
  ChangeSnapshot,
  Proposal,
} from "../lib/changeTypes";
import { duration, label, time } from "../lib/planner";
import { RowMotion } from "./RowMotion";
import { SectionLoading } from "./ui";
import "./proposals.css";

type InboxData = { version: string; proposals: Proposal[] };
type Decision = "approve" | "dismiss" | "undo";
type Selection = { history: boolean; id?: string };
type Props = {
  checkInbox: RefObject<((changed: boolean) => void) | null>;
  status: string;
  zone: string;
  focusId?: string;
  isCurrent: (version: string) => boolean;
  syncInbox: (
    version: string,
    count: number,
    changed?: boolean,
  ) => Promise<void>;
  connections: () => void;
};
const headers = { "x-desk": "1", "content-type": "application/json" };
const awaiting = ({ status }: Proposal) =>
  status === "pending" || status === "stale";
const states = {
  pending: "Pending",
  stale: "Out of date",
  applied: "Approved",
  dismissed: "Dismissed",
  undone: "Undone",
};

function first(proposals: Proposal[], history?: boolean): Selection {
  const showHistory =
    history ?? (proposals.length > 0 && !proposals.some(awaiting));
  const request = showHistory
    ? proposals.find((p) => !awaiting(p))
    : (proposals.find((p) => p.status === "pending") ??
      proposals.find(awaiting));
  return { history: showHistory, id: request?.id };
}

function requestLabel(p: Proposal) {
  const first = p.preview[0];
  const title = p.summary || first?.after?.title || first?.before?.title;
  return [p.client, title].filter(Boolean).join(" · ");
}

const day = (date: string) =>
  label(date, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const minute = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};
const clock = (value: string) =>
  value === "24:00" ? "midnight" : time(minute(value));

const isRule = (item: ChangeSnapshot) =>
  ["routine definition", "time zone", "schedule profile", "vacation"].includes(
    item.kind,
  );

function shift({ before, after }: ChangePreview) {
  if (!before || !after) return "";
  if (isRule(after)) return "";
  if (before.date !== after.date) return "New day";
  if (!before.start && after.start) return "Scheduled";
  if (before.start && !after.start) return "Unscheduled";
  const moving = before.start !== after.start;
  const a = moving ? before.start : before.end;
  const b = moving ? after.start : after.end;
  if (!a || !b || a === b) return "";
  const endMinute = (item: ChangeSnapshot, value: string) =>
    !moving && item.start && minute(value) < minute(item.start)
      ? 1440 + minute(value)
      : minute(value);
  const delta = endMinute(after, b) - endMinute(before, a);
  return (
    (moving ? "" : "Ends ") +
    duration(Math.abs(delta)) +
    (delta > 0 ? " later" : " earlier")
  );
}

function Snapshot({
  item,
  caption,
  sharedDate,
  sharedTitle,
}: {
  item: ChangeSnapshot;
  caption: string;
  sharedDate: boolean;
  sharedTitle: boolean;
}) {
  return (
    <div className="sc-snapshot" data-cat={item.category}>
      <small>
        {caption} · {item.kind === "flex" ? "flexible task" : item.kind}
      </small>
      {!sharedTitle && (
        <strong>
          <bdi>{item.title}</bdi>
        </strong>
      )}
      {!sharedDate && (
        <span>
          {isRule(item) && "From "}
          {day(item.date)}
        </span>
      )}
      {!isRule(item) && (
        <span className="sc-time">
          {item.start ? clock(item.start) : "Unscheduled"}
          {item.end && " – " + clock(item.end)}
          {item.automaticEnd && (item.end ? " · auto end" : " · open end")}
          {item.minutes !== undefined && " · " + duration(item.minutes)}
        </span>
      )}
      {item.details?.map((detail, i) => (
        <span key={i}>
          <bdi>{detail}</bdi>
        </span>
      ))}
      {item.due && <span>Due {day(item.due)}</span>}
      <small>
        <i />
        <bdi>{item.category}</bdi>
        {item.kind === "task" && (item.completed ? " · Done" : " · Open")}
      </small>
    </div>
  );
}

function Difference({ change }: { change: ChangePreview }) {
  const { before, after, indirect } = change;
  const sharedDate = !!(before && after && before.date === after.date);
  const sharedTitle = !!(before && after && before.title === after.title);
  const delta = shift(change);
  return (
    <div className="sc-diff">
      {indirect && <small>Also affected</small>}
      {before && (sharedDate || sharedTitle || delta) && (
        <div className="sc-heading">
          {sharedTitle && (
            <strong>
              <bdi>{before.title}</bdi>
            </strong>
          )}
          {sharedDate && <small>{day(before.date)}</small>}
          {delta && <small className="sc-shift">{delta}</small>}
        </div>
      )}
      {before && (
        <Snapshot
          item={before}
          caption={after ? "Before" : "Remove"}
          sharedDate={sharedDate}
          sharedTitle={sharedTitle}
        />
      )}
      {after && (
        <Snapshot
          item={after}
          caption={before ? "After" : "Add"}
          sharedDate={sharedDate}
          sharedTitle={sharedTitle}
        />
      )}
    </div>
  );
}

function Preview({ entry, zone }: { entry: Proposal; zone: string }) {
  const stamp = new Date(entry.updatedAt).toLocaleString("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <>
      <div className="sc-source">
        <strong>
          <bdi>{entry.client}</bdi>
        </strong>
        <time dateTime={entry.updatedAt}>{stamp}</time>
        <small>
          {entry.direct && entry.status === "applied"
            ? "Applied directly"
            : states[entry.status]}
        </small>
      </div>
      {entry.summary && (
        <p>
          <bdi>{entry.summary}</bdi>
        </p>
      )}
      {entry.preview.map((change, index) => (
        <Difference key={index} change={change} />
      ))}
      {entry.reasons.length > 0 && (
        <ul className="sc-warning">
          {entry.reasons.map((reason, i) => (
            <li key={i}>{reason}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Proposals({
  checkInbox,
  status,
  zone,
  focusId,
  isCurrent,
  syncInbox,
  connections,
}: Props) {
  const [data, setData] = useState<InboxData>();
  const [selection, select] = useState<Selection>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loading = useRef<AbortController | null>(null);
  const deciding = useRef(false);
  const due = useRef(0);

  async function receive(next: InboxData, changed = false) {
    const count = next.proposals.filter((p) => p.status === "pending").length;
    // Permissions can expire independently of a desk write. Only re-check
    // them periodically while a pending request is actually on screen.
    due.current = count ? Date.now() + 60000 : Infinity;
    setData(next);
    // Keep the reviewed request in front even if another app submits one
    // while this modal is open. Never substitute a different request for
    // a missing review link.
    select((old) => {
      const id = old ? old.id : focusId;
      if (id === undefined) return first(next.proposals, old?.history);
      const request = next.proposals.find((p) => p.id === id);
      return { id, history: request ? !awaiting(request) : !!old?.history };
    });
    await syncInbox(next.version, count, changed);
  }

  async function refresh() {
    if (deciding.current || document.hidden) return;
    loading.current?.abort();
    const controller = new AbortController();
    loading.current = controller;
    try {
      const res = await fetch("/api/proposals", {
        headers,
        cache: "no-store",
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      });
      if (!res.ok) throw Error();
      const next: InboxData = await res.json();
      if (controller.signal.aborted) return;
      setError("");
      await receive(next);
    } catch {
      if (!controller.signal.aborted) {
        due.current = 0;
        setError("Couldn’t load schedule changes. Refresh to try again.");
      }
    } finally {
      if (loading.current === controller) loading.current = null;
    }
  }
  useEffect(() => {
    // The shared desk poll also retries a failed or deferred inbox read.
    checkInbox.current = (changed) => {
      if (changed) due.current = 0;
      if (changed || (!loading.current && Date.now() >= due.current))
        void refresh();
    };
    void refresh();
    return () => {
      checkInbox.current = null;
      loading.current?.abort();
    };
  }, [checkInbox]);

  async function decide(id: string, action: Decision) {
    if (!data || deciding.current) return;
    if (action !== "dismiss" && !isCurrent(data.version)) {
      setNotice(
        "Your planner changed. Review the latest version before trying again.",
      );
      await refresh();
      return;
    }
    loading.current?.abort();
    deciding.current = true;
    setBusy(id);
    setNotice("");
    setError("");
    try {
      const res = await fetch("/api/proposals", {
        method: "POST",
        headers,
        body: JSON.stringify({ id, action, version: data.version }),
      });
      if (res.status === 409) {
        setError("The planner or request changed. Refresh before deciding.");
        return;
      }
      if (!res.ok) throw Error();
      const next: InboxData = await res.json();
      await receive(next, true);
      if (action === "dismiss") select(first(next.proposals, false));
      setNotice(
        action === "approve"
          ? "Approved and applied."
          : action === "undo"
            ? "Change undone."
            : "Dismissed. Your schedule stayed the same.",
      );
    } catch {
      setError("Couldn’t confirm this action. Refresh to check its status.");
    } finally {
      deciding.current = false;
      setBusy("");
    }
  }

  const history = !!selection?.history;
  const pending = data?.proposals.filter((p) => p.status === "pending").length;
  const entries = data?.proposals.filter(
    (entry) => awaiting(entry) !== history,
  );
  const index = entries?.findIndex((entry) => entry.id === selection?.id) ?? -1;
  const entry = entries?.[index];
  const unavailable = selection?.id !== undefined && !entry;
  const choose = (next: Selection) => {
    select(next);
    setNotice("");
  };
  const disabled = !!busy || !!error || status !== "saved";
  return (
    <RowMotion
      className="sc-inbox"
      watch={[entry, history, notice, error]}
      selector="article"
    >
      <div className="sc-tools">
        <div role="group" aria-label="Schedule changes view">
          {["Pending", "History"].map((title, index) => (
            <button
              key={title}
              aria-pressed={history === !!index}
              disabled={!!busy || !data}
              onClick={() => data && choose(first(data.proposals, !!index))}
            >
              {title}
              {index === 0 && !!pending && (
                <span aria-hidden="true"> · {pending}</span>
              )}
            </button>
          ))}
        </div>
        <button
          className="ib"
          aria-label="Refresh changes"
          title="Refresh changes"
          disabled={!!busy}
          onClick={() => void refresh()}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {entries && entries.length > 1 && entry && (
        <div className="sc-picker">
          <button
            className="ib"
            aria-label="Previous request"
            disabled={!!busy || index === 0}
            onClick={() => choose({ history, id: entries[index - 1].id })}
          >
            <ChevronLeft size={16} />
          </button>
          <select
            aria-label="Choose a request"
            value={entry.id}
            disabled={!!busy}
            onChange={(e) => choose({ history, id: e.target.value })}
          >
            {entries.map((p, i) => (
              <option key={p.id} value={p.id} dir="auto">
                {i + 1} of {entries.length} · {requestLabel(p)}
              </option>
            ))}
          </select>
          <button
            className="ib"
            aria-label="Next request"
            disabled={!!busy || index >= entries.length - 1}
            onClick={() => choose({ history, id: entries[index + 1].id })}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {status !== "saved" && (
        <p role="status">
          {status === "saving"
            ? "Saving your edits first…"
            : "Resolve the sync issue before applying changes."}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!entries && !error && <SectionLoading />}
      {unavailable && (
        <div className="sc-empty">
          <Inbox size={24} />
          <strong>This request is no longer available</strong>
          <button
            className="btn small"
            onClick={() => data && choose(first(data.proposals))}
          >
            View schedule changes
          </button>
        </div>
      )}
      {!unavailable && entries?.length === 0 && (
        <div className="sc-empty">
          <Inbox size={24} />
          <strong>
            {history ? "No changes yet" : "Nothing waiting for review"}
          </strong>
          <p>
            {history
              ? "Direct edits and your decisions will appear here."
              : "Ask a connected app to propose a change to your schedule."}
          </p>
          <button className="btn small" onClick={connections}>
            Manage connections
          </button>
        </div>
      )}
      {entry && (
        <small>
          {entry.preview.length} {entry.preview.length === 1 ? "item" : "items"}{" "}
          · All times in {zone.replaceAll("_", " ")}
        </small>
      )}
      {entry && (
        <article key={entry.id} aria-busy={busy === entry.id}>
          <Preview entry={entry} zone={zone} />
          {awaiting(entry) ? (
            <div className="sc-actions">
              <button
                className="btn"
                disabled={!!busy || !!error}
                onClick={() => decide(entry.id, "dismiss")}
              >
                Dismiss
              </button>
              <button
                className="btn primary"
                disabled={disabled || entry.status === "stale"}
                onClick={() => decide(entry.id, "approve")}
              >
                <Check size={16} /> Approve
              </button>
            </div>
          ) : (
            entry.canUndo && (
              <div className="sc-actions">
                <button
                  className="btn"
                  disabled={disabled}
                  onClick={() => decide(entry.id, "undo")}
                >
                  <Undo2 size={16} /> Undo
                </button>
              </div>
            )
          )}
        </article>
      )}
    </RowMotion>
  );
}
