import { readFileSync } from "node:fs";
import { put, get } from "@vercel/blob";
import { validDesk } from "../lib/deskFormat.ts";

// Only initialize a new, empty, private store. The production token lives
// in the deployment environment, never in a browser or source file.
const key = "workspace/desk.json";
async function copy() {
  const payload = readFileSync(".desk-private/desk.json", "utf8");
  const initial = JSON.parse(payload);
  if (!validDesk(initial.document) || !initial.version)
    throw Error("invalid record");
  const existing = await get(key, { access: "private", useCache: false });
  if (existing) {
    if (
      existing.statusCode === 200 &&
      (await new Response(existing.stream).text()) === payload
    ) {
      console.log("Private copy already matches.");
      return;
    }
    throw Error("existing record");
  }
  const created = await put(key, payload, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: false,
    contentType: "application/json",
  });
  const result = await get(key, { access: "private", useCache: false });
  if (
    !result ||
    result.statusCode !== 200 ||
    (await new Response(result.stream).text()) !== payload
  )
    throw Error("mismatch");
  const anon = await fetch(created.url, { redirect: "manual" });
  if (anon.ok) throw Error("public response");
  console.log(
    "Verified exact private copy",
    initial.document.data.items.length,
    "items. Anonymous read status",
    anon.status,
  );
}
if (!process.env.BLOB_READ_WRITE_TOKEN)
  throw Error("No production store credential.");
try {
  await copy();
} catch (error) {
  console.error(
    "Private storage check failed",
    error.name,
    [
      "existing record",
      "invalid record",
      "mismatch",
      "public response",
    ].includes(error.message)
      ? error.message
      : "provider error",
  );
  process.exitCode = 1;
}
