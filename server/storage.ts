import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  openSync,
  closeSync,
  unlinkSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { localFolder } from "./access";
import type { ChangeHistory } from "./scheduleChanges";
import type { ExtraReceipt } from "./extraStorage";
import type { Item } from "../lib/planner";

type Store = "desk" | "connections";
export type Stored = {
  document: unknown;
  version: string;
  history?: ChangeHistory;
  receipts?: ExtraReceipt[];
};
function localRead(dir: string, name: Store): Stored {
  const path = join(dir, name + ".json");
  if (name === "connections" && !existsSync(path))
    return { document: null, version: "empty" };
  return JSON.parse(readFileSync(path, "utf8"));
}
async function readStore(name: Store, forUpdate = false) {
  const folder = localFolder();
  if (folder) return { record: localRead(folder, name), etag: undefined };
  const entry = await get(`workspace/${name}.json`, {
    access: "private",
    useCache: false,
    // Compressed responses can carry a weak ETag. A conditional write
    // needs the strong tag from the same read as the version we check.
    headers: forUpdate ? { "Accept-Encoding": "identity" } : undefined,
  });
  if (!entry)
    return { record: { document: null, version: "empty" }, etag: undefined };
  if (entry.statusCode !== 200) throw Error("Unavailable");
  return {
    record: (await new Response(entry.stream).json()) as Stored,
    etag: entry.blob.etag,
  };
}
// The storage ETag (or file lock) covers both the desk and its private inbox.
// A queue-only action advances the ETag but leaves the planner version alone.
type Mutation = (record: Stored) => Stored | null;
async function mutate(name: Store, change: Mutation) {
  const folder = localFolder();
  if (folder) {
    const lock = join(
      folder,
      name === "desk" ? "saving.lock" : "connections.lock",
    );
    let fd;
    try {
      fd = openSync(lock, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return null;
      throw error;
    }
    try {
      const previous = localRead(folder, name);
      const next = change(previous);
      if (!next || next === previous) return next;
      const path = join(folder, name + ".json");
      const temp = join(folder, randomUUID() + ".tmp");
      writeFileSync(temp, JSON.stringify(next), {
        mode: 0o600,
        flag: "wx",
        flush: true,
      });
      if (name === "desk" && next.version !== previous.version)
        writeFileSync(join(folder, "previous.json"), JSON.stringify(previous), {
          mode: 0o600,
        });
      renameSync(temp, path);
      return next;
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  } else {
    const { record, etag } = await readStore(name, true);
    const next = change(record);
    if (!next || next === record) return next;
    try {
      await put(`workspace/${name}.json`, JSON.stringify(next), {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        ...(etag
          ? { ifMatch: etag, allowOverwrite: true }
          : { allowOverwrite: false }),
      });
      return next;
    } catch (error) {
      if (
        error instanceof BlobPreconditionFailedError ||
        (!etag && (await readStore(name)).record.version !== record.version)
      )
        return null;
      throw error;
    }
  }
}

// Grants live outside desk snapshots so restoring a backup cannot restore access.
export const readDesk = () => readStore("desk");

// Outgoing links can be assigned or removed after the planner save. Keep
// Google's incoming events (including their source identity) in the comparison.
function scheduleRows(items: Item[]) {
  return JSON.stringify(
    items.map((item) =>
      item.google?.source === "published"
        ? { ...item, google: undefined }
        : item,
    ),
  );
}

// A new version invalidates proposals on the affected days. Keep independent
// requests reviewable after a style change, a log entry or a different day's
// edit. Approval still recomputes the exact diff against the current document.
function carryForward(previous: Stored, next: Stored) {
  if (!next.receipts && previous.receipts)
    next = { ...next, receipts: previous.receipts };
  if (previous.version === next.version || !next.history) return next;
  type Desk = {
    data: {
      items: Item[];
      series: unknown;
      boundaries: unknown;
      schedule?: unknown;
      routines?: unknown;
      routineRecords?: unknown;
    };
    prefs: { categories: unknown };
  };
  const before = previous.document as Desk;
  const after = next.document as Desk;
  const dependencies = (doc: Desk) =>
    JSON.stringify([
      doc.data.series,
      doc.data.boundaries,
      doc.data.schedule,
      doc.data.routines ?? [],
      doc.data.routineRecords ?? [],
      doc.prefs.categories,
    ]);
  const sameRules = dependencies(before) === dependencies(after);
  const sameItems =
    sameRules &&
    scheduleRows(before.data.items) === scheduleRows(after.data.items);
  const requests = next.history.requests.map((entry) => {
    if (
      entry.status !== "pending" ||
      entry.base !== previous.version ||
      (!entry.changes && !entry.command)
    )
      return entry;
    // Routine placement considers a whole period. Carry the request through
    // non-planner saves only, including outgoing calendar link updates.
    if (sameItems) return { ...entry, base: next.version };
    if (!entry.changes) return { ...entry, command: undefined };
    const dates = new Set(
      entry.changes.flatMap((c) => [c.date, c.toDate ?? c.date]),
    );
    const affected = (doc: Desk) =>
      scheduleRows(
        doc.data.items.filter(
          (item) =>
            dates.has(item.date) ||
            (item.occurrence && dates.has(item.occurrence)),
        ),
      );
    if (sameRules && affected(before) === affected(after))
      return { ...entry, base: next.version };
    return { ...entry, changes: undefined };
  });
  const undo =
    sameItems && !next.history.undo
      ? previous.history?.undo
      : next.history.undo;
  return { ...next, history: { requests, undo } };
}

export async function mutateDesk(change: (record: Stored) => Stored) {
  // Re-run the *checks* against the winner if two writes raced. Caller must
  // still match the version it read, even if only the queue changed.
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = await mutate("desk", (record) =>
      carryForward(record, change(record)),
    );
    if (next) return next;
  }
  throw Error("Concurrent save");
}

export async function updateDesk(document: unknown, expected: string) {
  const version = randomUUID();
  const next = await mutateDesk((record) => {
    if (record.version !== expected) return record;
    const history = record.history && { requests: record.history.requests };
    return { document, version, history };
  });
  return next.version === version ? version : null;
}
export const readConnections = () => readStore("connections");
export const updateConnections = async (document: unknown, expected: string) =>
  (
    await mutate("connections", (record) =>
      record.version === expected ? { document, version: randomUUID() } : null,
    )
  )?.version;
