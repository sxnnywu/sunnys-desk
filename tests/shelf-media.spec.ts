import { expect, test } from "@playwright/test";
import { POST } from "../app/api/shelf-media/route";
import { mediaRef } from "../lib/shelfMedia";

const origin = "http://127.0.0.1:3238";
const headers = {
  origin,
  "x-desk": "1",
  host: "127.0.0.1:3238",
  "content-type": "application/json",
};
const api = (value: unknown, overrides?: Record<string, string>) =>
  POST(
    new Request(origin + "/api/shelf-media", {
      method: "POST",
      headers: { ...headers, ...overrides },
      body: JSON.stringify(value),
    }),
  );
const realFetch = globalThis.fetch,
  env = process.env;
const requests: Request[] = [],
  responses: Response[] = [];
const jpeg = () =>
  new Response(new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), {
    headers: { "content-type": "image/jpeg" },
  });
const artwork =
  "https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/2f/ab/show.jpg/600x600bb.jpg";
const show = {
  collectionId: 321456,
  kind: "podcast",
  collectionName: "Meadow & Song",
  artworkUrl600: artwork,
};
const podcastRef = { source: "podcast", id: "Meadow and Song" };

test.beforeEach(() => {
  requests.length = responses.length = 0;
  process.env = {
    NODE_ENV: "test",
    DESK_MODE: "local",
    DESK_LOCAL_DIR: test.info().outputPath(),
  };
  globalThis.fetch = async (input, init) => {
    requests.push(new Request(input, init));
    const response = responses.shift();
    if (!response) throw new Error("Unexpected media lookup");
    return response;
  };
});
test.afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = env;
});

test("only public media IDs and podcast titles leave the browser", () => {
  const clip = "https://youtu.be/abcdefghij1?si=PRIVATE";
  const item = {
    category: "Videos" as const,
    title: "A private title",
    description: "PRIVATE NOTES\n" + clip,
  };
  expect(mediaRef(item)).toEqual({ source: "youtube", id: "abcdefghij1" });
  expect(mediaRef({ category: "Videos", title: clip })).toEqual({
    source: "youtube",
    id: "abcdefghij1",
  });
  expect(mediaRef({ ...item, category: "Journal prompts" })).toBeUndefined();
  expect(mediaRef({ ...item, category: "Books" })).toBeUndefined();
  expect(
    mediaRef({
      ...item,
      category: "Podcasts",
      description:
        "https://podcasts.apple.com/ca/podcast/show/id321456?i=PRIVATE",
    }),
  ).toEqual({ source: "apple", id: "321456" });
  expect(
    mediaRef({ ...item, category: "Podcasts", title: podcastRef.id }),
  ).toEqual(podcastRef);
  expect(
    mediaRef({
      category: "Podcasts",
      title: "https://example.test/?private=1",
    }),
  ).toBeUndefined();
  expect(
    mediaRef({ category: "Podcasts", title: "example.test" }),
  ).toBeUndefined();
  for (const description of [
    "https://github.com.bad.test/owner/repo",
    "file:///private/desk",
    "https://owner:pwd@github.com/name/repo",
    "https://example.test/articles/one",
    "https://en.wikipedia.org/wiki/%FF",
    "https://github.com:8443/user/repo",
  ])
    expect(
      mediaRef({ ...item, category: "Resources", description }),
    ).toBeUndefined();
});

test("thumbnail proxy requires the owner, a same-origin request and an allowlisted identifier", async () => {
  expect((await api(podcastRef, { "x-desk": "0" })).status).toBe(403);
  expect(
    (await api(podcastRef, { origin: "https://example.test" })).status,
  ).toBe(403);
  expect(
    (await api({ source: "youtube", id: "https://example.test/im.png" }))
      .status,
  ).toBe(400);
  expect(
    (
      await api({
        source: "github",
        id: "owner/repo",
        url: "https://example.test/abc",
      })
    ).status,
  ).toBe(400);
  expect((await api({ source: "coursera", id: "not/a/slug" })).status).toBe(
    400,
  );
  expect(
    (await api({ source: "podcast", id: "https://example.test/abc" })).status,
  ).toBe(400);
  expect((await api({ source: "youtube", id: "A".repeat(3000) })).status).toBe(
    413,
  );
  delete process.env.DESK_MODE;
  expect((await api(podcastRef)).status).toBe(403);
  expect(requests).toHaveLength(0);
});

test("exact Apple Podcasts matches return bounded, attributed images without forwarding cookies", async () => {
  responses.push(Response.json({ results: [show] }), jpeg());
  const result = await api(podcastRef, { cookie: "session=PRIVATE" });
  expect(result.status).toBe(200);
  expect(result.headers.get("x-apple-podcast-id")).toBe("321456");
  expect(result.headers.get("content-type")).toBe("image/jpeg");
  expect(result.headers.get("cache-control")).toContain("private");
  const search = new URL(requests[0].url);
  expect(search.origin).toBe("https://itunes.apple.com");
  expect(search.searchParams.get("term")).toBe(podcastRef.id);
  expect(requests[1].url).toBe(artwork.replace("600x600", "300x300"));
  for (const r of requests) {
    expect(r.headers.has("cookie")).toBe(false);
    expect(r.redirect).toBe("error");
  }
  responses.push(Response.json({ results: [show] }), jpeg());
  expect((await api({ source: "apple", id: "321456" })).status).toBe(200);
  expect(requests[2].url).toBe("https://itunes.apple.com/lookup?id=321456");
});

test("repeated publisher feeds and one-off copies preserve the top show", async () => {
  const top = { ...show, artistName: "Public Radio", trackCount: 130 };
  const alternate = { ...top, collectionId: 123, trackCount: 76 };
  const other = { ...alternate, artistName: "Another Studio" };
  for (const row of [alternate, { ...other, trackCount: 1 }]) {
    responses.push(Response.json({ results: [top, row] }), jpeg());
    const image = await api(podcastRef);
    expect(image.headers.get("x-apple-podcast-id")).toBe("321456");
  }
  responses.push(Response.json({ results: [top, other] }));
  expect((await api(podcastRef)).status).toBe(404);
});

test("unclear shows and untrusted cover URLs stay illustrated", async () => {
  for (const results of [
    [{ ...show, collectionName: "Not a match" }],
    [show, { ...show, collectionId: 123 }],
    [
      {
        ...show,
        artworkUrl600: artwork.replace("mzstatic.com", "mzstatic.com.bad.test"),
      },
    ],
  ]) {
    responses.push(Response.json({ results }));
    expect((await api(podcastRef)).status).toBe(404);
  }
  expect(requests).toHaveLength(3);
});

test("the proxy does not serve HTML, masquerading SVGs or oversized images", async () => {
  const video = { source: "youtube", id: "abcdefghij1" };
  responses.push(
    new Response("not a preview"),
    new Response("<svg/>", { headers: { "content-type": "image/png" } }),
    new Response(new Uint8Array(540000), {
      headers: { "content-type": "image/jpeg" },
    }),
    jpeg(),
  );
  for (const status of [404, 404, 503, 200])
    expect((await api(video)).status).toBe(status);
  expect(requests.map((r) => r.url)).toEqual(
    Array(4).fill("https://i.ytimg.com/vi/abcdefghij1/mqdefault.jpg"),
  );
});

test("resource previews are constructed only from known public links and image hosts", async () => {
  const wiki =
    "https://upload.wikimedia.org/wikipedia/commons/thumb/e/ef/Leaf.jpg/500px-Leaf.jpg";
  const course =
    "https://coursera-course-photos.s3.amazonaws.com/abc/Photo.jpg";
  responses.push(
    Response.json({
      query: { pages: [{ thumbnail: { source: wiki + "?tracking=1" } }] },
    }),
    jpeg(),
    Response.json({
      elements: [
        {
          slug: "watercolor",
          photoUrl: "https://example.test/imageproxy/" + course,
        },
      ],
    }),
    jpeg(),
    jpeg(),
  );
  const lookup = async (description: string) =>
    api(mediaRef({ category: "Resources", title: "Example", description }));
  expect(
    (await lookup("https://en.wikipedia.org/wiki/Leaf?x=PRIVATE")).status,
  ).toBe(200);
  expect(
    (await lookup("https://www.coursera.org/learn/watercolor?x=PRIVATE"))
      .status,
  ).toBe(200);
  expect((await lookup("https://github.com/owner/repo?x=PRIVATE")).status).toBe(
    200,
  );
  expect(requests[1].url).toBe(wiki);
  expect(requests[3].url).toBe(course);
  expect(requests[4].url).toBe(
    "https://opengraph.githubassets.com/1/owner/repo",
  );
  expect(requests.every((r) => !r.url.includes("PRIVATE"))).toBe(true);
});
