import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { configured, localFolder } from "./access";
import { readConnections, updateConnections } from "./storage";
import type { ChangeMode } from "../lib/changeTypes";
import { extraPermissions } from "../lib/extraPermissions";

export const scope = "planner:read";
export const scopes = [scope, "planner:changes", ...extraPermissions];
export function grantScopes(grant: Connection) {
  return [
    scope,
    ...(grant.changes ? ["planner:changes"] : []),
    ...(grant.available ?? []),
  ];
}
export function insufficientScope(
  grant: Grant,
  id: string | number,
  required = "planner:changes",
) {
  const resource = new URL(grant.resource);
  const text =
    "Reconnect to request additional access. Choose your permissions in Sunny's Desk.";
  const requested = [...new Set([...grantScopes(grant), required])];
  const challenge = `Bearer error="insufficient_scope", error_description="${text}", scope="${requested.join(" ")}", resource_metadata="${resource.origin}/.well-known/oauth-protected-resource/mcp"`;
  // ChatGPT triggers a reconnect from the tool result. Native clients use
  // the HTTP step-up challenge instead. Neither path executes the tool.
  if (new URL(grant.redirectUri).origin === "https://chatgpt.com") {
    return reply({
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text }],
        _meta: { "mcp/www_authenticate": [challenge] },
      },
    });
  }
  return reply({ error: "insufficient_scope" }, 403, {
    "WWW-Authenticate": challenge,
  });
}
export const nonce = () => randomBytes(32).toString("base64url");
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
export function matches(value: string, hash: string) {
  return timingSafeEqual(Buffer.from(digest(value)), Buffer.from(hash));
}
export function reply(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}
export const unavailable = () =>
  reply({ error: "temporarily_unavailable" }, 503);

// Never infer a public OAuth issuer from untrusted forwarded host headers.
// Do not make production grants usable on preview or branch deployments.
export function issuer(req: Request) {
  const host = req.headers.get("host");
  if (!host) return null;
  if (localFolder()) {
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return null;
    return "http://" + host;
  }
  if (!configured() || process.env.VERCEL_ENV !== "production") return null;
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return domain && host === domain ? "https://" + domain : null;
}

function signingKey() {
  const folder = localFolder();
  if (folder) {
    // Standalone local desks never borrow the cloud session key.
    const file = join(folder, "mcp.key");
    try {
      return readFileSync(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      const key = randomBytes(32);
      writeFileSync(file, key, { mode: 0o600, flag: "wx" });
      return key;
    }
  }
  if (!configured()) throw Error("Unconfigured");
  return createHmac("sha256", process.env.DESK_SESSION_SECRET!)
    .update("mcp-v1:" + process.env.DESK_OWNER_EMAIL!.trim().toLowerCase())
    .digest();
}

export async function sign(
  origin: string,
  purpose: string,
  payload: JWTPayload,
  lifetime?: number,
) {
  const token = new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(purpose)
    .setIssuer(origin)
    .setIssuedAt();
  if (lifetime)
    token.setExpirationTime(Math.floor(Date.now() / 1000) + lifetime);
  return token.sign(signingKey());
}
export async function verify(origin: string, purpose: string, token: string) {
  if (!token || token.length > 4096) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      algorithms: ["HS256"],
      issuer: origin,
      audience: purpose,
    });
    return payload;
  } catch {
    return null;
  }
}

export type Connection = {
  id: string;
  name: string;
  redirectUri: string;
  createdAt: string;
  expiresAt: string;
  // An absent capability on pre-existing credentials always means read only.
  changes?: boolean;
  mode?: ChangeMode;
  // OAuth places an upper bound on the permissions the owner can select.
  available?: string[];
  permissions?: string[];
};
export type Grant = Connection & {
  resource: string;
  clientHash: string;
  // A pending code can never authorize a tool request.
  pending?: { codeHash: string; challenge: string; until: number };
  active?: { accessHash: string; until: number; generation: number };
};

export async function grants(origin: string) {
  const { record } = await readConnections();
  const all = (record.document ?? []) as Grant[];
  const now = Date.now();
  const valid = all.filter(
    (g) =>
      Date.parse(g.expiresAt) > now && (!g.pending || g.pending.until > now),
  );
  return {
    version: record.version,
    all: valid,
    here: valid.filter((g) => g.resource === origin + "/mcp"),
  };
}

// CAS makes code exchanges single-use, even across separate serverless invocations.
// Never retry a decision made against a stale grant list.
export async function save(
  list: Awaited<ReturnType<typeof grants>>,
  updated: Grant[],
) {
  if (!(await updateConnections(updated, list.version)))
    throw Error("Connection changed");
}
export function publicConnection({
  id,
  name,
  redirectUri,
  createdAt,
  expiresAt,
  changes = false,
  mode = "read",
  available = [],
  permissions = [],
}: Connection) {
  return {
    id,
    name,
    redirectUri,
    createdAt,
    expiresAt,
    changes,
    mode,
    available,
    permissions,
  };
}

export async function authenticateMcp(req: Request): Promise<Response | Grant> {
  const origin = issuer(req);
  if (!origin) return unavailable();
  const browserOrigin = req.headers.get("origin");
  if (browserOrigin !== null && browserOrigin !== origin)
    return reply({ error: "forbidden" }, 403);
  const auth = req.headers.get("authorization");
  const token = /^Bearer (sd_[A-Za-z0-9_-]{43})$/i.exec(auth ?? "")?.[1];
  if (token) {
    try {
      const { here } = await grants(origin);
      const grant = here.find(
        (g) =>
          g.active &&
          g.active.until > Date.now() &&
          matches(token, g.active.accessHash),
      );
      if (grant) return grant;
    } catch {
      return unavailable();
    }
  }
  const challenge =
    'Bearer resource_metadata="' +
    origin +
    '/.well-known/oauth-protected-resource/mcp", scope="' +
    scope +
    '"';
  return reply({ error: auth ? "invalid_token" : "unauthorized" }, 401, {
    "WWW-Authenticate": challenge + (auth ? ', error="invalid_token"' : ""),
  });
}
