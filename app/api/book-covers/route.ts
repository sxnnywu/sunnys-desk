import { z } from "zod";
import { authorized, json, sameOrigin } from "../../../server/access";
import {
  readDesk,
  readCoverEntries,
  readCoverIndex,
  mergeCoverEntries,
} from "../../../server/storage";
import {
  authorHint,
  booksIn,
  resolveCover,
} from "../../../server/coverUpdates";
import { lookupBookEditions } from "../../../server/bookLookup";
import { coverSchema } from "../../../lib/bookCovers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!sameOrigin(req) || !(await authorized())) return json({}, 403);
  try {
    // Accept one validator from the in-memory cache, even if a proxy marked
    // it weak during compression. Never forward a wildcard or list to Blob.
    const revision = req.headers
      .get("If-None-Match")
      ?.match(/^(?:W\/)?("[^"\s,]{1,200}")$/)?.[1];
    const index = await readCoverIndex(revision);
    if (!index)
      return new Response(null, {
        status: 304,
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
          ETag: revision!,
        },
      });
    const response = json({ entries: index.entries });
    response.headers.set("ETag", index.etag);
    return response;
  } catch {
    return json({}, 503);
  }
}
const title = z.string().trim().min(1).max(240);
const target = { id: z.string().min(1).max(1024), title };
const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("discover"), ...target }),
  z.strictObject({
    action: z.literal("search"),
    ...target,
    query: title.optional(),
  }),
  z.strictObject({
    action: z.literal("select"),
    ...target,
    cover: coverSchema.nullable(),
  }),
]);

export async function POST(req: Request) {
  if (!sameOrigin(req) || !(await authorized())) return json({}, 403);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return json({}, 400);
  const raw = await req.text();
  if (raw.length > 5000) return json({}, 413);
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({}, 400);
  }
  const parsed = command.safeParse(input);
  if (!parsed.success) return json({}, 400);
  const data = parsed.data;
  try {
    const current = async () =>
      booksIn((await readDesk()).record.document).find(
        (b) => b.id === data.id && b.title === data.title,
      );
    const book = await current();
    if (!book) return json({}, 409);
    if (data.action === "search") {
      const result = await lookupBookEditions(
        data.query ?? book.title,
        authorHint(book),
      );
      return json({ choices: result.choices });
    }
    if (data.action === "discover") {
      const hit = (await readCoverEntries()).find(
        (e) => e.id === book.id && e.title === book.title,
      );
      if (hit) return json({ entry: hit });
    }
    const entry =
      data.action === "select"
        ? { id: book.id, title: book.title, cover: data.cover, manual: true }
        : await resolveCover(book);
    if (data.action === "discover" && !(await current())) return json({}, 409);
    const updated = await mergeCoverEntries([entry]);
    return json({ entry: updated.find((b) => b.id === book.id) });
  } catch {
    return json({}, 503);
  }
}
