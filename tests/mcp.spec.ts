import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test, type Page } from "@playwright/test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { ChangeMode, Proposal } from "../lib/changeTypes";
import type { getDay } from "../lib/plannerRead";
import type { dayPlan, weekBrief } from "../server/planningTools";
import { emptyExtras, type Reading } from "../lib/extrasData";
import { migrateShelf } from "../lib/shelf";
import {
  extraPermissions,
  permissionLabels,
  type ExtraPermission,
} from "../lib/extraPermissions";

test.skip(
  process.env.DESK_STORAGE_TESTS !== "1" || process.env.DESK_MCP_TESTS !== "1",
  "Requires a dedicated, disposable local MCP server.",
);
test.use({ storageState: { cookies: [], origins: [] } });

const date = "2099-03-01";
const marker = "synthetic-storage-check";
const scope = "planner:read";
const editScope = scope + " planner:changes";

function sample(reservation = 45) {
  const block = (id: string, start: number, end: number | null) => ({
    id,
    date,
    title: "Plan " + start,
    category: "Example",
    kind: "task",
    start,
    end,
  });
  return {
    schema: 1,
    timeZone: "America/Toronto",
    data: {
      items: [
        {
          ...block(marker, 480, null),
          source: {
            id: "PRIVATE_ID",
            url: "https://www.notion.so/PRIVATE_URL",
            notes: "PRIVATE_NOTES",
          },
        },
        block("work", 660, 990),
        block("call", 1020, 1080),
        block("dinner", 1140, 1230),
        block("prep", 1290, 1320),
        {
          ...block("reading", 0, null),
          start: null,
          kind: "flex",
          minutes: reservation,
        },
      ],
      logs: [{ id: "log", date, title: "PRIVATE_MEAL", meal: "Meal" }],
      series: [],
      boundaries: [],
    },
    extras: {
      ...migrateShelf({
        shelf: [
          { id: "book", title: "PRIVATE_BOOK", kind: "Book", status: "Saved" },
        ],
      }),
      money: { entries: [{ label: "PRIVATE_EXPENSE" }] },
    },
    prefs: {
      look: { theme: "timeline", mode: "split" },
      favorites: [],
      categories: [{ name: "Example", color: "#abc123" }],
    },
  };
}

// Confirm both processes see the same synthetic file before any authorization
// or write. Refuse the normal local desk, symlinks and other test directories.
async function isolatedDesk(page: Page, origin: string) {
  const folder = realpathSync(process.env.DESK_LOCAL_DIR || ".");
  if (
    !["http://127.0.0.1:3238", "http://localhost:3238"].includes(origin) ||
    !/^\/private\/tmp\/desk-mcp\.[a-zA-Z0-9_-]+$/.test(folder) ||
    readdirSync(folder, { withFileTypes: true }).some((file) =>
      file.isSymbolicLink(),
    )
  )
    throw Error("Use an isolated local desk-mcp.* folder and port 3238.");
  const file = join(folder, "desk.json");
  const previous = join(folder, "previous.json");
  if (!existsSync(file) && !existsSync(previous))
    writeFileSync(
      file,
      JSON.stringify({ version: randomUUID(), document: sample() }),
      {
        mode: 0o600,
        flag: "wx",
      },
    );
  const read = (path: string) => {
    const record = JSON.parse(readFileSync(path, "utf8"));
    if (record?.document?.data?.items?.[0]?.id !== marker)
      throw Error("Refusing to use a non-test desk.");
    return record;
  };
  if (existsSync(previous)) read(previous);
  const initial = read(file);
  const headers = { "x-desk": "1", origin, "sec-fetch-site": "same-origin" };
  const probe = await page.request.get("/api/desk", {
    headers: { ...headers, "x-current-version": initial.version },
    maxRedirects: 0,
  });
  expect(probe.status()).toBe(200);
  expect((await probe.json()).unchanged).toBe(true);
  let version = initial.version;
  async function save(document: unknown) {
    const res = await page.request.put("/api/desk", {
      headers,
      data: { version, document },
      maxRedirects: 0,
    });
    expect(res.status()).toBe(200);
    version = (await res.json()).version;
  }
  return {
    save,
    headers,
    restore: async () => {
      // Other clients may have applied edits since our last owner save.
      // Reassert the synthetic marker before resetting the disposable desk.
      version = read(file).version;
      await save(initial.document);
      // The web API must preserve private request history. Restore the original
      // test envelope separately to keep later storage tests independent.
      const saved = read(file);
      if (saved.history || saved.receipts) {
        expect(saved.version).toBe(version);
        const temp = join(folder, randomUUID() + ".tmp");
        writeFileSync(temp, JSON.stringify({ ...initial, version }), {
          mode: 0o600,
          flag: "wx",
        });
        renameSync(temp, file);
      }
    },
  };
}

async function connect(
  page: Page,
  origin: string,
  name: string,
  port: number,
  mode: ChangeMode = "read",
  features: ExtraPermission[] = [],
  selected: ExtraPermission[] = features,
) {
  const redirect_uri = "http://127.0.0.1:" + port + "/callback";
  const resource = origin + "/mcp";
  const requested = [mode === "read" ? scope : editScope, ...features].join(
    " ",
  );
  const registration = await page.request.post("/oauth/register", {
    data: {
      client_name: name,
      token_endpoint_auth_method: "none",
      redirect_uris: [redirect_uri],
      scope: requested,
    },
    maxRedirects: 0,
  });
  expect(registration.status()).toBe(201);
  const { client_id } = await registration.json();
  const state = randomUUID();
  const verifier = randomBytes(32).toString("base64url");
  const authorization = await page.request.get("/oauth/authorize", {
    maxRedirects: 0,
    params: {
      client_id,
      redirect_uri,
      resource,
      state,
      scope: requested,
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    },
  });
  expect(authorization.status()).toBe(303);
  const location = new URL(authorization.headers().location, origin);
  expect(location.origin).toBe(origin);
  expect(location.searchParams.get("connect")).toBeTruthy();
  // Only the callback is intercepted. The actual consent and token endpoints run.
  await page.route(redirect_uri + "**", (route) =>
    route.fulfill({ body: "Connected" }),
  );
  await page.goto(location.href);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByText(redirect_uri, { exact: true })).toBeVisible();
  for (const feature of features) {
    const box = page.getByRole("checkbox", {
      name: permissionLabels[feature],
      exact: true,
    });
    await expect(box).not.toBeChecked();
    if (selected.includes(feature)) await box.check();
  }
  if (mode !== "read") {
    const access = page.getByLabel("Planner access", { exact: true });
    await expect(access).toHaveValue("read");
    await access.selectOption(mode);
  }
  const allow = {
    read: "Allow read-only access",
    propose: "Allow proposals",
    direct: "Allow direct edits",
  };
  await page
    .getByRole("button", {
      name: selected.length ? "Allow selected access" : allow[mode],
      exact: true,
    })
    .click();
  await page.waitForURL(redirect_uri + "**");
  const callback = new URL(page.url()).searchParams;
  expect(callback.get("state")).toBe(state);
  expect(callback.get("code")).toBeTruthy();
  const exchange = await page.request.post("/oauth/token", {
    maxRedirects: 0,
    form: {
      grant_type: "authorization_code",
      client_id,
      redirect_uri,
      resource,
      code: callback.get("code")!,
      code_verifier: verifier,
    },
  });
  expect(exchange.status()).toBe(200);
  const token = await exchange.json();
  expect(token.scope).toBe(requested);
  const client = new Client({ name, version: "1.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: {
        headers: { Authorization: "Bearer " + token.access_token },
      },
    }),
  );
  return client;
}

test("two independently approved clients read the same planner and can be revoked separately", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const desk = await isolatedDesk(page, origin);
  const document = sample();
  const clients: Client[] = [];
  const day = (client: Client) =>
    client.callTool({ name: "get_day", arguments: { date } });
  await desk.save(document);
  try {
    const first = await connect(page, origin, "Atlas", 43101);
    clients.push(first);
    const second = await connect(page, origin, "Birch", 43102);
    clients.push(second);
    for (const client of clients) {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual([
        "apply_schedule_change",
        "find_learning_items",
        "find_open_windows",
        "get_day",
        "get_flexible_routines",
        "get_schedule_change",
        "get_schedule_settings",
        "get_time_summary",
        "get_week_brief",
        "list_shelf_collections",
        "log_meal",
        "log_transaction",
        "manage_shelf_collection",
        "propose_routine_change",
        "propose_schedule_change",
        "propose_schedule_settings",
        "save_learning_item",
        "suggest_day_plan",
        "update_learning_item",
      ]);
      const schemas = Object.fromEntries(
        tools.map((tool) => [tool.name, tool.inputSchema]),
      );
      expect(schemas.save_learning_item.required?.slice().sort()).toEqual([
        "requestId",
        "title",
      ]);
      expect(schemas.save_learning_item.properties).not.toHaveProperty(
        "hasNotes",
      );
      expect(schemas.update_learning_item.properties).toMatchObject({
        appendNotes: expect.any(Object),
        addTags: expect.any(Object),
        queuePosition: expect.any(Object),
      });
      expect(schemas.find_learning_items.properties).toMatchObject({
        id: expect.any(Object),
        view: expect.any(Object),
        finishedFrom: expect.any(Object),
        minRating: expect.any(Object),
      });
      for (const tool of tools) {
        const advanced =
          tool.name.endsWith("_schedule_change") ||
          tool.name === "propose_schedule_settings" ||
          tool.name === "propose_routine_change";
        const feature =
          tool.name.endsWith("_learning_item") ||
          tool.name === "find_learning_items" ||
          tool.name.includes("_shelf_collection")
            ? "shelf:manage"
            : tool.name === "log_transaction"
              ? "money:log"
              : tool.name === "log_meal"
                ? "meals:log"
                : undefined;
        expect(tool.annotations).toMatchObject({
          readOnlyHint: feature
            ? tool.name === "find_learning_items" ||
              tool.name === "list_shelf_collections"
            : !advanced || tool.name === "get_schedule_change",
          destructiveHint:
            tool.name === "apply_schedule_change" ||
            tool.name === "update_learning_item" ||
            tool.name === "manage_shelf_collection",
          idempotentHint: true,
          openWorldHint:
            tool.name === "save_learning_item" ||
            tool.name === "update_learning_item",
        });
        expect(tool._meta?.securitySchemes).toEqual([
          {
            type: "oauth2",
            scopes: feature
              ? [scope, feature]
              : advanced
                ? editScope.split(" ")
                : [scope],
          },
        ]);
        if (advanced || feature) {
          await expect(
            client.callTool({ name: tool.name, arguments: {} }),
          ).rejects.toMatchObject({ code: 403 });
        }
      }
      const result = await day(client);
      expect(result.structuredContent).toMatchObject({
        date,
        unclaimedMinutes: 165,
        reservedMinutes: 45,
        items: expect.arrayContaining([
          expect.objectContaining({
            title: "Plan 480",
            end: "11:00",
            endInferred: true,
          }),
        ]),
      });
      expect(JSON.stringify(result)).not.toMatch(
        /PRIVATE_|synthetic-storage-check|notion\.so/,
      );
      const gaps = await client.callTool({
        name: "find_open_windows",
        arguments: { date, minMinutes: 60 },
      });
      expect(gaps.structuredContent).toMatchObject({
        unclaimedMinutes: 165,
        windows: [
          { start: "18:00", end: "19:00", minutes: 60 },
          { start: "20:30", end: "21:30", minutes: 60 },
          { start: "22:00", end: "23:00", minutes: 60 },
        ],
      });
      expect(JSON.stringify(gaps)).not.toMatch(/PRIVATE_|Plan |Example/);
      const brief = await client.callTool({
        name: "get_week_brief",
        arguments: { date },
      });
      const week = brief.structuredContent as ReturnType<typeof weekBrief>;
      expect(week.days).toHaveLength(7);
      expect(week).toMatchObject({
        first: "2099-02-23",
        last: date,
        timeZone: "America/Toronto",
        version: (result.structuredContent as { version: string }).version,
      });
      expect(week.days.at(-1)).toMatchObject({
        date,
        openMinutes: 210,
        reservedMinutes: 45,
        unclaimedMinutes: 165,
        largestGap: { start: "18:00", end: "19:00", minutes: 60 },
      });
      const focus = await client.callTool({
        name: "suggest_day_plan",
        arguments: { date, intent: "focus", minutes: 60 },
      });
      expect(focus.structuredContent).toMatchObject({
        version: week.version,
        status: "preview",
        changes: [],
        unclaimedMinutes: 165,
        focus: { start: expect.any(String), end: expect.any(String) },
      });
      expect(JSON.stringify([brief, focus])).not.toMatch(
        /PRIVATE_|synthetic-storage-check|notion\.so/,
      );
    }
    for (const name of ["get_transactions", "create_task", "get_day"])
      expect(
        (await first.callTool({ name, arguments: { date, includeLogs: true } }))
          .isError,
      ).toBe(true);

    const { connections } = await (
      await page.request.get("/api/connections", { headers: desk.headers })
    ).json();
    const atlas = connections.find(
      (entry: { name: string }) => entry.name === "Atlas",
    );
    expect(atlas).toMatchObject({ mode: "read", changes: false });
    expect(
      (
        await page.request.post("/api/connections", {
          headers: desk.headers,
          data: { action: "access", id: atlas.id, mode: "direct" },
        })
      ).status(),
    ).toBe(400);

    // An owner update reaches already connected readers without reconnecting.
    document.data.items[0].title = "Revised plan";
    await desk.save(document);
    for (const client of clients)
      expect((await day(client)).structuredContent).toMatchObject({
        items: expect.arrayContaining([
          expect.objectContaining({ title: "Revised plan" }),
        ]),
      });

    await page.goto("/?live=1");
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    await button("Desk settings").click();
    await button("Connections").click();
    await expect(page.getByLabel("Server URL", { exact: true })).toHaveValue(
      origin + "/mcp",
    );
    await button("Test connection").click();
    await expect(page.getByText(/Planner connected/)).toBeVisible();
    const revoke = async (name: string) => {
      const row = page.getByRole("listitem").filter({ hasText: name });
      await row.getByRole("button", { name: "Revoke" }).click();
      await expect(row).toHaveCount(0);
    };
    await revoke("Atlas");
    await expect(day(first)).rejects.toMatchObject({ code: 401 });
    await expect(
      first.callTool({ name: "get_week_brief", arguments: { date } }),
    ).rejects.toMatchObject({ code: 401 });
    expect((await day(second)).structuredContent).toMatchObject({ date });
    await revoke("Birch");
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    await desk.restore();
  }
});

function operations(page: Page, headers: Record<string, string>) {
  const api = page.request;
  const inbox = "/api/proposals";
  const owner = (action: string, id: string, version: string) =>
    api.post(inbox, { headers, data: { action, id, version } });
  const call = async (
    client: Client,
    name: string,
    args: Record<string, unknown>,
  ) => {
    const result = await client.callTool({ name, arguments: args });
    expect(JSON.stringify(result)).not.toMatch(
      /PRIVATE_|synthetic-storage-check|notion\.so|clientHash|accessHash/,
    );
    return result;
  };
  const day = async (client: Client, requested = date) => {
    const result = await call(client, "get_day", { date: requested });
    expect(result.isError).toBeFalsy();
    return result.structuredContent as ReturnType<typeof getDay> & {
      version: string;
    };
  };
  const status = (client: Client, requestId: string) =>
    call(client, "get_schedule_change", { requestId });
  const propose = (client: Client, args: Record<string, unknown>) =>
    call(client, "propose_schedule_change", args);
  const apply = (client: Client, args: Record<string, unknown>) =>
    call(client, "apply_schedule_change", args);
  const revoke = async (...names: string[]) => {
    const { connections } = await (
      await api.get("/api/connections", { headers })
    ).json();
    for (const grant of connections)
      if (names.includes(grant.name))
        await api.post("/api/connections", {
          headers,
          data: { action: "revoke", id: grant.id },
        });
  };
  return { api, inbox, owner, call, day, status, propose, apply, revoke };
}

test("two agents share approvals and direct edits while only the owner can decide or undo", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const desk = await isolatedDesk(page, origin);
  const { headers } = desk;
  const clients: Client[] = [];
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const { api, inbox, owner, call, day, status, propose, apply, revoke } =
    operations(page, headers);

  // Keep the same 165 minutes unclaimed with 20 minutes of reading reserved.
  const document = sample(20);
  document.data.items.find((i) => i.id === "prep")!.end = 1345;
  await desk.save(document);
  try {
    const first = await connect(page, origin, "Maple", 43103, "propose");
    clients.push(first);
    const second = await connect(page, origin, "Cedar", 43104, "direct");
    clients.push(second);
    const { items, version, unclaimedMinutes } = await day(first);
    expect(version).toBeTruthy();
    expect(unclaimedMinutes).toBe(165);
    const flex = items.find((i) => i.kind === "flex")!;
    const task = items.find((i) => i.title === "Plan 480")!;
    const suggestions = (await call(first, "suggest_day_plan", { date }))
      .structuredContent as ReturnType<typeof dayPlan>;
    expect(suggestions).toMatchObject({
      status: "preview",
      intent: "plan",
      version,
      reservedMinutes: 20,
      unclaimedMinutes,
      changes: [{ action: "edit", date, id: flex.id }],
    });
    const { start, end } = suggestions.changes[0];
    expect(
      Date.parse(date + "T" + end + "Z") - Date.parse(date + "T" + start + "Z"),
    ).toBe(20 * 60000);
    expect(
      (await call(second, "suggest_day_plan", { date })).structuredContent,
    ).toMatchObject({
      version,
      unclaimedMinutes,
      changes: suggestions.changes,
    });
    expect(
      (await (await api.get(inbox, { headers })).json()).proposals,
    ).toHaveLength(0);
    const request = {
      version: suggestions.version,
      requestId: randomUUID(),
      summary: "Fit in 20 minutes of reading",
      changes: suggestions.changes,
    };
    // Malformed fields and attempts to decide a request through MCP never persist.
    for (const changes of [
      [],
      Array(13).fill(request.changes[0]),
      [{ ...request.changes[0], date: "2099-02-29" }],
      [{ ...request.changes[0], notes: "Do not accept" }],
      [{ ...request.changes[0], start: "25:10" }],
    ])
      expect((await propose(first, { ...request, changes })).isError).toBe(
        true,
      );
    expect((await propose(first, { ...request, direct: true })).isError).toBe(
      true,
    );
    expect(
      (await apply(second, { ...request, change: request.changes[0] })).isError,
    ).toBe(true);
    expect((await api.get(inbox)).status()).toBe(403);
    const receipt = (await propose(first, request))
      .structuredContent as Proposal & { reviewUrl: string };
    expect(receipt).toMatchObject({
      status: "pending",
      preview: expect.arrayContaining([
        expect.objectContaining({
          before: expect.objectContaining({ start: null }),
          after: expect.objectContaining({ start, end }),
        }),
      ]),
    });
    expect((await propose(first, request)).structuredContent).toMatchObject({
      id: receipt.id,
    });
    expect(
      (
        await propose(first, {
          ...request,
          changes: [{ action: "complete", date, id: task.id }],
        })
      ).isError,
    ).toBe(true);
    expect((await status(second, request.requestId)).isError).toBe(true);
    expect(
      (await call(first, "approve_schedule_change", { id: receipt.id }))
        .isError,
    ).toBe(true);
    expect(
      (
        await api.post(inbox, {
          data: { action: "approve", id: receipt.id, version },
        })
      ).status(),
    ).toBe(403);
    expect(await day(second)).toMatchObject({ version, reservedMinutes: 20 });
    const queued = await (await api.get(inbox, { headers })).json();
    expect(
      queued.proposals.filter((p: Proposal) => p.id === receipt.id),
    ).toHaveLength(1);
    const exported = await (await api.get("/api/desk", { headers })).json();
    expect(JSON.stringify(exported)).not.toContain(request.summary);
    expect(exported.document).toEqual(document);

    const review = new URL(receipt.reviewUrl);
    expect(review.origin).toBe(origin);
    expect(review.searchParams.get("proposals")).toBe("1");
    expect(review.searchParams.get("proposal")).toBe(receipt.id);
    await page.goto(review.href);
    const response = page.waitForResponse(
      (r) => r.url() === origin + inbox && r.request().method() === "POST",
    );
    await page
      .getByRole("article")
      .filter({ hasText: request.summary })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    expect((await response).status()).toBe(200);
    expect(
      (await status(first, request.requestId)).structuredContent,
    ).toMatchObject({ status: "applied" });
    const placed = await day(second);
    expect(placed.version).not.toBe(version);
    expect(placed).toMatchObject({
      reservedMinutes: 0,
      unclaimedMinutes,
      items: expect.arrayContaining([
        expect.objectContaining({ id: flex.id, start, end }),
      ]),
    });

    const complete = {
      version: placed.version,
      requestId: randomUUID(),
      change: { action: "complete", date, id: task.id },
    };
    // Propose-only clients and sensitive direct requests both go through review.
    for (const [client, input] of [
      [first, complete],
      [
        second,
        {
          ...complete,
          change: { ...complete.change, action: "delete" },
          requestId: randomUUID(),
        },
      ],
    ] as const) {
      const pending = (await apply(client, input))
        .structuredContent as Proposal;
      expect(pending.status).toBe("pending");
      expect(pending.reasons.length).toBeGreaterThan(0);
      expect(
        (await owner("dismiss", pending.id, placed.version)).status(),
      ).toBe(200);
      expect(
        (await status(client, input.requestId)).structuredContent,
      ).toMatchObject({ status: "dismissed" });
    }
    expect((await day(first)).version).toBe(placed.version);

    const older = {
      version: placed.version,
      requestId: randomUUID(),
      changes: [{ action: "edit", date, id: task.id, title: "Earlier plan" }],
    };
    const pending = (await propose(first, older)).structuredContent as Proposal;
    const direct = { ...complete, requestId: randomUUID() };
    const [firstResult, retry] = await Promise.all([
      apply(second, direct),
      apply(second, direct),
    ]);
    const applied = firstResult.structuredContent as Proposal;
    expect(applied.status).toBe("applied");
    expect(retry.structuredContent).toMatchObject({
      status: "applied",
      id: applied.id,
    });
    const completed = await day(first);
    expect(completed.items.find((i) => i.id === task.id)?.status).toBe(
      "completed",
    );
    expect(
      (await owner("approve", pending.id, completed.version)).status(),
    ).toBe(409);
    expect(
      (await status(first, older.requestId)).structuredContent,
    ).toMatchObject({ status: "stale" });
    expect(
      (await apply(second, { ...direct, requestId: randomUUID() })).isError,
    ).toBe(true);
    expect((await owner("undo", applied.id, completed.version)).status()).toBe(
      200,
    );
    const restored = await day(first);
    expect(restored.items).toEqual(placed.items);
    expect(
      (await status(second, direct.requestId)).structuredContent,
    ).toMatchObject({ status: "undone" });

    const beforeDowngrade = (
      await propose(second, {
        ...older,
        requestId: randomUUID(),
        version: restored.version,
      })
    ).structuredContent as Proposal;
    expect(beforeDowngrade.status).toBe("pending");
    await page.goto("/?live=1");
    await button("Desk settings").click();
    await button("Connections").click();
    await page
      .getByLabel("Planner access for Cedar", { exact: true })
      .selectOption("read");
    await button("Save access").click();
    await expect(page.getByText("Planner access updated.")).toBeVisible();
    expect(
      (await owner("approve", beforeDowngrade.id, restored.version)).status(),
    ).toBe(409);
    expect(
      (
        await apply(second, {
          ...complete,
          version: restored.version,
          requestId: randomUUID(),
        })
      ).isError,
    ).toBe(true);
    expect(
      (
        await propose(second, {
          ...older,
          version: restored.version,
          requestId: randomUUID(),
        })
      ).isError,
    ).toBe(true);
    expect((await day(second)).version).toBe(restored.version);
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    await desk.restore();
    await revoke("Maple", "Cedar");
  }
});

test("weekly and delay previews use only planner data and distinguish protected conflicts from open time", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const desk = await isolatedDesk(page, origin);
  const { call, day, api, inbox, revoke } = operations(page, desk.headers);
  const saturday = "2099-02-28";
  const document = sample();
  const task = {
    category: "General",
    kind: "task",
    date: saturday,
    start: 540,
    end: 570,
  };
  await desk.save({
    ...document,
    data: {
      ...document.data,
      weekly: [
        {
          id: "PRIVATE_GOAL",
          title: "PRIVATE_TARGET",
          category: "General",
          count: 3,
          since: saturday,
        },
      ],
      inbox: [
        {
          id: "PRIVATE_ID_1",
          title: "PRIVATE_BACKLOG",
          category: "General",
          kind: "task",
        },
        {
          id: "PRIVATE_ID_2",
          title: "Send notes",
          category: "General",
          kind: "task",
          due: saturday,
        },
      ],
      items: [
        ...document.data.items,
        {
          ...task,
          id: "PRIVATE_GOOGLE",
          kind: "event",
          title: "PRIVATE_MEETING",
          start: 450,
          end: 490,
          google: {
            source: "import",
            eventId: "PRIVATE_EVENT",
            calendarId: "PRIVATE_CALENDAR",
          },
        },
        {
          ...task,
          id: "PRIVATE_TASK",
          title: "Prepare outline",
          due: saturday,
          shelfId: "PRIVATE_SHELF",
        },
        {
          ...task,
          id: "PRIVATE_OPEN",
          title: "Open start",
          start: 1200,
          end: null,
        },
      ],
    },
  });
  const client = await connect(page, origin, "Linden", 43110);
  try {
    const before = await day(client, saturday);
    const taskId = before.items.find((i) => i.title === "Prepare outline")!.id;
    const brief = (await call(client, "get_week_brief", { date: saturday }))
      .structuredContent as ReturnType<typeof weekBrief>;
    const summary = brief.days.find((i) => i.date === saturday)!;
    expect(summary).toMatchObject({
      uncertain: true,
      deadlineCount: 2,
      conflictCount: 1,
      conflicts: [
        {
          fixed: true,
          protected: true,
          titles: expect.arrayContaining(["Busy"]),
        },
      ],
      deadlines: expect.arrayContaining([
        expect.objectContaining({ title: "Send notes", workDate: null }),
      ]),
    });
    expect(summary.priorityTasks[0]).toMatchObject({
      id: taskId,
      title: "Prepare outline",
    });
    const draft = (
      await call(client, "suggest_day_plan", {
        date: saturday,
        intent: "late",
        minutes: 30,
      })
    ).structuredContent;
    expect(draft).toMatchObject({
      version: before.version,
      uncertain: true,
      status: "preview",
      fixed: expect.arrayContaining([
        expect.objectContaining({ title: "Busy", kind: "event" }),
      ]),
      changes: [
        {
          action: "edit",
          date: saturday,
          id: taskId,
          start: "09:30",
          end: "10:00",
        },
      ],
    });
    for (const args of [
      { date: saturday, minutes: 0 },
      { date: saturday, minutes: 1441 },
      { date: "2099-02-29" },
      { intent: "apply" },
      { date: saturday, includeLogs: true },
    ])
      expect((await call(client, "suggest_day_plan", args)).isError).toBe(true);
    expect(
      (await call(client, "get_week_brief", { date, includeGoals: true }))
        .isError,
    ).toBe(true);
    expect((await day(client, saturday)).version).toBe(before.version);
    expect(
      (await (await api.get(inbox, { headers: desk.headers })).json())
        .proposals,
    ).toHaveLength(0);
  } finally {
    await client.close();
    await desk.restore();
    await revoke("Linden");
  }
});

test("moving an added task preserves its duration, survives concurrent saves and leaves unrelated proposals reviewable", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const desk = await isolatedDesk(page, origin);
  const { headers } = desk;
  const { api, owner, day, status, propose, apply, revoke } = operations(
    page,
    headers,
  );
  await desk.save(sample());
  const client = await connect(page, origin, "Pine", 43105, "direct");
  try {
    const { version } = await day(client);
    const add = {
      action: "add",
      date,
      title: "Read article",
      start: "18:30",
      end: "18:50",
      category: "Example",
    };
    const created = await apply(client, {
      version,
      requestId: randomUUID(),
      change: add,
    });
    expect(created.structuredContent).toMatchObject({
      status: "applied",
      direct: true,
    });
    const afterAdd = await day(client);
    const task = afterAdd.items.find((i) => i.title === add.title)!;
    expect(task).toMatchObject({
      category: "Example",
      start: "18:30",
      end: "18:50",
    });
    const move = { action: "edit", date, id: task.id, start: "20:40" };
    const moved = (
      await apply(client, {
        requestId: randomUUID(),
        version: afterAdd.version,
        change: move,
      })
    ).structuredContent as Proposal;
    expect(moved.status).toBe("applied");
    const afterMove = await day(client);
    expect(afterMove.items.find((i) => i.id === task.id)).toMatchObject({
      title: add.title,
      category: "Example",
      start: "20:40",
      end: "21:00",
    });
    expect((await owner("undo", moved.id, afterMove.version)).status()).toBe(
      200,
    );
    const restored = await day(client);
    expect(restored.items).toEqual(afterAdd.items);

    const tomorrow = "2099-03-02";
    const other = {
      version: (await day(client, tomorrow)).version,
      requestId: randomUUID(),
      changes: [{ ...add, title: "Read notes", date: tomorrow }],
    };
    const pending = (await propose(client, other))
      .structuredContent as Proposal;
    expect(pending.status).toBe("pending");

    // Both writers saw the same version and targeted the same task.
    const snapshot = await (await api.get("/api/desk", { headers })).json();
    const item = snapshot.document.data.items.find(
      (i: { title: string }) => i.title === add.title,
    );
    item.title = "Owner edit";
    const save = () =>
      api.put("/api/desk", {
        headers,
        data: { version: snapshot.version, document: snapshot.document },
      });
    const edit = () =>
      apply(client, {
        version: restored.version,
        requestId: randomUUID(),
        change: { ...move, title: "Agent edit" },
      });
    const [manual, agent] = await Promise.all([save(), edit()]);
    const ownerWon = manual.status() === 200;
    if (ownerWon) expect(agent.isError).toBe(true);
    else {
      expect(manual.status()).toBe(409);
      expect(agent.structuredContent).toMatchObject({ status: "applied" });
    }
    const winner = await day(client);
    expect(winner.items.find((i) => i.id === task.id)).toMatchObject(
      ownerWon
        ? { title: "Owner edit", start: "18:30" }
        : { title: "Agent edit", start: "20:40" },
    );
    expect((await edit()).isError).toBe(true);
    expect((await save()).status()).toBe(409);
    expect(
      (await status(client, other.requestId)).structuredContent,
    ).toMatchObject({ status: "pending" });
    expect((await owner("approve", pending.id, winner.version)).status()).toBe(
      200,
    );
    expect(
      (await day(client, tomorrow)).items.filter(
        (i) => i.title === "Read notes",
      ),
    ).toHaveLength(1);
    expect((await day(client)).items).toEqual(winner.items);
  } finally {
    await client.close();
    await desk.restore();
    await revoke("Pine");
  }
});

test("OAuth requires approval, an allowed redirect, the right client and a fresh PKCE code", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  await isolatedDesk(page, origin);
  const api = page.request;
  const resource = origin + "/mcp";
  const headers = { "x-desk": "1", origin };
  const anonymous = await api.post(resource, { data: {} });
  expect(anonymous.status()).toBe(401);
  expect(anonymous.headers()["www-authenticate"]).toContain(
    "oauth-protected-resource/mcp",
  );
  const info = await api.get("/.well-known/oauth-protected-resource/mcp");
  expect(await info.json()).toMatchObject({
    resource,
    scopes_supported: [...editScope.split(" "), ...extraPermissions],
    authorization_servers: [origin],
  });
  const metadata = await api.get("/.well-known/oauth-authorization-server");
  expect(await metadata.json()).toMatchObject({
    issuer: origin,
    code_challenge_methods_supported: ["S256"],
  });
  expect((await api.get("/api/connections")).status()).toBe(403);
  const register = (url: string) =>
    api.post("/oauth/register", {
      data: {
        client_name: "Read test",
        redirect_uris: [url],
        token_endpoint_auth_method: "client_secret_post",
      },
    });
  const redirect_uri = "https://chatgpt.com/connector_platform_oauth_redirect";
  expect((await register("https://example.org/callback")).status()).toBe(400);
  const { client_id, client_secret } = await (
    await register(redirect_uri)
  ).json();
  const verifier = randomBytes(32).toString("base64url");
  const params = {
    client_id,
    redirect_uri,
    resource,
    scope,
    response_type: "code",
    state: randomUUID(),
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  };
  const start = (extra: Record<string, string> = {}) =>
    api.get("/oauth/authorize", {
      params: { ...params, ...extra },
      maxRedirects: 0,
    });
  const invalidRequests: Record<string, string>[] = [
    { scope: "money:read" },
    { resource: origin + "/api/desk" },
    { redirect_uri: "http://localhost:4000/callback" },
    { code_challenge_method: "plain" },
  ];
  for (const bad of invalidRequests)
    expect((await start(bad)).status()).toBe(400);
  async function decide(action: string) {
    const authorization = await start();
    expect(authorization.status()).toBe(303);
    const request = new URL(
      authorization.headers().location,
      origin,
    ).searchParams.get("connect")!;
    const decide = () =>
      api.post("/api/connections", { headers, data: { action, request } });
    const result = await decide();
    expect(result.status()).toBe(200);
    const callback = new URL((await result.json()).redirect);
    expect(callback.origin + callback.pathname).toBe(redirect_uri);
    expect(callback.searchParams.get("iss")).toBe(origin);
    expect(callback.searchParams.get("state")).toBe(params.state);
    expect((await decide()).status()).toBe(400);
    return callback.searchParams;
  }
  const denied = await decide("deny");
  expect(denied.get("error")).toBe("access_denied");
  expect(denied.has("code")).toBe(false);
  const code = (await decide("allow")).get("code")!;
  const exchange = (form: Record<string, string>) =>
    api.post("/oauth/token", {
      form: { client_id, client_secret, resource, ...form },
    });
  const tokenRequest = {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri,
  };
  const invalidExchanges: Record<string, string>[] = [
    { code_verifier: verifier + "x" },
    { client_secret: "incorrect" },
    { resource: origin },
    { redirect_uri: origin },
    { scope: editScope },
  ];
  for (const extra of invalidExchanges) {
    expect((await exchange({ ...tokenRequest, ...extra })).status()).toBe(400);
  }
  const issued = await exchange(tokenRequest);
  expect(issued.status()).toBe(200);
  expect(issued.headers()["cache-control"]).toContain("no-store");
  expect((await exchange(tokenRequest)).status()).toBe(400);
  const tokens = await issued.json();
  const reconnect = await api.post(resource, {
    headers: {
      authorization: "Bearer " + tokens.access_token,
      accept: "application/json, text/event-stream",
    },
    data: {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "propose_schedule_change", arguments: {} },
    },
  });
  expect(await reconnect.json()).toMatchObject({
    id: 8,
    result: {
      isError: true,
      _meta: {
        "mcp/www_authenticate": [
          expect.stringContaining('scope="planner:read planner:changes"'),
        ],
      },
    },
  });
  const probe = (access: string) =>
    api.get(resource, { headers: { authorization: "Bearer " + access } });
  expect((await probe(tokens.access_token)).status()).toBe(405);
  const refresh = {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  };
  expect((await exchange({ ...refresh, scope: editScope })).status()).toBe(400);
  const renewed = await exchange(refresh);
  expect(renewed.status()).toBe(200);
  const next = await renewed.json();
  expect(next.refresh_token).not.toBe(tokens.refresh_token);
  expect((await probe(tokens.access_token)).status()).toBe(401);
  expect((await probe(next.access_token)).status()).toBe(405);
  expect((await exchange(refresh)).status()).toBe(400);
  expect((await probe(next.access_token)).status()).toBe(401);
});

test("shelf and append-only log permissions are independent, retry safe, and keep the planner private", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  const desk = await isolatedDesk(page, origin);
  const { headers } = desk;
  const { api, call, day, revoke } = operations(page, headers);
  const clients: Client[] = [];
  const workspace = async () =>
    (await api.get("/api/desk", { headers })).json();
  const original = sample();
  await desk.save({
    ...original,
    extras: { ...emptyExtras, snapshots: [{ date, count: 4321 }] },
  });
  try {
    const shelf = await connect(page, origin, "Elm", 43203, "read", [
      "shelf:manage",
    ]);
    clients.push(shelf);
    const logger = await connect(
      page,
      origin,
      "Ash",
      43204,
      "direct",
      [...extraPermissions],
      ["money:log", "meals:log"],
    );
    clients.push(logger);
    const before = await day(shelf);
    const daySummary = (await call(shelf, "get_time_summary", { date }))
      .structuredContent;
    expect(daySummary).toMatchObject({
      plannedMinutes: 690,
      previousWeekMinutes: 0,
    });
    expect(JSON.stringify(daySummary)).not.toMatch(
      /Plan 480|4321|shelf|meal|money/,
    );
    expect((await call(logger, "find_learning_items", {})).isError).toBe(true);
    await expect(
      call(shelf, "log_meal", {
        requestId: randomUUID(),
        title: "Example snack",
      }),
    ).rejects.toMatchObject({ code: 403 });
    const save = {
      requestId: randomUUID(),
      title: "A short episode",
      description: "https://example.org/episode",
      category: "Podcasts",
      tags: ["Audio"],
      notes: "Highlights",
    };
    const saved = (await call(shelf, "save_learning_item", save))
      .structuredContent as { item: { id: string; version: string } };
    expect(saved.item).toMatchObject({ title: save.title, status: "Saved" });
    expect(
      (await call(shelf, "save_learning_item", save)).structuredContent,
    ).toEqual(saved);
    const find = async (query: string) =>
      (
        await call(shelf, "find_learning_items", {
          query,
          category: "Podcasts",
          tags: ["audio"],
        })
      ).structuredContent;
    expect(await find("Unknown")).toMatchObject({ items: [] });
    expect(await find("highlights")).toMatchObject({ items: [saved.item] });
    const edit = {
      id: saved.item.id,
      version: saved.item.version,
      requestId: randomUUID(),
      appendNotes: "At 7:30",
      status: "In progress",
    };
    const edited = (await call(shelf, "update_learning_item", edit))
      .structuredContent as { item: Reading };
    expect(edited).toMatchObject({
      item: {
        status: "In progress",
        notes: expect.stringMatching(/^Highlights\s+At 7:30$/),
        description: save.description,
        tags: save.tags,
        hasNotes: true,
        startedOn: expect.any(String),
      },
    });
    expect(
      (await call(shelf, "update_learning_item", edit)).structuredContent,
    ).toEqual(edited);
    expect(await find("highlights")).toMatchObject({ items: [edited.item] });
    expect(
      (
        await call(shelf, "update_learning_item", {
          ...edit,
          status: "Dropped",
          requestId: randomUUID(),
        })
      ).isError,
    ).toBe(true);
    expect(
      (
        await call(shelf, "save_learning_item", {
          requestId: randomUUID(),
          title: "Invalid flag",
          hasNotes: true,
        })
      ).isError,
    ).toBe(true);
    const expense = {
      requestId: randomUUID(),
      date,
      type: "Expense",
      label: "Transit",
      amount: 18.5,
      note: "One ride",
    };
    const meal = {
      requestId: randomUUID(),
      date,
      title: "Eggs",
      meal: "Breakfast",
      protein: 13.5,
    };
    const [logged, repeat, breakfast] = await Promise.all([
      call(logger, "log_transaction", expense),
      call(logger, "log_transaction", expense),
      call(logger, "log_meal", meal),
    ]);
    expect(logged.structuredContent).toEqual({
      logged: true,
      date,
      type: "Expense",
      label: "Transit",
      cents: 1850,
    });
    expect(repeat.structuredContent).toEqual(logged.structuredContent);
    expect(breakfast.structuredContent).toEqual({
      logged: true,
      date,
      title: "Eggs",
      meal: "Breakfast",
      protein: 13.5,
    });
    for (const invalid of [
      { amount: -1 },
      { amount: 1.345 },
      { amount: 35 },
      { account: "unexpected" },
    ])
      expect(
        (await call(logger, "log_transaction", { ...expense, ...invalid }))
          .isError,
      ).toBe(true);
    const after = await workspace();
    expect(after.receipts).toBeUndefined();
    expect(after.document.extras.money.entries).toHaveLength(1);
    expect(after.document.extras.money.entries[0]).toMatchObject({
      cents: 1850,
      label: "Transit",
      note: "One ride",
    });
    expect(after.document.extras.money.labels.Expense).toContain("Transit");
    expect(after.document.data.logs).toHaveLength(2);
    expect(after.document.data.logs[0]).toMatchObject({
      title: "Eggs",
      meal: "Breakfast",
      protein: 13.5,
    });
    expect(after.document.extras.shelf).toHaveLength(1);
    expect(after.document.data.items).toEqual(original.data.items);
    expect((await day(shelf)).items).toEqual(before.items);
    expect(
      (await call(logger, "get_time_summary", { date })).structuredContent,
    ).toEqual(daySummary);
    // Owner saves preserve private receipts and their replay protection.
    const manual = await api.put("/api/desk", {
      headers,
      data: { version: after.version, document: after.document },
    });
    expect(manual.status()).toBe(200);
    expect((await call(logger, "log_meal", meal)).structuredContent).toEqual(
      breakfast.structuredContent,
    );
    expect((await workspace()).document.data.logs).toHaveLength(2);
    const { connections } = await (
      await api.get("/api/connections", { headers })
    ).json();
    const elm = connections.find((row: { name: string }) => row.name === "Elm");
    const update = (permissions: string[]) =>
      api.post("/api/connections", {
        headers,
        data: { action: "access", id: elm.id, mode: "read", permissions },
      });
    expect((await update(["money:log"])).status()).toBe(400);
    expect((await update([])).status()).toBe(200);
    expect((await call(shelf, "find_learning_items", {})).isError).toBe(true);
    await page.goto("/?live=1&connections=1");
    const ash = page.getByRole("listitem").filter({ hasText: "Ash" });
    const box = ash.getByRole("checkbox", { name: "Log meals" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await ash.getByRole("button", { name: "Save access" }).click();
    await expect(page.getByText("Planner access updated.")).toBeVisible();
    expect((await call(logger, "log_meal", meal)).isError).toBe(true);
    expect(
      (await call(logger, "log_transaction", expense)).structuredContent,
    ).toEqual(logged.structuredContent);
    await revoke("Ash");
    await expect(
      call(logger, "log_transaction", expense),
    ).rejects.toMatchObject({ code: 401 });
  } finally {
    await Promise.allSettled(clients.map((c) => c.close()));
    await desk.restore();
    await revoke("Ash", "Elm");
  }
});

test("an open Shelf follows OAuth edits, collection changes and archives without a reload or focus event", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(60000);
  const live = expect.configure({ timeout: 8000 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const origin = new URL(baseURL!).origin;
  const desk = await isolatedDesk(page, origin);
  const { call, revoke } = operations(page, desk.headers);
  await desk.save({ ...sample(), extras: emptyExtras });
  let client: Client | undefined;
  try {
    const agent = await connect(page, origin, "Ivy", 43205, "read", [
      "shelf:manage",
    ]);
    client = agent;
    const tool = async (name: string, args: Record<string, unknown>) => {
      const result = await call(agent, name, args);
      expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
      return result.structuredContent;
    };
    const find = async (args: Record<string, unknown>) =>
      (await tool("find_learning_items", args)) as {
        items: (Reading & { version: string })[];
        total: number;
      };
    await page.goto("/?live=1");
    await page
      .getByRole("navigation")
      .getByRole("button", { name: "Shelf", exact: true })
      .click();
    const capture = page.getByLabel("Title, link or idea");
    await expect(capture).toBeVisible();
    const title = "Through the lens";
    const { item: first } = (await tool("save_learning_item", {
      requestId: randomUUID(),
      title,
    })) as { item: Reading };
    expect(first).toMatchObject({
      status: "Saved",
      savedOn: expect.any(String),
      hasNotes: false,
    });
    // Keep the tab in the foreground and wait for actual background checks.
    const status = page.getByLabel("Status for " + title, { exact: true });
    await live(status).toHaveValue("Saved");
    await status.selectOption("Up next");
    const current = async () => (await find({ id: first.id })).items[0];
    await expect.poll(current).toMatchObject({ status: "Up next" });
    const update = async (patch: Record<string, unknown>) =>
      tool("update_learning_item", {
        requestId: randomUUID(),
        id: first.id,
        version: (await current()).version,
        ...patch,
      });

    await button("Continue").click();
    await expect(button(title)).toHaveCount(0);
    await tool("save_learning_item", {
      requestId: randomUUID(),
      title: "A history of light",
      tags: ["Science"],
    });
    await update({
      status: "In progress",
      tags: ["Optics"],
      favourite: true,
      pinned: true,
      notes: "Compare the two lenses.",
    });
    await live(status).toHaveValue("In progress");
    await expect(button("Continue")).toHaveAttribute("aria-pressed", "true");
    for (const flag of ["Favourite", "Pinned"])
      await expect(button(flag + " · " + title)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    await button("Edit notes for " + title).click();
    const editor = page.getByRole("dialog", { name: "Shelf item" });
    await expect(editor.getByLabel("Notes")).toHaveValue(
      "Compare the two lenses.",
    );
    await editor.getByRole("button", { name: "Close", exact: true }).click();

    await button("Library").click();
    const search = page.getByLabel("Search shelf");
    await search.fill("lens");
    await expect(button("Optics 1")).toBeVisible();
    const changeCollection = async (
      action: "rename" | "merge",
      name: string,
      target: string,
    ) => {
      const { version } = (await tool("list_shelf_collections", {})) as {
        version: string;
      };
      await tool("manage_shelf_collection", {
        requestId: randomUUID(),
        version,
        action,
        name,
        target,
      });
    };
    await changeCollection("rename", "Optics", "Physics");
    await live(button("Physics 1")).toBeVisible();
    await expect(button("Optics 1")).toHaveCount(0);
    await changeCollection("merge", "Physics", "Science");
    await live(button("Science 2")).toBeVisible();
    await expect(button("Physics 1")).toHaveCount(0);
    await expect(search).toHaveValue("lens");
    await expect(button("Science")).toHaveCount(1);

    await search.clear();
    await expect(button(title)).toBeVisible();
    await update({ status: "Archived" });
    await live(button(title)).toHaveCount(0);
    await expect(button("A history of light")).toBeVisible();
    await capture.fill("From the desk");
    await capture.press("Enter");
    await expect
      .poll(async () => (await find({ query: "From the desk" })).total)
      .toBe(1);
  } finally {
    await client?.close();
    await desk.restore();
    await revoke("Ivy");
  }
});
