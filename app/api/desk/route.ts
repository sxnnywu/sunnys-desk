import { randomUUID } from "node:crypto";
import { z } from "zod";
import { scheduleClock, type Schedule } from "../../../lib/schedule";
import { emptyExtras, type ExtrasData } from "../../../lib/extrasData";
import {
  authorized,
  challenge,
  configured,
  localFolder,
  sameOrigin,
  json,
} from "../../../server/access";
import { readDesk, readDeskSince, updateDesk } from "../../../server/storage";
import {
  createReading,
  createSchema,
  deleteReading,
  manageTag,
  migrateShelf,
  patchSchema,
  tagSchema,
  updateReading,
  type Reading,
} from "../../../lib/shelf";
import { validDesk } from "../../../lib/deskFormat";
import { getDay, isPlannerDate } from "../../../lib/plannerRead";
import { pendingCount } from "../../../server/scheduleChanges";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!sameOrigin(req)) return json({}, 403);
  if (!localFolder() && !configured()) return json({ setup: true }, 503);
  if (!(await authorized())) return challenge();
  const dates = new URL(req.url).searchParams.getAll("date");
  if (dates.length > 1 || (dates.length && !isPlannerDate(dates[0])))
    return json(
      { error: "Choose one calendar date in YYYY-MM-DD format." },
      400,
    );
  try {
    const includePending = req.headers.get("x-include-pending") === "1";
    const base = req.headers.get("x-current-version");
    const revision = req.headers.get("x-desk-revision");
    const result =
      !dates.length && includePending && base && revision
        ? await readDeskSince(revision)
        : await readDesk();
    if (!result)
      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
      });
    const { record, etag } = result;
    // Capacity and active items change with the clock even when the
    // underlying document version is unchanged.
    if (dates.length)
      return json({
        ...getDay(record.document, dates[0]),
        version: record.version,
      });
    const inbox = includePending
      ? { pendingCount: pendingCount(record), revision: etag }
      : {};
    if (base === record.version) return json({ unchanged: true, ...inbox });
    // Return a canonical snapshot without rewriting private data on a read.
    const doc = record.document as { extras?: Record<string, unknown> } | null;
    if (doc?.extras) Object.assign(doc.extras, migrateShelf(doc.extras));
    return json({
      version: record.version,
      document: record.document,
      local: !!localFolder(),
      ...inbox,
    });
  } catch {
    return json({ unavailable: true }, 503);
  }
}

// The dashboard syncs full snapshots. Owner clients can also send a single
// Shelf edit against the same desk version without resubmitting other data.
const id = z.string().min(1);
const shelfEdit = z.strictObject({
  version: z.string().min(1),
  shelf: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), item: createSchema }),
    z.strictObject({ action: z.literal("update"), id, patch: patchSchema }),
    z.strictObject({ action: z.literal("delete"), id }),
    z.strictObject({ action: z.literal("collection"), change: tagSchema }),
  ]),
});
type Desk = { data: { schedule?: Schedule }; extras?: ExtrasData };

async function write(req: Request) {
  if (!sameOrigin(req) || !(await authorized())) return json({}, 403);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return json({}, 415);
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 3500000) return json({}, 413);
  let request;
  try {
    request = JSON.parse(raw);
  } catch {
    return json({}, 400);
  }
  if (typeof request?.version !== "string") return json({}, 400);
  try {
    let document: Desk;
    let item: Reading | undefined;
    if (req.method === "PATCH") {
      const edit = shelfEdit.safeParse(request);
      if (!edit.success) return json({ error: "Invalid Shelf edit." }, 400);
      const { record } = await readDesk();
      if (record.version !== request.version)
        return json({ conflict: true }, 409);
      if (!validDesk(record.document)) return json({ unavailable: true }, 503);
      const original = record.document as Desk;
      const extras = {
        ...emptyExtras,
        ...original.extras,
        ...migrateShelf(original.extras),
      };
      const today = scheduleClock(original.data.schedule).today;
      const command = edit.data.shelf;
      switch (command.action) {
        case "create":
          item = createReading(extras, command.item, randomUUID(), today);
          break;
        case "update":
          item = updateReading(extras, command.id, command.patch, today);
          break;
        case "delete":
          deleteReading(extras, command.id);
          break;
        case "collection":
          manageTag(extras, command.change);
          break;
      }
      document = { ...original, extras };
    } else {
      if (!validDesk(request.document)) return json({}, 400);
      document = request.document;
      if (document.extras)
        Object.assign(document.extras, migrateShelf(document.extras));
    }
    if (Buffer.byteLength(JSON.stringify(document)) > 3500000)
      return json({}, 413);
    const saved = await updateDesk(document, request.version);
    if (!saved) return json({ conflict: true }, 409);
    // Start the next conditional read at this write, including any pending
    // requests carried forward by the transaction. Never expose the history.
    return json({
      version: saved.record.version,
      revision: saved.etag,
      pendingCount: pendingCount(saved.record),
      item,
    });
  } catch (error) {
    if (error instanceof RangeError) return json({ error: error.message }, 400);
    return json({ unavailable: true }, 503);
  }
}
export { write as PUT, write as PATCH };
