import { readFileSync, writeFileSync } from "node:fs";
import { importNotion } from "../lib/notionImport.ts";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
const folder = resolve(process.env.DESK_LOCAL_DIR || ".desk-private");
const snapshot = JSON.parse(
  readFileSync(resolve(folder, "notion.json"), "utf8"),
);
const document = importNotion(snapshot);
const file = JSON.stringify({ version: randomUUID(), document });
const destination = resolve(folder, "desk.json");
writeFileSync(destination, file, { flag: "wx", mode: 0o600 });
const saved = JSON.parse(readFileSync(destination, "utf8"));
if (JSON.stringify(saved.document) !== JSON.stringify(document))
  throw new Error("Saved data differs");
console.log(
  "Verified local copy",
  document.imported,
  document.prefs.categories.length,
  "categories",
);
