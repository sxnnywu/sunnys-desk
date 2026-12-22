// Open Library may redirect a single cover request through several hosts.
// Key by the original public image URL so a hit skips that entire chain.
// Google Books uses the browser HTTP cache directly (no CORS access).
export const thumbnailStore = "desk-openlibrary-thumbnails-v1";
const limit = 96;
const maxBytes = 256 * 1024;
export type Thumbnail = {
  blob: Blob;
  loaded?: () => void;
  failed?: () => void;
};
type Result = Thumbnail | "missing" | undefined;
const active = new Map<string, Promise<Result>>();
let pruneTimer: number;
export async function clearThumbnails() {
  try {
    await window.caches?.delete(thumbnailStore);
  } catch {
    // Storage can be unavailable in a private or restricted browser.
  }
}

async function save(cache: Cache, url: string, blob: Blob, until: number) {
  await cache.put(
    url,
    new Response(blob, { headers: { "x-expires": String(until) } }),
  );
  // Prune once after a burst of image loads, oldest first.
  window.clearTimeout(pruneTimer);
  pruneTimer = window.setTimeout(() => {
    void cache
      .keys()
      .then((keys) =>
        Promise.all(keys.slice(0, -limit).map((key) => cache.delete(key))),
      )
      .catch(() => {});
  }, 300);
}

async function load(url: string): Promise<Result> {
  if (!window.caches) return;
  const cache = await window.caches.open(thumbnailStore);
  const hit = await cache.match(url);
  const discard = () => void cache.delete(url).catch(() => {});
  if (hit) {
    if (Number(hit.headers.get("x-expires")) > Date.now())
      return { blob: await hit.blob(), failed: discard };
    await cache.delete(url);
  }
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return "missing";
  const type = response.headers.get("content-type")?.split(";")[0];
  if (!type || !/^image\/(jpeg|png|webp|avif)$/.test(type)) return;
  const blob = await response.blob();
  const control = response.headers.get("cache-control") ?? "";
  const seconds = Number(control.match(/\bmax-age=(\d+)/i)?.[1] ?? 0);
  const until = Date.now() + Math.min(seconds, 10800) * 1000;
  if (
    !seconds ||
    /no-store|no-cache|private/i.test(control) ||
    blob.size > maxBytes
  )
    return { blob };
  let saved = false;
  return {
    blob,
    // Don't store broken images or blank 1px provider responses.
    loaded() {
      if (saved) return;
      saved = true;
      void save(cache, url, blob, until).catch(() => {});
    },
  };
}

export function thumbnail(url: string) {
  const pending = active.get(url);
  if (pending) return pending;
  const task = load(url).finally(() => active.delete(url));
  active.set(url, task);
  return task;
}
