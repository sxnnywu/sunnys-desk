import { readRequestBody } from "@modelcontextprotocol/sdk/server/requestBody.js";
import { cookies } from "next/headers.js";
import { z } from "zod";
import type { ChangeMode } from "../lib/changeTypes";
import { extraPermissions } from "../lib/extraPermissions";
import { localFolder } from "./access";
import {
  digest,
  grants,
  grantScopes,
  issuer,
  matches,
  nonce,
  reply,
  save,
  scope,
  scopes,
  sign,
  unavailable,
  verify,
  type Grant,
} from "./mcpAuth";

export const invalid = (error = "invalid_request") => reply({ error }, 400);
export function singleParams(params: URLSearchParams) {
  const values = Object.fromEntries(params);
  return params.size === Object.keys(values).length ? values : null;
}

export async function jsonBody(req: Request): Promise<unknown> {
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
  )
    return null;
  const body = await readRequestBody(req, 16384);
  if (body.tooLarge) return null;
  try {
    return JSON.parse(body.text);
  } catch {
    return null;
  }
}

// Never fetch URLs from registration metadata. Restrict native clients to
// loopback and hosted clients to the documented OpenAI callback paths.
function callback(value: string) {
  try {
    const u = new URL(value);
    if (
      u.href !== value ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      /[?#]/.test(value)
    )
      return false;
    if (u.origin === "https://chatgpt.com")
      return /^\/connector_platform_oauth_redirect$|^\/connector\/oauth\/[A-Za-z0-9_-]+$/.test(
        u.pathname,
      );
    return (
      u.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) &&
      /^\/[a-zA-Z0-9_./~-]*$/.test(u.pathname)
    );
  } catch {
    return false;
  }
}

// The change capability includes read access (a current planner version is
// required on every edit). An omitted scope defaults to read only.
const requestedScope = z.string().refine((value) => {
  const names = value.split(" ");
  return (
    names.includes(scope) &&
    names.every((name) => scopes.includes(name)) &&
    new Set(names).size === names.length
  );
});
const registration = z.object({
  client_name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\p{Cc}\p{Cf}]*$/u)
    .default("Unnamed client"),
  redirect_uris: z.array(z.string().max(256).refine(callback)).min(1).max(4),
  token_endpoint_auth_method: z
    .enum(["none", "client_secret_basic", "client_secret_post"])
    .default("none"),
  scope: requestedScope.optional(),
  grant_types: z
    .array(z.enum(["authorization_code", "refresh_token"]))
    .optional(),
  response_types: z.array(z.literal("code")).optional(),
});

export async function register(req: Request) {
  const origin = issuer(req);
  if (!origin) return unavailable();
  const input = registration.safeParse(await jsonBody(req));
  if (!input.success) return invalid("invalid_client_metadata");
  const client = input.data;
  const secret =
    client.token_endpoint_auth_method === "none" ? undefined : nonce();
  // Signed registration receipts avoid a public database-write endpoint.
  const client_id = await sign(origin, "client", {
    ...client,
    jti: nonce(),
    secretHash: secret && digest(secret),
  });
  return reply(
    {
      ...client,
      client_id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(secret && { client_secret: secret, client_secret_expires_at: 0 }),
      scope: client.scope ?? scopes.join(" "),
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    201,
  );
}

function consentCookie() {
  return {
    name: localFolder() ? "desk-mcp-consent" : "__Host-desk-mcp-consent",
    options: {
      secure: !localFolder(),
      httpOnly: true,
      path: "/",
      sameSite: "lax" as const,
    },
  };
}
const consent = z.object({
  name: z.string(),
  changes: z.boolean().default(false),
  available: z.array(z.enum(extraPermissions)).default([]),
  redirectUri: z.string().refine(callback),
  state: z.string().optional(),
  challenge: z.string(),
  clientHash: z.string(),
  jti: z.string(),
});
export async function review(origin: string, request: string) {
  const token = (await cookies()).get(consentCookie().name)?.value;
  if (!token) return null;
  const parsed = consent.safeParse(await verify(origin, "consent", token));
  return parsed.success && parsed.data.jti === request ? parsed.data : null;
}
export async function authorize(req: Request) {
  const origin = issuer(req);
  if (!origin) return unavailable();
  const p = singleParams(new URL(req.url).searchParams);
  if (
    !p ||
    p.response_type !== "code" ||
    p.code_challenge_method !== "S256" ||
    !/^[a-zA-Z0-9_-]{43}$/.test(p.code_challenge ?? "") ||
    (p.state?.length ?? 0) > 512
  )
    return invalid();
  if (p.scope !== undefined && !requestedScope.safeParse(p.scope).success)
    return invalid("invalid_scope");
  if (p.resource !== undefined && p.resource !== origin + "/mcp")
    return invalid("invalid_target");
  const client = registration.safeParse(
    await verify(origin, "client", p.client_id),
  );
  if (!client.success || !client.data.redirect_uris.includes(p.redirect_uri))
    return invalid();
  const requested = (p.scope ?? scope).split(" ");
  const registered = client.data.scope?.split(" ") ?? scopes;
  if (requested.some((name) => !registered.includes(name)))
    return invalid("invalid_scope");
  const changes = requested.includes("planner:changes");
  const available = extraPermissions.filter((name) => requested.includes(name));
  const id = nonce();
  const token = await sign(
    origin,
    "consent",
    {
      jti: id,
      name: client.data.client_name,
      changes,
      available,
      redirectUri: p.redirect_uri,
      state: p.state,
      challenge: p.code_challenge,
      clientHash: digest(p.client_id),
    },
    600,
  );
  const { name, options } = consentCookie();
  (await cookies()).set(name, token, { ...options, maxAge: 600 });
  // Neither the PKCE challenge nor the client's state goes in the desk URL.
  return new Response(null, {
    status: 303,
    headers: {
      Location: origin + "/?live=1&connect=" + id,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function decide(
  origin: string,
  request: string,
  allow: boolean,
  mode: ChangeMode = "read",
  permissions: string[] = [],
) {
  const consent = await review(origin, request);
  if (!consent) return invalid();
  const redirect = new URL(consent.redirectUri);
  if (consent.state !== undefined)
    redirect.searchParams.set("state", consent.state);
  redirect.searchParams.set("iss", origin);
  if (allow) {
    if (mode !== "read" && !consent.changes) return invalid("invalid_scope");
    if (permissions.some((name) => !consent.available.some((p) => p === name)))
      return invalid("invalid_scope");
    const now = Date.now();
    const list = await grants(origin);
    const id = digest(consent.jti);
    if (list.all.some((g) => g.id === id)) return invalid();
    const code = nonce();
    const grant: Grant = {
      id,
      name: consent.name,
      changes: consent.changes,
      available: consent.available,
      permissions,
      mode,
      redirectUri: consent.redirectUri,
      resource: origin + "/mcp",
      clientHash: consent.clientHash,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 30 * 86400000).toISOString(),
      pending: {
        codeHash: digest(code),
        challenge: consent.challenge,
        until: now + 120000,
      },
    };
    await save(list, [...list.all, grant]);
    redirect.searchParams.set("code", code);
  } else redirect.searchParams.set("error", "access_denied");
  const { name, options } = consentCookie();
  (await cookies()).set(name, "", { ...options, maxAge: 0 });
  return reply({ redirect: redirect.href });
}

async function authenticateClient(
  origin: string,
  req: Request,
  p: Record<string, string>,
) {
  let id = p.client_id,
    secret = p.client_secret;
  const auth = req.headers.get("authorization");
  if (auth) {
    if (!/^Basic /i.test(auth) || secret !== undefined) return null;
    const pair = Buffer.from(auth.slice(6), "base64").toString().split(":");
    if (pair.length !== 2) return null;
    try {
      const client = decodeURIComponent(pair[0]);
      if (id && id !== client) return null;
      id = client;
      secret = decodeURIComponent(pair[1]);
    } catch {
      return null;
    }
  }
  const client = await verify(origin, "client", id);
  if (!client) return null;
  const method = auth
    ? "client_secret_basic"
    : secret !== undefined
      ? "client_secret_post"
      : "none";
  if (client.token_endpoint_auth_method !== method) return null;
  if (
    method !== "none" &&
    (typeof client.secretHash !== "string" ||
      !matches(secret, client.secretHash))
  )
    return null;
  return digest(id);
}

export async function exchange(req: Request) {
  const origin = issuer(req);
  if (!origin) return unavailable();
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !==
    "application/x-www-form-urlencoded"
  )
    return invalid();
  const body = await readRequestBody(req, 16384);
  if (body.tooLarge) return invalid();
  const p = singleParams(new URLSearchParams(body.text));
  if (!p) return invalid();
  if (p.resource !== undefined && p.resource !== origin + "/mcp")
    return invalid("invalid_target");
  if (p.scope !== undefined && !requestedScope.safeParse(p.scope).success)
    return invalid("invalid_scope");
  const clientHash = await authenticateClient(origin, req, p);
  if (!clientHash) return invalid("invalid_client");
  const bad = () => invalid("invalid_grant");
  let list: Awaited<ReturnType<typeof grants>>;
  let grant: Grant | undefined;
  if (p.grant_type === "authorization_code") {
    if (!p.code || !/^[a-zA-Z0-9._~-]{43,128}$/.test(p.code_verifier ?? ""))
      return bad();
    list = await grants(origin);
    grant = list.here.find(
      (g) =>
        g.clientHash === clientHash &&
        g.pending &&
        matches(p.code, g.pending.codeHash),
    );
    if (
      !grant?.pending ||
      p.redirect_uri !== grant.redirectUri ||
      !matches(p.code_verifier, grant.pending.challenge)
    )
      return bad();
  } else if (p.grant_type === "refresh_token") {
    const token = await verify(origin, "refresh", p.refresh_token);
    if (!token) return bad();
    list = await grants(origin);
    grant = list.here.find(
      (g) => g.clientHash === clientHash && g.id === token.sub,
    );
    if (!grant?.active) return bad();
    if (grant.active.generation !== token.generation) {
      // A used refresh credential reappeared. Invalidate the entire grant.
      await save(
        list,
        list.all.filter((g) => g !== grant),
      );
      return bad();
    }
  } else return invalid("unsupported_grant_type");
  // A refresh or code exchange can narrow access but never add a capability.
  if (p.scope !== undefined) {
    const names = p.scope.split(" ");
    if (names.some((name) => !grantScopes(grant).includes(name)))
      return invalid("invalid_scope");
    grant.changes = names.includes("planner:changes");
    if (!grant.changes) grant.mode = "read";
    grant.available = (grant.available ?? []).filter((name) =>
      names.includes(name),
    );
    grant.permissions = (grant.permissions ?? []).filter((name) =>
      names.includes(name),
    );
  }
  const now = Date.now();
  const seconds = Math.min(
    3600,
    Math.floor((Date.parse(grant.expiresAt) - now) / 1000),
  );
  if (seconds < 1) return bad();
  const access_token = "sd_" + nonce();
  const generation = (grant.active?.generation ?? 0) + 1;
  const refresh_token = await sign(origin, "refresh", {
    sub: grant.id,
    generation,
    exp: Math.floor(Date.parse(grant.expiresAt) / 1000),
  });
  delete grant.pending;
  grant.active = {
    accessHash: digest(access_token),
    until: now + seconds * 1000,
    generation,
  };
  await save(list, list.all);
  return reply({
    access_token,
    token_type: "Bearer",
    expires_in: seconds,
    scope: grantScopes(grant).join(" "),
    refresh_token,
  });
}
