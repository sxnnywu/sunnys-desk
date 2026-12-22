"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, LockKeyhole, Radio } from "lucide-react";
import type { ChangeMode } from "../lib/changeTypes";
import {
  extraPermissions,
  permissionLabels,
  type ExtraPermission,
} from "../lib/extraPermissions";
import { RowMotion } from "./RowMotion";
import "./connections.css";

type Client = {
  name: string;
  redirectUri: string;
  changes: boolean;
  available?: ExtraPermission[];
};
type Grant = Client & {
  id: string;
  createdAt: string;
  expiresAt: string;
  mode: ChangeMode;
  permissions?: ExtraPermission[];
};
type Access = { connections: Grant[]; request?: Client };
type Action = "allow" | "deny" | "test" | "revoke" | "access";
const headers = { "x-desk": "1", "content-type": "application/json" };
const expired =
  "This request is invalid or has expired. Start a new connection from your app.";
const stamp = (value: string, includeTime = false) =>
  new Date(value).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(includeTime && { hour: "numeric", minute: "2-digit" }),
  });

const permission = {
  read: "Allow read-only access",
  propose: "Allow proposals",
  direct: "Allow direct edits",
};
const explanation = {
  read: "This app can read the planner. It can’t propose or make changes.",
  propose:
    "Every suggestion waits in Schedule changes until you approve or dismiss it.",
  direct:
    "This app can add, edit, move and complete individual tasks immediately. Events, conflicts, repeats, deletions and group edits still need approval.",
};

function ModePicker({
  client,
  mode,
  choose,
  disabled,
  editing = false,
}: {
  client: Client;
  mode: ChangeMode;
  choose: (mode: ChangeMode) => void;
  disabled: boolean;
  editing?: boolean;
}) {
  if (!client.changes)
    return (
      <p>
        <strong>Read only.</strong> Reconnect from the app with{" "}
        <code>planner:read planner:changes</code> to enable suggestions or
        edits.
      </p>
    );
  return (
    <div className="mc-mode">
      <select
        aria-label={
          editing ? "Planner access for " + client.name : "Planner access"
        }
        disabled={disabled}
        value={mode}
        onChange={(e) => choose(e.target.value as ChangeMode)}
      >
        <option value="read">Read only</option>
        <option value="propose">Propose changes</option>
        <option value="direct">Direct edits</option>
      </select>
      <p key={mode}>{explanation[mode]}</p>
      {new URL(client.redirectUri).hostname === "chatgpt.com" && (
        <p>
          <strong>ChatGPT and Dot share this access.</strong>
        </p>
      )}
    </div>
  );
}

const permissionHelp: Record<ExtraPermission, string> = {
  "shelf:manage":
    "Read, save, edit and delete Shelf items, notes and collections.",
  "money:log": "Add expenses or income. No history access or payments.",
  "meals:log": "Add meal entries. No access to past meals.",
};
function AdditionalAccess({
  client,
  selected,
  choose,
  disabled,
}: {
  client: Client;
  selected: ExtraPermission[];
  choose: (next: ExtraPermission[]) => void;
  disabled: boolean;
}) {
  if (!client.available?.length) return null;
  return (
    <fieldset className="mc-extra" disabled={disabled}>
      <legend>Optional permissions</legend>
      {extraPermissions
        .filter((p) => client.available?.includes(p))
        .map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              aria-label={permissionLabels[key]}
              checked={selected.includes(key)}
              onChange={(e) =>
                choose(
                  e.target.checked
                    ? [...selected, key]
                    : selected.filter((p) => p !== key),
                )
              }
            />
            <span>
              {permissionLabels[key]}
              <small>{permissionHelp[key]}</small>
            </span>
          </label>
        ))}
    </fieldset>
  );
}
function Scope({ reviewing }: { reviewing: boolean }) {
  return (
    <section className="mc-scope">
      <h3>
        <LockKeyhole size={15} /> Planner access{reviewing && " · 30 days"}
      </h3>
      <p>
        Share planner titles, categories, times, status, deadlines, routines,
        time zones, schedule profiles, vacations and free time on any date.
      </p>
      <p>Planner notes, past logs, goals and follower counts stay private.</p>
    </section>
  );
}

function ServerAddress() {
  const url = window.location.origin + "/mcp";
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult("Copied");
    } catch {
      input.current?.select();
      setResult("Copy the selected address manually.");
    }
  }
  return (
    <section>
      <h3>MCP server</h3>
      <p>
        {window.location.protocol === "https:"
          ? "Add this URL in Codex or ChatGPT. Choose OAuth, then review the request here."
          : "Use this address with Codex on this computer. For ChatGPT, copy the HTTPS address from your hosted desk."}
      </p>
      <div className="mc-address">
        <input
          ref={input}
          aria-label="Server URL"
          value={url}
          readOnly
          onFocus={(e) => e.target.select()}
        />
        <button
          className="ib"
          aria-label="Copy server URL"
          title="Copy server URL"
          onClick={copy}
        >
          {result === "Copied" ? <Check size={16} /> : <Copy size={16} />}
        </button>
      </div>
      {result && <span role="status">{result}</span>}
    </section>
  );
}

export default function Connections({ request }: { request?: string }) {
  const reviewing = request !== undefined;
  const [data, setData] = useState<Access>();
  const [busy, setBusy] = useState<Action>();
  const [mode, setMode] = useState<ChangeMode>("read");
  const [permissions, setPermissions] = useState<ExtraPermission[]>([]);
  const [draft, setDraft] = useState<{
    id: string;
    mode: ChangeMode;
    permissions: ExtraPermission[];
  }>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const loading = useRef<AbortController | null>(null);
  useEffect(() => {
    // Sign-in can finish in another window. Refresh grants upon return.
    if (reviewing || busy) return;
    const refresh = () => setRetry((n) => n + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [reviewing, busy]);
  useEffect(() => {
    const controller = new AbortController();
    loading.current = controller;
    const query = reviewing ? "?request=" + encodeURIComponent(request) : "";
    setError("");
    fetch("/api/connections" + query, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (reviewing && [400, 409, 410].includes(res.status))
          return setError(expired);
        if (!res.ok) throw Error();
        const access: Access = await res.json();
        if (controller.signal.aborted) return;
        if (reviewing && !access.request) return setError(expired);
        setData(access);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "Couldn’t load connections. Check your sign-in and try again.",
          );
      });
    return () => controller.abort();
  }, [request, reviewing, retry]);

  async function act(
    action: Action,
    id?: string,
    mode?: ChangeMode,
    permissions?: ExtraPermission[],
  ) {
    if (!data || busy) return;
    // A grant list fetched before revocation must not replace the new list.
    loading.current?.abort();
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers,
        body: JSON.stringify({ action, request, id, mode, permissions }),
      });
      if (reviewing && [400, 409, 410].includes(res.status)) {
        setData(undefined);
        setError(expired);
        setBusy(undefined);
        return;
      }
      if (!res.ok) throw Error();
      const result = await res.json();
      if (data.request) {
        // Only return to the destination shown in the consent dialog.
        const target = new URL(result.redirect);
        const callback = new URL(data.request.redirectUri);
        if (
          !["http:", "https:"].includes(target.protocol) ||
          target.origin !== callback.origin ||
          target.pathname !== callback.pathname
        )
          throw Error();
        window.location.assign(target.href);
        return;
      }
      if (!result.ok) throw Error();
      if (action === "access" && mode) {
        setData({
          connections: data.connections.map((item) =>
            item.id === id ? { ...item, mode, permissions } : item,
          ),
        });
        setDraft(undefined);
        setNotice("Planner access updated.");
      }
      if (action === "test")
        setNotice(
          "Planner connected. This test shares nothing with other apps.",
        );
      if (action === "revoke") {
        setData({
          connections: data.connections.filter((item) => item.id !== id),
        });
        setNotice("Access revoked.");
      }
    } catch {
      setError(
        "Couldn’t confirm this action. Check your connections and try again.",
      );
    }
    setBusy(undefined);
  }

  if (!data)
    return error ? (
      <>
        <p className="note" role="alert">
          {error}
        </p>
        {error !== expired && (
          <button className="btn" onClick={() => setRetry(retry + 1)}>
            Try again
          </button>
        )}
      </>
    ) : (
      <p className="note" role="status">
        Checking connections…
      </p>
    );

  if (reviewing && data.request) {
    const { name, redirectUri } = data.request;
    return (
      <div className="mc-content">
        <section>
          <h3>
            <bdi>{name}</bdi> wants to connect to your planner
          </h3>
          <p>
            The app provided this name. It’s unverified. Only approve if you
            started this request and recognize the return address.
          </p>
          <div className="mc-return">
            <strong>
              <bdi dir="ltr">{new URL(redirectUri).host}</bdi>
            </strong>
            <code dir="ltr">{redirectUri}</code>
          </div>
        </section>
        <Scope reviewing />
        <ModePicker
          client={data.request}
          mode={mode}
          choose={setMode}
          disabled={!!busy}
        />
        <AdditionalAccess
          client={data.request}
          selected={permissions}
          choose={setPermissions}
          disabled={!!busy}
        />
        <p>You can revoke access in Desk settings → Connections.</p>
        {error && <p role="alert">{error}</p>}
        <div className="mc-actions">
          <button className="btn" disabled={!!busy} onClick={() => act("deny")}>
            Deny
          </button>
          <button
            className="btn primary"
            disabled={!!busy}
            onClick={() => act("allow", undefined, mode, permissions)}
          >
            {permissions.length ? "Allow selected access" : permission[mode]}
          </button>
        </div>
      </div>
    );
  }

  return (
    <RowMotion
      className="mc-content"
      watch={[data, draft, notice, error]}
      selector="li"
      resize
    >
      <section>
        <h3>Connected apps</h3>
        {!data.connections.length && <p>No apps have access.</p>}
        <ul>
          {data.connections.map((grant) => {
            const selected =
              draft?.id === grant.id
                ? draft
                : {
                    id: grant.id,
                    mode: grant.mode,
                    permissions: grant.permissions ?? [],
                  };
            const changed =
              selected.mode !== grant.mode ||
              extraPermissions.some(
                (p) =>
                  selected.permissions.includes(p) !==
                  !!grant.permissions?.includes(p),
              );
            return (
              <li key={grant.id}>
                <div>
                  <strong>
                    <bdi>{grant.name}</bdi>
                  </strong>
                  <small>
                    <bdi dir="ltr">{new URL(grant.redirectUri).host}</bdi>
                  </small>
                  <small>
                    Connected {stamp(grant.createdAt, true)} · Expires{" "}
                    {stamp(grant.expiresAt)}
                  </small>
                </div>
                <button
                  className="btn small"
                  disabled={!!busy}
                  onClick={() => act("revoke", grant.id)}
                >
                  Revoke
                </button>
                <div className="mc-grant">
                  <ModePicker
                    client={grant}
                    editing
                    mode={selected.mode}
                    choose={(mode) => setDraft({ ...selected, mode })}
                    disabled={!!busy}
                  />
                  <AdditionalAccess
                    client={grant}
                    selected={selected.permissions}
                    choose={(permissions) =>
                      setDraft({ ...selected, permissions })
                    }
                    disabled={!!busy}
                  />
                  {!grant.available?.length && grant.changes && (
                    <p>
                      Reconnect from the app to add shelf or logging
                      permissions.
                    </p>
                  )}
                  {changed && (
                    <div className="mc-actions">
                      <button
                        className="btn small"
                        disabled={!!busy}
                        onClick={() => setDraft(undefined)}
                      >
                        Cancel
                      </button>
                      <button
                        className="btn small primary"
                        disabled={!!busy}
                        onClick={() =>
                          act(
                            "access",
                            grant.id,
                            selected.mode,
                            selected.permissions,
                          )
                        }
                      >
                        Save access
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {error && <p role="alert">{error}</p>}
      <div className="mc-test">
        <button className="btn" disabled={!!busy} onClick={() => act("test")}>
          <Radio size={16} /> {busy === "test" ? "Testing…" : "Test connection"}
        </button>
        <span role="status">{notice}</span>
      </div>
      <Scope reviewing={false} />
      <ServerAddress />
    </RowMotion>
  );
}
