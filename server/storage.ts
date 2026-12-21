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

type Store = "desk" | "connections";
export type Stored = { document: unknown; version: string };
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
async function updateStore(name: Store, document: unknown, expected: string) {
  const folder = localFolder();
  const next = { version: randomUUID(), document };
  const raw = JSON.stringify(next);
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
      if (previous.version !== expected) return null;
      const path = join(folder, name + ".json");
      const temp = join(folder, next.version + ".tmp");
      writeFileSync(temp, raw, { mode: 0o600, flag: "wx", flush: true });
      if (name === "desk")
        writeFileSync(join(folder, "previous.json"), JSON.stringify(previous), {
          mode: 0o600,
        });
      renameSync(temp, path);
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  } else {
    const { record, etag } = await readStore(name, true);
    if (record.version !== expected) return null;
    try {
      await put(`workspace/${name}.json`, raw, {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        ...(etag
          ? { ifMatch: etag, allowOverwrite: true }
          : { allowOverwrite: false }),
      });
    } catch (error) {
      if (
        error instanceof BlobPreconditionFailedError ||
        (!etag && (await readStore(name)).record.version !== expected)
      )
        return null;
      throw error;
    }
  }
  return next.version;
}

// Grants live outside desk snapshots so restoring a backup cannot restore access.
export const readDesk = () => readStore("desk");
export const updateDesk = (document: unknown, expected: string) =>
  updateStore("desk", document, expected);
export const readConnections = () => readStore("connections");
export const updateConnections = (document: unknown, expected: string) =>
  updateStore("connections", document, expected);
