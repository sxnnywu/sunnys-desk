import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test, type Page } from "@playwright/test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

test.skip(
  process.env.DESK_STORAGE_TESTS !== "1" || process.env.DESK_MCP_TESTS !== "1",
  "Requires a dedicated, disposable local MCP server.",
);
test.use({ storageState: { cookies: [], origins: [] } });

const date = "2099-03-01";
const marker = "synthetic-storage-check";
const scope = "planner:read";

function sample() {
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
          minutes: 45,
        },
      ],
      logs: [{ id: "log", date, title: "PRIVATE_MEAL", meal: "Meal" }],
      series: [],
      boundaries: [],
    },
    extras: {
      shelf: [{ title: "PRIVATE_BOOK" }],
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
  return { save, restore: () => save(initial.document) };
}

async function connect(page: Page, origin: string, name: string, port: number) {
  const redirect_uri = "http://127.0.0.1:" + port + "/callback";
  const resource = origin + "/mcp";
  const registration = await page.request.post("/oauth/register", {
    data: {
      client_name: name,
      token_endpoint_auth_method: "none",
      redirect_uris: [redirect_uri],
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
      scope,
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
  await page.getByRole("button", { name: "Allow read-only access" }).click();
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
  expect(token.scope).toBe(scope);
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
        "find_open_windows",
        "get_day",
      ]);
      for (const tool of tools)
        expect(tool.annotations).toMatchObject({
          readOnlyHint: true,
          destructiveHint: false,
        });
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
    }
    for (const name of ["log_transaction", "create_task", "get_day"])
      expect(
        (await first.callTool({ name, arguments: { date, includeLogs: true } }))
          .isError,
      ).toBe(true);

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
    expect((await day(second)).structuredContent).toMatchObject({ date });
    await revoke("Birch");
  } finally {
    await Promise.allSettled(clients.map((client) => client.close()));
    await desk.restore();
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
    scopes_supported: [scope],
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
  ];
  for (const extra of invalidExchanges) {
    expect((await exchange({ ...tokenRequest, ...extra })).status()).toBe(400);
  }
  const issued = await exchange(tokenRequest);
  expect(issued.status()).toBe(200);
  expect(issued.headers()["cache-control"]).toContain("no-store");
  expect((await exchange(tokenRequest)).status()).toBe(400);
  const tokens = await issued.json();
  const probe = (access: string) =>
    api.get(resource, { headers: { authorization: "Bearer " + access } });
  expect((await probe(tokens.access_token)).status()).toBe(405);
  const refresh = {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  };
  const renewed = await exchange(refresh);
  expect(renewed.status()).toBe(200);
  const next = await renewed.json();
  expect(next.refresh_token).not.toBe(tokens.refresh_token);
  expect((await probe(tokens.access_token)).status()).toBe(401);
  expect((await probe(next.access_token)).status()).toBe(405);
  expect((await exchange(refresh)).status()).toBe(400);
  expect((await probe(next.access_token)).status()).toBe(401);
});
