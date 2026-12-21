// Local-only walkthrough. Never open or modify the user's desk or grants.
import { mkdtempSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { addDays, seed, TODAY } from "../lib/planner.ts";
import { clockAt, DEFAULT_TIME_ZONE } from "../lib/clock.ts";

const folder = mkdtempSync(join(tmpdir(), "sunnys-mcp-sample-"));
const start = clockAt(new Date()).today;
const shift = (date) =>
  addDays(start, (Date.parse(date) - Date.parse(TODAY)) / 86400000);
const items = seed
  .filter((item) => item.kind !== "routine")
  .map((item) => ({
    ...item,
    date: shift(item.date),
    due: item.due && shift(item.due),
    completed:
      item.completed &&
      shift(item.completed.slice(0, 10)) + item.completed.slice(10),
  }));
const document = {
  schema: 1,
  timeZone: DEFAULT_TIME_ZONE,
  data: { items, logs: [], series: [], boundaries: [] },
  prefs: {
    look: { theme: "timeline", mode: "split", editor: "inline" },
    favorites: [],
    categories: [],
  },
};
writeFileSync(
  join(folder, "desk.json"),
  JSON.stringify({ version: randomUUID(), document }),
  { mode: 0o600, flag: "wx" },
);
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3239",
  ],
  {
    env: { ...process.env, DESK_MODE: "local", DESK_LOCAL_DIR: folder },
    stdio: "inherit",
  },
);
console.log(
  "Sample only · http://127.0.0.1:3239/?live=1 · http://127.0.0.1:3239/mcp",
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.kill(signal));
server.once("exit", (code) => {
  process.exitCode = code ?? 0;
});
