"use client";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Script from "next/script";
import { flushSync } from "react-dom";
import { Download, RefreshCw, LogOut, Sun, Upload } from "lucide-react";
import { migrateShelf } from "../lib/shelf";
import { validDesk } from "../lib/deskFormat";
import { clearThumbnails } from "./thumbnailCache";
import "./deskConnection.css";

export type Connection<T> = {
  local: boolean;
  version: string;
  revision?: string;
  document: T;
  pendingCount?: number;
};
const headers = { "x-desk": "1", "content-type": "application/json" };
const deskHeaders = { ...headers, "x-include-pending": "1" };
type Challenge = { clientId: string; nonce: string };
type Google = {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        nonce: string;
        callback: (c: { credential: string }) => void;
      }): void;
      renderButton(target: HTMLElement, options: Record<string, string>): void;
    };
  };
};
function SignIn({ challenge }: { challenge: Challenge }) {
  const button = useRef<HTMLDivElement>(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  async function verify({ credential }: { credential: string }) {
    wait(true);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers,
        body: JSON.stringify({ credential }),
      });
      if (res.ok) {
        location.reload();
        return;
      }
      fail(
        "Use the Google account connected to this desk. Refresh to try again.",
      );
    } catch {
      fail("Couldn’t reach your desk. Refresh to try again.");
    }
    wait(false);
  }
  return (
    <>
      <p>Sign in to open your private planner.</p>
      <div ref={button} className="desk-google" />
      <Script
        src="https://accounts.google.com/gsi/client"
        onError={() =>
          fail("Couldn’t load Google sign-in. Refresh to try again.")
        }
        onReady={() => {
          const google = (window as unknown as { google: Google }).google;
          if (!button.current) return;
          google.accounts.id.initialize({
            client_id: challenge.clientId,
            nonce: challenge.nonce,
            callback: verify,
          });
          google.accounts.id.renderButton(button.current, {
            theme: "outline",
            size: "large",
            shape: "pill",
            text: "signin_with",
          });
        }}
      />
      {busy && <p>Checking your account…</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function DeskGate<T>({
  children,
}: {
  children: (connection: Connection<T> | null) => ReactNode;
}) {
  const [entry, setEntry] = useState<Connection<T> | null>();
  const [login, ask] = useState<Challenge>();
  const [problem, fail] = useState("");
  useEffect(() => {
    const params = new URL(location.href).searchParams;
    if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      const live = params.get("live") === "1";
      let demo = !live && params.get("demo") === "1";
      try {
        if (live) sessionStorage.removeItem("desk-demo");
        else if (demo) sessionStorage.setItem("desk-demo", "1");
        else
          demo =
            sessionStorage.getItem("desk-demo") === "1" ||
            localStorage.getItem("desk-fixture") === "demo";
      } catch {
        // A blocked storage API must not prevent a live desk from opening.
      }
      if (demo) {
        setEntry(null);
        return;
      }
    }
    const controller = new AbortController();
    fetch("/api/desk", {
      headers: deskHeaders,
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (res.status === 401 && data.clientId) ask(data);
        else if (res.ok && validDesk(data.document)) setEntry(data);
        else if (data.setup)
          fail("Private access hasn’t been configured on this server yet.");
        else if (res.ok && !data.document)
          fail(
            "Your account is verified. The desk is waiting for its first import.",
          );
        else
          fail("Your desk couldn’t be loaded. Your saved copy hasn’t changed.");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail(
            "Couldn’t connect to your desk. Check your connection and try again.",
          );
      });
    return () => controller.abort();
  }, []);
  if (entry !== undefined) return children(entry);
  return (
    <main className="desk-gate">
      <section>
        <Sun size={32} strokeWidth={1.6} />
        <h1>Sunny’s Desk</h1>
        {login ? (
          <SignIn challenge={login} />
        ) : problem ? (
          <>
            <p role="alert">{problem}</p>
            <button onClick={() => location.reload()}>Try again</button>
          </>
        ) : (
          <p role="status">Opening your desk…</p>
        )}
      </section>
    </main>
  );
}

type SyncStatus =
  "saved" | "saving" | "offline" | "conflict" | "expired" | "too-large";

const pollMs = 4000;
function hasDraft() {
  return !!document.querySelector(
    '[data-unsaved="true"]:not(.sh-capture), [data-dragging="true"], [data-dragging="move"], [data-dragging="resize"]',
  );
}
export function useDeskSync<T>(
  connection: Connection<T> | null,
  current: T,
  ready: boolean,
  busy: boolean,
  dirty: boolean,
  receive: (doc: T) => T,
) {
  const [status, setStatus] = useState<SyncStatus>("saved");
  const [pendingCount, setPendingCount] = useState(
    connection?.pendingCount ?? 0,
  );
  const raw = useMemo(
    () => (connection ? JSON.stringify(current) : ""),
    [connection, current],
  );
  const latest = useRef({ current, raw, busy, dirty, receive });
  const version = useRef(connection?.version);
  const revision = useRef(connection?.revision);
  const checkInbox = useRef<((changed: boolean) => void) | null>(null);
  const reading = useRef<AbortController | null>(null);
  const revalidate = useRef<() => Promise<void>>(async () => {});
  const saved = useRef("");
  const working = useRef(false);
  const paused = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const timer = useRef<number>(0);
  useLayoutEffect(() => {
    latest.current = { current, raw, busy, dirty, receive };
  });
  function reschedule(ms = 200) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, ms);
  }
  async function save() {
    if (!connection || working.current || paused.current) return;
    const snapshot = latest.current.raw;
    if (snapshot === saved.current) return;
    reading.current?.abort();
    working.current = true;
    setStatus("saving");
    try {
      const res = await fetch("/api/desk", {
        method: "PUT",
        headers,
        body: JSON.stringify({
          document: latest.current.current,
          version: version.current,
        }),
      });
      if ([409, 401, 403, 413].includes(res.status)) {
        paused.current = true;
        setStatus(
          res.status === 409
            ? "conflict"
            : res.status === 413
              ? "too-large"
              : "expired",
        );
        return;
      }
      if (!res.ok) throw Error();
      const result = await res.json();
      version.current = result.version;
      revision.current = result.revision;
      checkInbox.current?.(true);
      if (typeof result.pendingCount === "number")
        setPendingCount(result.pendingCount);
      saved.current = snapshot;
      channel.current?.postMessage(version.current);
      if (snapshot !== latest.current.raw) reschedule();
      else setStatus("saved");
    } catch {
      setStatus("offline");
      reschedule(5000);
    } finally {
      working.current = false;
    }
  }
  useEffect(() => {
    if (!connection || !ready) return;
    if (!saved.current) saved.current = raw;
    if (raw !== saved.current && !paused.current) {
      setStatus("saving");
      reschedule();
    } else if (!working.current && !paused.current)
      setStatus((s) => (s === "saving" ? "saved" : s));
  }, [connection, ready, raw]);
  useEffect(() => {
    if (!connection || !ready) return;
    let poll = 0;
    let delay = pollMs;
    const available = () =>
      !document.hidden && navigator.onLine && !paused.current;
    const schedule = () => {
      window.clearTimeout(poll);
      if (available()) poll = window.setTimeout(refresh, delay);
    };
    function blocked() {
      return (
        working.current ||
        latest.current.busy ||
        latest.current.dirty ||
        latest.current.raw !== saved.current ||
        hasDraft()
      );
    }
    // One read at a time. Re-check the base and the current draft after the
    // response body arrives, as a local edit can start during either await.
    async function refresh() {
      if (reading.current || !available()) return;
      window.clearTimeout(poll);
      if (blocked()) return schedule();
      const base = version.current!;
      const controller = new AbortController();
      reading.current = controller;
      const stale = () =>
        controller.signal.aborted ||
        !available() ||
        version.current !== base ||
        blocked();
      try {
        const res = await fetch("/api/desk", {
          cache: "no-store",
          headers: {
            ...deskHeaders,
            "x-current-version": base,
            ...(revision.current && { "x-desk-revision": revision.current }),
          },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(10000),
          ]),
        });
        if (stale()) return;
        if (res.status === 401 || res.status === 403) {
          paused.current = true;
          setStatus("expired");
          return;
        }
        if (!res.ok) throw Error();
        let changed = false;
        if (res.status !== 204) {
          const remote = await res.json();
          if (stale()) return;
          if (!remote.unchanged && remote.version !== base) {
            if (!remote.version || !validDesk(remote.document)) throw Error();
            // Mark the hydrated snapshot as saved so generated repeats never
            // echo back to storage or invalidate the owner's undo.
            flushSync(() => {
              saved.current = JSON.stringify(
                latest.current.receive(remote.document),
              );
              version.current = remote.version;
            });
          }
          changed =
            revision.current !== remote.revision || base !== version.current;
          revision.current = remote.revision;
          setPendingCount(remote.pendingCount ?? 0);
        }
        checkInbox.current?.(changed);
        delay = pollMs;
        setStatus("saved");
      } catch {
        if (stale()) return;
        delay = Math.min(delay * 2, 30000);
        setStatus("offline");
      } finally {
        if (reading.current === controller) {
          reading.current = null;
          schedule();
        }
      }
    }
    const cancel = () => {
      window.clearTimeout(poll);
      reading.current?.abort();
      reading.current = null;
    };
    const invalidate = () => {
      cancel();
      return refresh();
    };
    revalidate.current = invalidate;
    const before = (e: BeforeUnloadEvent) => {
      if (
        working.current ||
        latest.current.dirty ||
        latest.current.raw !== saved.current ||
        hasDraft() ||
        document.querySelector('.sh-capture[data-unsaved="true"]')
      ) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const wake = () => {
      if (document.hidden) {
        cancel();
        void save();
      } else if (latest.current.raw !== saved.current) {
        schedule();
        void save();
      } else void refresh();
    };
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("desk-saved");
      channel.current.onmessage = invalidate;
    }
    schedule();
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    window.addEventListener("offline", cancel);
    window.addEventListener("pageshow", wake);
    window.addEventListener("beforeunload", before);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.clearTimeout(timer.current);
      cancel();
      revalidate.current = async () => {};
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", cancel);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("visibilitychange", wake);
      channel.current?.close();
      channel.current = null;
    };
  }, [connection, ready]);
  function isCurrent(base: string) {
    return (
      !working.current &&
      !paused.current &&
      !latest.current.dirty &&
      version.current === base &&
      latest.current.raw === saved.current
    );
  }
  async function syncInbox(base: string, count: number, changed = false) {
    setPendingCount(count);
    if (changed) channel.current?.postMessage(base);
    if (changed || base !== version.current) await revalidate.current();
  }
  // A device or assistant may have edited the desk while a preview was
  // open. Verify its base before applying. PUT still checks for a later race.
  async function verifyPreview() {
    if (!connection) return true;
    const base = version.current;
    if (!base || !isCurrent(base)) return false;
    try {
      const res = await fetch("/api/desk", {
        cache: "no-store",
        headers: { ...deskHeaders, "x-current-version": base },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) return false;
      const remote = await res.json();
      return (
        isCurrent(base) &&
        (remote.unchanged === true || remote.version === base)
      );
    } catch {
      return false;
    }
  }
  return {
    status,
    pendingCount,
    checkInbox,
    isCurrent,
    syncInbox,
    verifyPreview,
  };
}

export function downloadDesk(value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "sunny-" + new Date().toISOString().slice(0, 10) + ".desk-backup.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function ConnectionBar({
  status,
  doc,
}: {
  status: SyncStatus;
  doc: unknown;
}) {
  if (status === "saved" || status === "saving") return null;
  return (
    <div role="alert" className="desk-problem">
      {status === "conflict"
        ? "A newer version exists. Your edits are still here. Save a copy before reloading."
        : status === "expired"
          ? "Sign in again to sync. Save a copy first."
          : status === "too-large"
            ? "This desk is too large to sync. Save a copy."
            : "Connection lost. Keep this tab open while we retry."}
      <button onClick={() => downloadDesk(doc)}>Save a copy</button>
      <button onClick={() => location.reload()}>Reload</button>
    </div>
  );
}

export function BackupControls<T>({
  doc,
  local,
  status,
  restore,
}: {
  doc: T;
  local: boolean;
  status: SyncStatus;
  restore: (value: T) => void;
}) {
  const [error, fail] = useState("");
  const [candidate, setCandidate] = useState<T>();
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className="choice" onClick={() => downloadDesk(doc)}>
        <Download size={17} />
        Download backup
      </button>
      <button className="choice" onClick={() => file.current?.click()}>
        <Upload size={17} />
        Restore backup
      </button>
      <input
        hidden
        ref={file}
        type="file"
        accept=".json"
        aria-label="Backup file"
        onChange={async (e) => {
          setCandidate(undefined);
          fail("");
          const source = e.target.files?.[0];
          e.target.value = "";
          if (!source) return;
          try {
            if (source.size > 3500000) throw Error();
            const value = JSON.parse(await source.text());
            if (!validDesk(value)) throw Error();
            if (value.extras)
              Object.assign(value.extras, migrateShelf(value.extras));
            if (new Blob([JSON.stringify(value)]).size > 3500000) throw Error();
            setCandidate(value);
          } catch {
            fail("Choose a valid Sunny’s Desk backup under 3.5 MB.");
          }
        }}
      />
      {error && (
        <p className="note" role="alert">
          {error}
        </p>
      )}
      {candidate && (
        <div className="desk-restore">
          <p>
            This replaces your desk, including tasks, logs and appearance. A
            copy of your current desk will download first.
          </p>
          <button className="btn" onClick={() => setCandidate(undefined)}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={status !== "saved"}
            onClick={() => {
              downloadDesk(doc);
              restore(candidate);
            }}
          >
            <RefreshCw size={16} />
            Replace desk
          </button>
        </div>
      )}
      {!local && (
        <button
          className="choice"
          disabled={status !== "saved"}
          onClick={async () => {
            const res = await fetch("/api/session", {
              method: "DELETE",
              headers,
            });
            if (res.ok) {
              await clearThumbnails();
              location.reload();
            } else fail("Sign out failed. Try again.");
          }}
        >
          <LogOut size={17} />
          Sign out
        </button>
      )}
    </>
  );
}
