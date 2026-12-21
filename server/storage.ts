import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  openSync,
  closeSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { localFolder } from "./access";

const object = "workspace/desk.json";
export type Stored = { document: unknown; version: string };
function localRead(dir: string): Stored {
  return JSON.parse(readFileSync(join(dir, "desk.json"), "utf8"));
}
export async function readDesk(forUpdate = false) {
  const folder = localFolder();
  if (folder) return { record: localRead(folder), etag: undefined };
  const entry = await get(object, {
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
export async function updateDesk(document: unknown, expected: string) {
  const folder = localFolder();
  const next = { version: randomUUID(), document };
  const raw = JSON.stringify(next);
  if (folder) {
    const lock = join(folder, "saving.lock");
    let fd;
    try {
      fd = openSync(lock, "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return null;
      throw error;
    }
    try {
      const previous = localRead(folder);
      if (previous.version !== expected) return null;
      const path = join(folder, "desk.json");
      const temp = join(folder, next.version + ".tmp");
      writeFileSync(temp, raw, { mode: 0o600, flag: "wx", flush: true });
      writeFileSync(join(folder, "previous.json"), JSON.stringify(previous), {
        mode: 0o600,
      });
      renameSync(temp, path);
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  } else {
    const { record, etag } = await readDesk(true);
    if (record.version !== expected) return null;
    try {
      await put(object, raw, {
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
        (!etag && (await readDesk()).record.version !== expected)
      )
        return null;
      throw error;
    }
  }
  return next.version;
}
