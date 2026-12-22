"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { mediaRef } from "../lib/shelfMedia";
import type { Reading } from "../lib/shelf";
import { MediaIllustration } from "./MediaIllustration";
import "./shelf-media.css";

type Props = { item: Reading; live: boolean };
type Preview = { blob: Blob; appleId: string | null };
type Entry = { task: Promise<Preview | null>; expires: number };

// Memory only. A session change reloads the desk. The key changes with the
// show title or public identifier, independent of planner edits and tags.
const images = new Map<string, Entry>();
async function request(key: string): Promise<Preview | null> {
  const res = await fetch("/api/shelf-media", {
    method: "POST",
    body: key,
    headers: { "x-desk": "1", "content-type": "application/json" },
    signal: AbortSignal.timeout(8500),
  });
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/"))
    return null;
  return {
    blob: await res.blob(),
    appleId: res.headers.get("x-apple-podcast-id"),
  };
}

function cached(key: string) {
  const hit = images.get(key);
  if (hit && hit.expires > Date.now()) return hit.task;
  const entry = {
    task: request(key).catch(() => null),
    expires: Date.now() + 3 * 3600_000,
  };
  entry.task.then((data) => {
    if (!data) entry.expires = Date.now() + 60_000;
  });
  images.set(key, entry);
  if (images.size > 64) images.delete(images.keys().next().value!);
  return entry.task;
}

function useMedia({ item, live }: Props, lazy: boolean) {
  const host = useRef<HTMLSpanElement>(null);
  const key = live ? JSON.stringify(mediaRef(item)) : undefined;
  const [loaded, setLoaded] = useState<{ key: string; image: Preview }>();
  useEffect(() => {
    if (!key) return;
    let closed = false;
    function acquire() {
      void cached(key!).then((image) => {
        if (!closed && image) setLoaded({ key: key!, image });
      });
    }
    if (lazy && host.current && typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (!closed && entries.some((e) => e.isIntersecting)) {
            observer.disconnect();
            acquire();
          }
        },
        { rootMargin: "96px 0px" },
      );
      observer.observe(host.current);
      return () => {
        closed = true;
        observer.disconnect();
      };
    }
    acquire();
    return () => {
      closed = true;
    };
  }, [key, lazy]);
  return {
    host,
    image: loaded && loaded.key === key ? loaded.image : undefined,
    key,
  };
}

// Authentication is handled in the POST above. Never send saved URLs to the
// optimizer, and leave the illustration visible until a valid image decodes.
function ImageLayer({ blob }: { blob: Blob }) {
  const [src, setSrc] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return src ? (
    <Image
      fill
      unoptimized
      alt=""
      loading="lazy"
      decoding="async"
      src={src}
      style={{ objectFit: "cover", opacity: loaded ? 1 : 0 }}
      onLoad={(event) =>
        setLoaded(
          event.currentTarget.naturalWidth > 8 &&
            event.currentTarget.naturalHeight > 8,
        )
      }
      onError={() => setLoaded(false)}
    />
  ) : null;
}

export function ShelfMedia(props: Props) {
  const { host, image, key } = useMedia(props, true);
  return (
    <span
      className="shelf-media"
      ref={host}
      aria-hidden="true"
      data-square={props.item.category === "Podcasts" || undefined}
    >
      <MediaIllustration item={props.item} />
      {image && <ImageLayer key={key} blob={image.blob} />}
      {props.item.category === "Videos" && (
        <svg className="shelf-media-play" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="16" fill="#fffdf4" opacity=".95" />
          <path d="M12 9l11 7-11 7Z" fill="#362e2a" />
        </svg>
      )}
    </span>
  );
}

export function ShowSource(props: Props) {
  const { image } = useMedia(props, false);
  const id = image?.appleId;
  return id && /^\d+$/.test(id) ? (
    <a
      className="shelf-media-source"
      href={"https://podcasts.apple.com/podcast/id" + id}
      target="_blank"
      rel="noopener noreferrer"
    >
      Apple Podcasts ↗
    </a>
  ) : null;
}
