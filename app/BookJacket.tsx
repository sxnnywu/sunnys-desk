"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { Search, Images } from "lucide-react";
import { coverUrl, type BookCover, type CoverEntry } from "../lib/bookCovers";
import type { Reading } from "../lib/shelf";
import { BookPlaceholder } from "./BookPlaceholder";
import { clearThumbnails, thumbnail, type Thumbnail } from "./thumbnailCache";
import "./bookJacket.css";

const endpoint = "/api/book-covers";
// This is a single-owner desk. Keep the index in this page's memory only.
// Sign-out reloads the page. Never persist book titles in browser storage.
type Index = { entries: Map<string, CoverEntry>; tag?: string };
let snapshot: Index | undefined;

async function request<T>(body: object, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(22000);
  const res = await fetch(endpoint, {
    method: "POST",
    cache: "no-store",
    headers: { "x-desk": "1", "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) throw Error("Cover lookup unavailable");
  return res.json();
}
const Covers = createContext<{
  live: boolean;
  entries: Map<string, CoverEntry>;
  accept: (entry: CoverEntry) => void;
}>({ live: false, entries: new Map(), accept: () => {} });

export function BookCovers({
  live,
  books,
  children,
}: {
  live: boolean;
  books: Reading[];
  children: ReactNode;
}) {
  const [entries, setEntries] = useState<Map<string, CoverEntry>>(() =>
    live && snapshot ? snapshot.entries : new Map(),
  );
  const [ready, setReady] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const read = useRef<AbortController | null>(null);
  const accept = useCallback((entry: CoverEntry) => {
    const previous = snapshot?.entries.get(entry.id);
    if (!entry.manual && previous?.manual && previous.title === entry.title)
      return;
    // A single entry isn't a complete snapshot. Revalidate from scratch
    // next time so we also get changes made elsewhere during this write.
    const entries = new Map(snapshot?.entries).set(entry.id, entry);
    snapshot = { entries };
    setEntries(entries);
    if (entry.manual) channel.current?.postMessage("updated");
  }, []);
  const needIndex = live && books.length > 0;
  useEffect(() => {
    if (!needIndex) return;
    async function refresh() {
      if (document.hidden) return;
      read.current?.abort();
      const controller = (read.current = new AbortController());
      try {
        const before = snapshot;
        const tag = before?.tag;
        const response = await fetch(endpoint, {
          cache: "no-store",
          headers: { "x-desk": "1", ...(tag && { "If-None-Match": tag }) },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(22000),
          ]),
        });
        if (controller.signal.aborted) return;
        if (response.status === 403 || response.status === 401) {
          snapshot = undefined;
          setEntries(new Map());
          setReady(false);
          void clearThumbnails();
          return;
        }
        if (!response.ok && response.status !== 304) return;
        const data: { entries: CoverEntry[] } | null =
          response.status === 304 ? null : await response.json();
        if (controller.signal.aborted) return;
        // A selection can finish before even the first index read. Repeat
        // that read to keep the selection and fill in the rest of the shelf.
        if (snapshot !== before) {
          void refresh();
          return;
        }
        if (data) {
          snapshot = {
            entries: new Map(data.entries.map((e) => [e.id, e])),
            tag: response.headers.get("ETag") ?? undefined,
          };
        }
        if (snapshot) {
          setEntries(snapshot.entries);
          setReady(true);
        }
      } catch {
        /* The illustrated jackets also work offline. */
      }
    }
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("book-covers");
      channel.current.onmessage = refresh;
    }
    void refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      read.current?.abort();
      channel.current?.close();
      channel.current = null;
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [needIndex]);

  // The initial write normally finishes discovery after sending its response.
  // Ask for missing entries one at a time, only while the bookshelf is open.
  const missing = books.find((b) => entries.get(b.id)?.title !== b.title);
  const id = missing?.id,
    title = missing?.title;
  useEffect(() => {
    if (!ready || !id || !title || !live) return;
    const controller = new AbortController();
    let timer: number,
      attempts = 0;
    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden || !navigator.onLine || controller.signal.aborted)
        return;
      timer = window.setTimeout(load, Math.min(30000, 2500 * 2 ** attempts));
    }
    async function load() {
      if (document.hidden || !navigator.onLine) return;
      try {
        const { entry } = await request<{ entry: CoverEntry }>(
          { action: "discover", id, title },
          controller.signal,
        );
        if (
          !controller.signal.aborted &&
          entry.id === id &&
          entry.title === title
        )
          accept(entry);
      } catch {
        if (++attempts < 4) schedule();
      }
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("online", schedule);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("online", schedule);
    };
  }, [live, ready, id, title, accept]);
  const value = useMemo(
    () => ({ entries, accept, live }),
    [entries, accept, live],
  );
  return <Covers.Provider value={value}>{children}</Covers.Provider>;
}
function useCover(item: Reading) {
  const { entries } = useContext(Covers);
  const entry = entries.get(item.id);
  return entry?.title === item.title ? entry.cover : undefined;
}
export function BookJacket({ item }: { item: Reading }) {
  const cover = useCover(item);
  const url = cover ? coverUrl(cover) : undefined;
  return (
    <span className="bj-jacket" aria-hidden="true">
      {url ? (
        <JacketImage
          key={url}
          url={url}
          title={item.title}
          cache={cover?.source === "openlibrary"}
        />
      ) : (
        <BookPlaceholder title={item.title} />
      )}
    </span>
  );
}

function JacketImage({
  url,
  title,
  cache,
}: {
  url: string;
  title: string;
  cache: boolean;
}) {
  const [src, setSrc] = useState(cache ? undefined : url);
  const [loaded, setLoaded] = useState(false);
  const result = useRef<Thumbnail | undefined>(undefined);
  useEffect(() => {
    if (!cache) return;
    let closed = false;
    let objectUrl: string | undefined;
    // A missing Cache API, denied storage or CORS must never prevent a
    // normal image load. A confirmed 404 can keep its illustration.
    void thumbnail(url)
      .then((image) => {
        if (closed || image === "missing") return;
        result.current = image;
        if (image) objectUrl = URL.createObjectURL(image.blob);
        setSrc(objectUrl ?? url);
      })
      .catch(() => {
        if (!closed) setSrc(url);
      });
    return () => {
      closed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [cache, url]);
  function failed() {
    result.current?.failed?.();
    setLoaded(false);
    setSrc(undefined);
  }
  return (
    <>
      {!loaded && <BookPlaceholder title={title} />}
      {src && (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          style={{ opacity: loaded ? 1 : 0 }}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth <= 8) return failed();
            setLoaded(true);
            result.current?.loaded?.();
          }}
          onError={failed}
        />
      )}
    </>
  );
}

export function BookCoverPicker({ item }: { item: Reading }) {
  const current = useCover(item);
  const { live, accept } = useContext(Covers);
  const [query, setQuery] = useState(item.title);
  const [choices, setChoices] = useState<BookCover[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), [item.id, item.title]);
  if (!live) return null;
  const book = { id: item.id, title: item.title };
  async function search() {
    if (!query.trim()) return;
    task.current?.abort();
    const controller = (task.current = new AbortController());
    setOpen(true);
    setBusy(true);
    setError("");
    setChoices(undefined);
    try {
      const data = await request<{ choices: BookCover[] }>(
        { ...book, action: "search", query: query.trim() },
        controller.signal,
      );
      if (!controller.signal.aborted) setChoices(data.choices);
    } catch {
      if (!controller.signal.aborted)
        setError("Couldn’t reach the catalog. Try again.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function choose(cover: BookCover | null) {
    setBusy(true);
    setError("");
    try {
      const { entry } = await request<{ entry: CoverEntry }>({
        ...book,
        action: "select",
        cover,
      });
      accept(entry);
      setOpen(false);
      setChoices(undefined);
    } catch {
      setError(
        "Couldn’t save this cover. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="bj-picker">
      <div className="bj-about">
        <span>
          {current?.author}
          {current && (
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={
                current.source === "openlibrary"
                  ? "https://openlibrary.org/search?q=" +
                    encodeURIComponent(current.title)
                  : "https://books.google.com/books?id=" + current.id
              }
            >
              {current.source === "openlibrary"
                ? "Open Library"
                : "Google Books"}
            </a>
          )}
        </span>
        <button
          type="button"
          className="bs-quiet"
          aria-expanded={open}
          onClick={() => {
            if (open) {
              task.current?.abort();
              setOpen(false);
              setBusy(false);
            } else void search();
          }}
        >
          <Images size={15} />
          {open ? "Close covers" : "Change cover"}
        </button>
      </div>
      {open && (
        <>
          <div className="bj-query">
            <input
              aria-label="Search cover by title"
              maxLength={240}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void search();
                }
              }}
            />
            <button
              type="button"
              className="ex-ghost"
              aria-label="Find covers"
              disabled={busy || !query.trim()}
              onClick={search}
            >
              <Search size={16} />
            </button>
          </div>
          {busy && <p role="status">Checking covers…</p>}
          {error && <p role="alert">{error}</p>}
          {choices?.length === 0 && (
            <p>No matching covers. Try a shorter title.</p>
          )}
          <div className="bj-choices">
            {choices?.map((c, i) => (
              <button
                type="button"
                disabled={busy}
                key={c.source + c.id}
                aria-pressed={
                  current?.id === c.id && current?.source === c.source
                }
                onClick={() => void choose(c)}
                aria-label={["Choose cover " + (i + 1), c.title, c.author]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <img
                  src={coverUrl(c)}
                  alt=""
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={(e) => {
                    const parent = e.currentTarget.parentElement;
                    if (parent) parent.hidden = true;
                  }}
                />
                <span>{c.title}</span>
                <small>{c.author}</small>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={busy}
            className="bs-quiet"
            onClick={() => void choose(null)}
          >
            Use illustrated cover
          </button>
        </>
      )}
    </div>
  );
}
