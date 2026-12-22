import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { POST } from "../app/mcp/route";
import { localFolder } from "../server/access";
import { digest, type Grant } from "../server/mcpAuth";

// Execute the actual MCP route against synthetic files, without a server,
// browser, real token, or access to the user's planner.
const token = "sd_" + "a".repeat(43);
export const grant: Grant = {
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

export async function syntheticDesk(
  document: unknown,
  session: Grant,
  run: () => Promise<void>,
) {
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
      JSON.stringify({ version: "test", document: [session] }),
    );
    await run();
  } finally {
    if (DESK_MODE === undefined) delete process.env.DESK_MODE;
    else process.env.DESK_MODE = DESK_MODE;
    if (DESK_LOCAL_DIR === undefined) delete process.env.DESK_LOCAL_DIR;
    else process.env.DESK_LOCAL_DIR = DESK_LOCAL_DIR;
  }
}

export function rpc(method: string, params: object) {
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

export async function call(name: string, args: object, invalid = false) {
  const response = await rpc("tools/call", { name, arguments: args });
  expect(response.status).toBe(200);
  const { result } = await response.json();
  expect(JSON.stringify(result)).not.toMatch(
    /PRIVATE_|accessHash|clientHash|routineRecords|requestKey|routineKey|routine-[a-f0-9]{8}-/,
  );
  expect(!!result.isError, JSON.stringify(result.content)).toBe(invalid);
  return result.structuredContent;
}
