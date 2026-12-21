"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, LockKeyhole, Radio } from "lucide-react";
import { RowMotion } from "./RowMotion";
import "./connections.css";

type Client = { name: string; redirectUri: string };
type Grant = Client & { id: string; createdAt: string; expiresAt: string };
type Access = { connections: Grant[]; request?: Client };
type Action = "allow" | "deny" | "test" | "revoke";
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

function Scope({ reviewing }: { reviewing: boolean }) {
  return (
    <section className="mc-scope">
      <h3>
        <LockKeyhole size={15} /> Read only{reviewing && " · 30 days"}
      </h3>
      <p>
        Share planner titles, categories, times, status, deadlines, routines and
        free time on any date.
      </p>
      <p>
        Apps can’t make changes. Notes, logs, money and your shelf stay private.
      </p>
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

  async function act(action: Action, id?: string) {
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
        body: JSON.stringify({ action, request, id }),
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
            <bdi>{name}</bdi> wants to read your planner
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
        <p>You can revoke access in Desk settings → Connections.</p>
        {error && <p role="alert">{error}</p>}
        <div className="mc-actions">
          <button className="btn" disabled={!!busy} onClick={() => act("deny")}>
            Deny
          </button>
          <button
            className="btn primary"
            disabled={!!busy}
            onClick={() => act("allow")}
          >
            Allow read-only access
          </button>
        </div>
      </div>
    );
  }

  return (
    <RowMotion
      className="mc-content"
      watch={[data, notice, error]}
      selector="li"
      resize
    >
      <ServerAddress />
      <Scope reviewing={false} />
      <section>
        <h3>Connected apps</h3>
        {!data.connections.length && <p>No apps have access.</p>}
        <ul>
          {data.connections.map((grant) => (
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
            </li>
          ))}
        </ul>
      </section>
      {error && <p role="alert">{error}</p>}
      <div className="mc-test">
        <button className="btn" disabled={!!busy} onClick={() => act("test")}>
          <Radio size={16} /> {busy === "test" ? "Testing…" : "Test connection"}
        </button>
        <span role="status">{notice}</span>
      </div>
    </RowMotion>
  );
}
