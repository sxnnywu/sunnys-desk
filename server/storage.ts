import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  openSync,
  closeSync,
  unlinkSync,
  existsSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { localFolder } from "./access";
import type { ChangeHistory } from "./scheduleChanges";
import type { ExtraReceipt } from "./extraStorage";
import type { Item } from "../lib/planner";
import type { CoverEntry } from "../lib/bookCovers";
import { scheduleCoverUpdates } from "./coverUpdates";

type Store = "desk" | "connections" | "book-covers";
export type Stored = {
  document: unknown;
  version: string;
  history?: ChangeHistory;
  receipts?: ExtraReceipt[];
};
function localRead(dir: string, name: Store): Stored {
  const path = join(dir, name + ".json");
  if (name !== "desk" && !existsSync(path))
    return { document: null, version: "empty" };
  return JSON.parse(readFileSync(path, "utf8"));
}
function localRevision(path: string) {
  const info = statSync(path, { bigint: true });
  return `"${info.ino}-${info.mtimeNs}-${info.size}"`;
}
// The storage revision also changes for inbox-only mutations, which deliberately
// don't advance the optimistic concurrency version of the editable document.
async function readIfChanged(name: Store, revision?: string) {
  const folder = localFolder();
  if (folder) {
    const path = join(folder, name + ".json");
    if (name === "connections" || (name === "book-covers" && !existsSync(path)))
      return { record: localRead(folder, name), etag: undefined };
    // Local saves replace the file atomically. Check before reading so a
    // concurrent rename can at worst cause one extra read on the next poll.
    const etag = localRevision(path);
    return revision === etag ? null : { record: localRead(folder, name), etag };
  }
  const entry = await get(`workspace/${name}.json`, {
    access: "private",
    useCache: false,
    // Only forward a single opaque entity tag, never a list or wildcard.
    ifNoneMatch:
      revision && /^(?:"[^"\s,]{1,200}"|[\w.-]{1,200})$/.test(revision)
        ? revision
        : undefined,
    // Compressed responses can carry a weak ETag. A conditional write
    // needs the strong tag from the same read as the version we check.
    headers: { "Accept-Encoding": "identity" },
  });
  if (!entry)
    return { record: { document: null, version: "empty" }, etag: undefined };
  if (entry.statusCode === 304) return null;
  return {
    record: (await new Response(entry.stream).json()) as Stored,
    etag: entry.blob.etag,
  };
}
async function readStore(name: Store) {
  const result = await readIfChanged(name);
  if (!result) throw Error("Unexpected conditional response");
  return result;
}
// The storage ETag (or file lock) covers both the desk and its private inbox.
// A queue-only action advances the ETag but leaves the planner version alone.
type Mutation = (record: Stored) => Stored | null;
async function mutate(name: Store, change: Mutation) {
  const folder = localFolder();
  if (folder) {
    const lock = join(folder, name === "desk" ? "saving.lock" : name + ".lock");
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
      if (!next) return null;
      if (next === previous) return { record: next, etag: undefined };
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
      return {
        record: next,
        etag: name === "desk" ? localRevision(path) : undefined,
      };
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  } else {
    const { record, etag } = await readStore(name);
    const next = change(record);
    if (!next) return null;
    if (next === record) return { record, etag };
    try {
      const saved = await put(`workspace/${name}.json`, JSON.stringify(next), {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        ...(etag
          ? { ifMatch: etag, allowOverwrite: true }
          : { allowOverwrite: false }),
      });
      return { record: next, etag: saved.etag };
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
export const readDeskSince = (revision: string) =>
  readIfChanged("desk", revision);

// Cover metadata has an independent ETag. A late catalog response must never
// change the planner version, invalidate an undo, or replace a manual choice.
export async function readCoverEntries() {
  const { record } = await readStore("book-covers");
  return (record.document ?? []) as CoverEntry[];
}
export async function readCoverIndex(revision?: string) {
  const result = await readIfChanged("book-covers", revision);
  if (!result) return null;
  // A new desk has no cover blob yet. Use its empty version for HTTP only,
  // so the first write still creates the blob without an If-Match condition.
  const tag = result.etag || result.record.version;
  const etag = tag.startsWith('"') ? tag : `"${tag}"`;
  if (revision === etag) return null;
  return { etag, entries: (result.record.document ?? []) as CoverEntry[] };
}
export async function mergeCoverEntries(
  changes: CoverEntry[],
  removed: { id: string; title: string }[] = [],
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await mutate("book-covers", (current) => {
      const entries = new Map(
        ((current.document ?? []) as CoverEntry[]).map((e) => [e.id, e]),
      );
      let changed = false;
      for (const old of removed) {
        if (entries.get(old.id)?.title === old.title) {
          entries.delete(old.id);
          changed = true;
        }
      }
      for (const entry of changes) {
        const prev = entries.get(entry.id);
        if (
          !entry.manual &&
          prev?.title === entry.title &&
          (prev.manual || prev.cover)
        )
          continue;
        entries.set(entry.id, entry);
        changed = true;
      }
      return changed
        ? { version: randomUUID(), document: [...entries.values()] }
        : current;
    });
    if (result) return (result.record.document ?? []) as CoverEntry[];
  }
  throw Error("Concurrent cover update");
}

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

async function commitDesk(change: (record: Stored) => Stored) {
  // Re-run the *checks* against the winner if two writes raced. Caller must
  // still match the version it read, even if only the queue changed.
  for (let attempt = 0; attempt < 3; attempt++) {
    let previous: Stored | undefined;
    const next = await mutate("desk", (record) => {
      previous = record;
      return carryForward(record, change(record));
    });
    if (next) {
      if (
        previous &&
        previous.version !== next.record.version &&
        !localFolder()
      )
        scheduleCoverUpdates(previous.document, next.record.document);
      return next;
    }
  }
  throw Error("Concurrent save");
}

export async function mutateDesk(change: (record: Stored) => Stored) {
  return (await commitDesk(change)).record;
}

export async function updateDesk(document: unknown, expected: string) {
  const version = randomUUID();
  const next = await commitDesk((record) => {
    if (record.version !== expected) return record;
    const history = record.history && { requests: record.history.requests };
    return { document, version, history };
  });
  return next.record.version === version ? next : null;
}
export const readConnections = () => readStore("connections");
export const updateConnections = async (document: unknown, expected: string) =>
  (
    await mutate("connections", (record) =>
      record.version === expected ? { document, version: randomUUID() } : null,
    )
  )?.record.version;
