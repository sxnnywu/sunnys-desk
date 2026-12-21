import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { POST } from "../app/mcp/route";
import { clockAt } from "../lib/clock";
import type { Proposal } from "../lib/changeTypes";
import { addDays } from "../lib/planner";
import { localFolder } from "../server/access";
import { digest, type Grant } from "../server/mcpAuth";
import { decideChange } from "../server/scheduleChanges";
import { readDesk, updateDesk } from "../server/storage";
import type { readRoutines } from "../server/routineTools";

// Execute the actual MCP route against synthetic files, without a server,
// browser, real token, or access to the user's planner.
const token = "sd_" + "a".repeat(43);
const grant: Grant = {
  id: "fixture",
  name: "Example",
  redirectUri: "http://127.0.0.1:5123/callback",
  resource: "http://127.0.0.1:3238/mcp",
  clientHash: "unshared",
  createdAt: "2027-03-01",
  expiresAt: "2099-03-01",
  changes: true,
  mode: "direct",
  active: {
    accessHash: digest(token),
    until: Date.now() + 600000,
    generation: 1,
  },
};
const tomorrow = addDays(clockAt(new Date()).today, 1);
const yesterday = addDays(tomorrow, -2);
const document = {
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { look: { theme: "timeline" }, categories: [], favorites: [] },
  data: {
    items: [
      {
        id: "PRIVATE_SOURCE",
        title: "PRIVATE_TITLE",
        kind: "event",
        date: tomorrow,
        category: "Calendar",
        start: 720,
        end: 780,
        google: {
          source: "import",
          calendarId: "PRIVATE_CAL",
          eventId: "PRIVATE_EVENT",
        },
      },
    ],
    logs: [{ title: "PRIVATE_LOG" }],
    series: [],
    boundaries: [],
  },
};
const definition = {
  title: "Reading",
  category: "General",
  since: tomorrow,
  period: "weekly",
  count: 1,
  minutes: 30,
  time: "10:00",
  strategy: "front",
  priority: "normal",
  carry: false,
};
const create = { action: "create", routine: definition, plan: true };
type Result = ReturnType<typeof readRoutines>;
type Receipt = Proposal & { version: string; requestId: string };

async function synthetic(run: () => Promise<void>) {
  const dir = test.info().outputPath();
  const { DESK_MODE, DESK_LOCAL_DIR } = process.env;
  try {
    process.env.DESK_MODE = "local";
    process.env.DESK_LOCAL_DIR = dir;
    expect(localFolder()).toBe(dir);
    writeFileSync(
      join(dir, "desk.json"),
      JSON.stringify({ version: "initial", document }),
    );
    writeFileSync(
      join(dir, "connections.json"),
      JSON.stringify({ version: "test", document: [grant] }),
    );
    await run();
  } finally {
    if (DESK_MODE === undefined) delete process.env.DESK_MODE;
    else process.env.DESK_MODE = DESK_MODE;
    if (DESK_LOCAL_DIR === undefined) delete process.env.DESK_LOCAL_DIR;
    else process.env.DESK_LOCAL_DIR = DESK_LOCAL_DIR;
  }
}

function rpc(method: string, params: object) {
  return POST(
    new Request(grant.resource, {
      method: "POST",
      headers: {
        Host: new URL(grant.resource).host,
        Authorization: "Bearer " + token,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
    }),
  );
}

async function call(name: string, args: object, invalid = false) {
  const response = await rpc("tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const { result } = await response.json();
  expect(JSON.stringify(result)).not.toMatch(
    /PRIVATE_|accessHash|clientHash|routineRecords|requestKey|routineKey|routine-[a-f0-9]{8}-/,
  );
  expect(!!result.isError, JSON.stringify(result.content)).toBe(invalid);
  return result.structuredContent;
}
const read = async (date = tomorrow): Promise<Result> =>
  call("get_flexible_routines", { date });
const propose = async (
  requestId: string,
  version: string,
  command: object,
  invalid = false,
): Promise<Receipt> =>
  call("propose_routine_change", { requestId, version, command }, invalid);
const decide = async (
  p: Receipt,
  action: "approve" | "undo" | "dismiss" = "approve",
) => decideChange({ id: p.id, version: p.version, action }, [grant]);

test("routine tools are discoverable with existing scopes and reject read-only writes", async () => {
  await synthetic(async () => {
    writeFileSync(
      join(test.info().outputPath(), "connections.json"),
      JSON.stringify({
        version: "readonly",
        document: [{ ...grant, changes: false, mode: "read" }],
      }),
    );
    const { result } = await (await rpc("tools/list", {})).json();
    for (const name of ["get_flexible_routines", "propose_routine_change"]) {
      const readOnlyHint = name === "get_flexible_routines";
      const scopes = readOnlyHint
        ? ["planner:read"]
        : ["planner:read", "planner:changes"];
      expect(result.tools).toContainEqual(
        expect.objectContaining({
          name,
          annotations: expect.objectContaining({ readOnlyHint }),
          _meta: expect.objectContaining({
            securitySchemes: [{ type: "oauth2", scopes }],
          }),
        }),
      );
    }
    expect((await read()).routines).toEqual([]);
    const refused = await rpc("tools/call", {
      name: "propose_routine_change",
      arguments: { requestId: "example", version: "initial", command: create },
    });
    expect(refused.status).toBe(403);
    expect((await readDesk()).record.history).toBeUndefined();
  });
});

test("routine access stays scoped, proposals retry safely and undo restores rules plus blocks", async () => {
  await synthetic(async () => {
    await call("get_flexible_routines", { historyDays: 91 }, true);
    await propose("unsafe", "initial", { ...create, direct: true }, true);
    await propose(
      "unsafe",
      "initial",
      { ...create, routine: { ...definition, count: 0 } },
      true,
    );
    await propose(
      "unsafe",
      "initial",
      {
        ...create,
        routine: { ...definition, subtypes: [{ name: "A", count: 2 }] },
      },
      true,
    );
    const p = await propose("add", "initial", create);
    expect(p).toMatchObject({ direct: false, status: "pending" });
    expect(p.preview[0].after?.details).toContain("1 × 30m · weekly");
    expect(p.preview[1].after?.start).toBe("10:00");
    expect((await read()).routines).toEqual([]);
    expect((await propose("add", "initial", create)).id).toBe(p.id);
    await propose("add", "initial", { ...create, plan: false }, true);
    await expect(
      decideChange({ id: p.id, version: p.version, action: "approve" }, []),
    ).rejects.toThrow(/permission/);
    const applied = await decide(p);
    const current = await read();
    expect(current.routines[0].progress).toMatchObject({
      required: 1,
      completed: 0,
      scheduled: 1,
      unallocatedMinutes: 0,
    });
    const row = current.routines[0].occurrences[0];
    await call(
      "apply_schedule_change",
      {
        version: current.version,
        requestId: "bypass",
        change: { action: "delete", date: row.block!.date, id: row.block!.id },
      },
      true,
    );
    await propose(
      "conflict",
      current.version,
      {
        action: "move",
        date: tomorrow,
        id: row.id,
        toDate: tomorrow,
        start: "12:15",
        end: "12:45",
      },
      true,
    );
    const retry = await propose("add", "initial", create);
    expect(retry).toMatchObject({
      id: p.id,
      version: applied.version,
      status: "applied",
      canUndo: true,
    });
    const restored = await decide(retry, "undo");
    expect(restored.document).toEqual(document);
    expect(
      (await call("get_schedule_change", { requestId: "add" })).status,
    ).toBe("undone");
  });
});

test("future edits replace the pending definition and undo restores its original blocks", async () => {
  await synthetic(async () => {
    const since = addDays(tomorrow, 35);
    const routine = { ...definition, since };
    await decide(await propose("new", "initial", { ...create, routine }));
    const before = await read(since);
    const current = before.routines[0];
    const change = await propose("update", before.version, {
      action: "edit",
      routineId: current.id,
      routine: { ...current.definition, title: "Study", minutes: 45 },
    });
    expect(change.preview[0].before).toMatchObject({
      id: current.id,
      date: since,
    });
    expect(change.preview[0].after).toMatchObject({
      title: "Study",
      date: since,
    });
    expect(change.preview[1].before?.id).toBe(current.occurrences[0].block?.id);
    expect(change.preview[1].after).toBeNull();
    const applied = await decide(change);
    const updated = await read(since);
    expect(updated.routines).toHaveLength(1);
    expect(updated.routines[0].id).toBe(change.preview[0].after?.id);
    expect(updated.routines[0].progress?.outstanding).toBe(1);
    await decide({ ...change, version: applied.version }, "undo");
    expect((await read(since)).routines).toEqual(before.routines);
  });
});

test("a miss and replanning are atomic, historical completion is separate, and new rules stale pending decisions", async () => {
  await synthetic(async () => {
    const routine = {
      ...definition,
      title: "Journal",
      since: yesterday,
      period: "daily",
      carry: true,
    };
    await decide(
      await propose("journal", "initial", { action: "create", routine }),
    );
    const d = await read(yesterday);
    const id = d.routines[0].occurrences[0].id;
    const complete = await propose("write", d.version, {
      action: "complete",
      id,
      date: yesterday,
    });
    await decide(complete);
    expect((await read(yesterday)).routines[0].occurrences[0]).toMatchObject({
      status: "completed",
      first: yesterday,
      completedOn: addDays(yesterday, 1),
    });
    const current = await read();
    expect(current.routines[0].history[0]).toMatchObject({
      first: yesterday,
      required: 1,
      completed: 1,
    });
    const next = current.routines[0].occurrences[0];
    const p = await propose("miss", current.version, {
      action: "miss",
      rebalance: true,
      id: next.id,
      date: tomorrow,
    });
    expect(p.status).toBe("pending");
    expect((await read()).routines[0].progress?.missed).toBe(0);
    const approved = await decide(p);
    expect((await read()).routines[0].progress).toMatchObject({
      missed: 1,
      scheduled: 1,
      completed: 0,
    });
    const undo = await decide({ ...p, version: approved.version }, "undo");
    expect((await read()).routines[0].progress).toMatchObject({
      missed: 0,
      scheduled: 0,
      completed: 0,
    });
    const edit = await propose("edit", undo.version, {
      action: "edit",
      routineId: current.routines[0].id,
      routine: { ...routine, minutes: 40 },
    });
    expect(edit.preview[0].after?.details).toContain("1 × 40m · daily");
    const doc = (await readDesk()).record.document as {
      data: { routines: object[] };
    };
    doc.data.routines[0] = { ...doc.data.routines[0], minutes: 20 };
    const version = await updateDesk(doc, edit.version);
    expect(
      (await call("get_schedule_change", { requestId: "edit" })).status,
    ).toBe("stale");
    await expect(decide({ ...edit, version: version! })).rejects.toThrow(
      /changed/,
    );
  });
});
