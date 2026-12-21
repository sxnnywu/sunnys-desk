"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Inbox, RefreshCw, Undo2 } from "lucide-react";
import type { ChangeSnapshot, Proposal } from "../lib/changeTypes";
import { duration, label, time } from "../lib/planner";
import { RowMotion } from "./RowMotion";
import { SectionLoading } from "./ui";
import "./proposals.css";

type InboxData = { version: string; proposals: Proposal[] };
type Decision = "approve" | "dismiss" | "undo";
type Props = {
  status: string;
  zone: string;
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

const day = (date: string) =>
  label(date, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const clock = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h === 24 ? "midnight" : time(h * 60 + m);
};

function Snapshot({
  item,
  caption,
}: {
  item: ChangeSnapshot;
  caption: string;
}) {
  return (
    <div className="sc-snapshot" data-cat={item.category}>
      <small>
        {caption} · {item.kind === "flex" ? "flexible task" : item.kind}
      </small>
      <strong>
        <bdi>{item.title}</bdi>
      </strong>
      <span>{day(item.date)}</span>
      <span>
        {item.start ? clock(item.start) : "Unscheduled"}
        {item.end && " – " + clock(item.end)}
        {item.automaticEnd && (item.end ? " · auto end" : " · open end")}
        {item.minutes !== undefined && " · " + duration(item.minutes)}
      </span>
      {item.due && <span>Due {day(item.due)}</span>}
      <small>
        <i />
        <bdi>{item.category}</bdi> · {item.completed ? "Done" : "Open"}
      </small>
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
      {entry.preview.map(({ before, after, indirect }, index) => (
        <div key={index} className="sc-diff">
          {indirect && <small>Also affected</small>}
          {before && (
            <Snapshot item={before} caption={after ? "Before" : "Remove"} />
          )}
          {after && (
            <Snapshot item={after} caption={before ? "After" : "Add"} />
          )}
        </div>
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
  status,
  zone,
  isCurrent,
  syncInbox,
  connections,
}: Props) {
  const [data, setData] = useState<InboxData>();
  const [history, setHistory] = useState<boolean>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loading = useRef<AbortController | null>(null);
  const deciding = useRef(false);

  async function receive(next: InboxData, changed = false) {
    const count = next.proposals.filter((p) => p.status === "pending").length;
    setData(next);
    setHistory(
      (old) =>
        old ?? (!next.proposals.some(awaiting) && next.proposals.length > 0),
    );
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
        signal: controller.signal,
      });
      if (!res.ok) throw Error();
      const next: InboxData = await res.json();
      if (controller.signal.aborted) return;
      setError("");
      await receive(next);
    } catch {
      if (!controller.signal.aborted)
        setError("Couldn’t load schedule changes. Refresh to try again.");
    }
  }
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      loading.current?.abort();
    };
  }, []);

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
      if (action === "approve" && !next.proposals.some(awaiting))
        setHistory(true);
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

  const entries = data?.proposals.filter(
    (entry) => awaiting(entry) !== !!history,
  );
  const disabled = !!busy || !!error || status !== "saved";
  return (
    <RowMotion
      className="sc-inbox"
      watch={[data, history, notice, error]}
      selector="article"
    >
      <div className="sc-tools">
        <div role="group" aria-label="Schedule changes view">
          {["Pending", "History"].map((title, index) => (
            <button
              key={title}
              aria-pressed={!!history === !!index}
              disabled={!!busy}
              onClick={() => {
                setHistory(!!index);
                setNotice("");
              }}
            >
              {title}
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
      {entries?.length === 0 && (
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
      {!!entries?.length && (
        <small>All times in {zone.replaceAll("_", " ")}</small>
      )}
      {entries?.map((entry) => (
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
      ))}
    </RowMotion>
  );
}
