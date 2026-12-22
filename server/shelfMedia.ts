import { z } from "zod";
import type { MediaRef } from "../lib/shelfMedia";

type Thumbnail = { url: string; appleId?: string };
const userAgent = "SunnysDesk/1.0 (https://github.com/sxnnywu/sunnys-desk)";

// Bound decoded stream size even for compressed or chunked responses.
async function bounded(response: Response, limit: number) {
  if (
    !response.ok ||
    !response.body ||
    Number(response.headers.get("content-length")) > limit
  ) {
    await response.body?.cancel();
    throw Error("Preview unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw Error("Preview too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function catalog(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    redirect: "error",
    signal,
    headers: { "User-Agent": userAgent },
    next: { revalidate: 86400 },
  });
  return JSON.parse(new TextDecoder().decode(await bounded(response, 256_000)));
}

const appleResults = z.object({
  results: z.array(
    z.object({
      collectionId: z.int().positive(),
      kind: z.string(),
      collectionName: z.string(),
      artistName: z.string().optional(),
      trackCount: z.number().optional(),
      artworkUrl600: z.string().optional(),
      artworkUrl100: z.string().optional(),
    }),
  ),
});

const folded = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("&", " and ")
    .replace(/['’]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

async function show(
  ref: MediaRef,
  signal: AbortSignal,
): Promise<Thumbnail | undefined> {
  const slug =
    ref.source === "apple"
      ? "lookup?id=" + ref.id
      : "search?media=podcast&entity=podcast&limit=10&term=" +
        encodeURIComponent(ref.id);
  const { results } = appleResults.parse(
    await catalog("https://itunes.apple.com/" + slug, signal),
  );
  const matches = results.filter(
    (row) =>
      row.kind === "podcast" &&
      (ref.source === "apple"
        ? String(row.collectionId) === ref.id
        : folded(row.collectionName) === folded(ref.id)),
  );
  // Apple can list multiple feeds from the same publisher, or an established
  // show followed by one-off namesakes. Keep its top-ranked exact match in
  // those cases. A show link disambiguates otherwise competing shows.
  const row = matches[0];
  if (!row) return;
  const publisher = folded(row.artistName ?? "");
  if (
    matches
      .slice(1)
      .some(
        (other) =>
          !(publisher && publisher === folded(other.artistName ?? "")) &&
          !((row.trackCount ?? 0) >= 10 && other.trackCount === 1),
      )
  )
    return;
  const raw = row.artworkUrl600 ?? row.artworkUrl100;
  if (!raw) return;
  const url = new URL(raw);
  if (
    !/^https:\/\/is\d{1,2}-ssl\.mzstatic\.com$/.test(url.origin) ||
    !/^\/image\/thumb\/[\w./%~-]+\/(?:100|600)x(?:100|600)bb\.jpg$/.test(
      url.pathname,
    )
  )
    return;
  return {
    url:
      url.origin + url.pathname.replace(/\/\d+x\d+bb\.jpg$/, "/300x300bb.jpg"),
    appleId: String(row.collectionId),
  };
}

async function preview(
  ref: MediaRef,
  signal: AbortSignal,
): Promise<Thumbnail | undefined> {
  switch (ref.source) {
    case "podcast":
    case "apple":
      return show(ref, signal);
    case "youtube":
      return { url: "https://i.ytimg.com/vi/" + ref.id + "/mqdefault.jpg" };
    case "github":
      return { url: "https://opengraph.githubassets.com/1/" + ref.id };
    case "wikipedia": {
      const data = await catalog(
        "https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=pageimages&pithumbsize=400&titles=" +
          encodeURIComponent(ref.id),
        signal,
      );
      const page = z
        .object({
          query: z.object({
            pages: z.array(
              z.object({
                thumbnail: z.object({ source: z.string() }).optional(),
              }),
            ),
          }),
        })
        .parse(data).query.pages[0];
      if (!page?.thumbnail) return;
      const image = new URL(page.thumbnail.source);
      if (
        [
          "https://upload.wikimedia.org",
          "https://thumb.wikimedia.org",
        ].includes(image.origin) &&
        /^\/wikipedia\/(?:en|commons)\/thumb\/.+\.(?:jpe?g|png|webp)$/i.test(
          image.pathname,
        )
      )
        return { url: image.origin + image.pathname };
      return;
    }
    case "coursera": {
      const data = await catalog(
        "https://www.coursera.org/api/courses.v1?q=slug&fields=photoUrl&slug=" +
          ref.id,
        signal,
      );
      const course = z
        .object({
          elements: z.array(
            z.object({ slug: z.string(), photoUrl: z.string() }),
          ),
        })
        .parse(data)
        .elements.find((c) => c.slug === ref.id);
      // The catalog may wrap the original bucket URL in a general-purpose
      // image proxy. Resolve only the known public course-photo bucket.
      const path = course?.photoUrl.match(
        /https:\/\/coursera-course-photos\.s3\.amazonaws\.com\/([\w%./~-]+\.(?:png|jpe?g|webp))(?:\?|$)/i,
      )?.[1];
      if (path)
        return {
          url: "https://coursera-course-photos.s3.amazonaws.com/" + path,
        };
    }
  }
}

// Only constructed HTTPS requests to known providers. Neither redirects
// nor response cookies, script, SVG, referrers or arbitrary URLs pass through.
export async function readMedia(ref: MediaRef) {
  const signal = AbortSignal.timeout(6500);
  const target = await preview(ref, signal);
  if (!target) return;
  const res = await fetch(target.url, {
    signal,
    redirect: "error",
    cache: "no-store",
    headers: { "User-Agent": userAgent },
  });
  const type = res.headers.get("content-type")?.split(";")[0].trim();
  if (!type || !/^image\/(?:jpeg|png|webp)$/.test(type)) {
    await res.body?.cancel();
    return;
  }
  const bytes = await bounded(res, 512 * 1024);
  const signature = Buffer.from(bytes.subarray(0, 12)).toString("hex");
  if (
    type === "image/jpeg"
      ? !signature.startsWith("ffd8ff")
      : type === "image/png"
        ? !signature.startsWith("89504e470d0a1a0a")
        : !/^52494646.{8}57454250$/.test(signature)
  )
    return;
  return { bytes, type, appleId: target.appleId };
}
