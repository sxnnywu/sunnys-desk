import { z } from "zod";
import { safeShelfUrl, youtubeId, type Reading } from "./shelf.ts";

// The browser sends one public identifier, never the description or the
// original URL. The server validates it again before constructing a URL.
const podcast = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine(
    (title) =>
      /[\p{L}\p{N}]/u.test(title) &&
      !/[\p{Cc}@]|:\/\/|^www\.|^[\w.-]+\.[a-z]{2,}(?:\/|$)/iu.test(title),
  );

export const mediaSchema = z.discriminatedUnion("source", [
  z.strictObject({ source: z.literal("podcast"), id: podcast }),
  z.strictObject({
    source: z.literal("apple"),
    id: z.string().regex(/^[1-9]\d{1,14}$/),
  }),
  z.strictObject({
    source: z.literal("youtube"),
    id: z.string().regex(/^[\w-]{11}$/),
  }),
  z.strictObject({
    source: z.literal("wikipedia"),
    id: z
      .string()
      .max(200)
      .regex(/^[\p{L}\p{N}][\p{L}\p{N}_,().'-]*$/u),
  }),
  z.strictObject({
    source: z.literal("github"),
    id: z.string().regex(/^[\w-]{1,39}\/[\w-][\w.-]{0,99}$/),
  }),
  z.strictObject({
    source: z.literal("coursera"),
    id: z.string().regex(/^[a-z0-9-]{1,160}$/),
  }),
]);
export type MediaRef = z.infer<typeof mediaSchema>;

function publicLink(url: URL, show: boolean) {
  const host = url.hostname;
  const path = url.pathname.replace(/\/$/, "");
  if (show) {
    const id = host === "podcasts.apple.com" && path.match(/\/id(\d+)$/)?.[1];
    return id ? { source: "apple", id } : undefined;
  }
  const id = youtubeId(url);
  if (id) return { source: "youtube", id };
  if (host === "github.com" && /^\/[^/]+\/[^/]+$/.test(path))
    return { source: "github", id: path.slice(1) };
  if (/^(?:www\.)?coursera\.org$/.test(host) && path.startsWith("/learn/"))
    return { source: "coursera", id: path.slice(7) };
  if (host === "en.wikipedia.org" && path.startsWith("/wiki/")) {
    try {
      return { source: "wikipedia", id: decodeURIComponent(path.slice(6)) };
    } catch {
      return;
    }
  }
}

export function mediaRef(
  item: Pick<Reading, "category" | "title" | "description">,
): MediaRef | undefined {
  const show = item.category === "Podcasts";
  if (
    !show &&
    !["Videos", "Articles", "Courses", "Resources"].includes(
      item.category ?? "",
    )
  )
    return;
  const links =
    (item.description ?? "").match(/\bhttps?:\/\/[^\s<>"“”]+/gi) ?? [];
  for (const raw of [item.title, ...links]) {
    const href = safeShelfUrl(raw.replace(/[.,!?;:'’]+$/u, ""));
    if (!href) continue;
    const url = new URL(href);
    if (url.port) continue;
    const candidate = publicLink(url, show);
    if (candidate) {
      const ref = mediaSchema.safeParse(candidate);
      if (ref.success) return ref.data;
    }
  }
  if (show && podcast.safeParse(item.title).success)
    return { source: "podcast", id: item.title };
}
