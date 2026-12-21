import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers.js";
import { randomUUID } from "node:crypto";

const sessionName = "__Host-desk";
const challengeName = "__Host-desk-login";
const cookieOptions = {
  secure: true,
  httpOnly: true,
  sameSite: "lax",
  path: "/",
} as const;
const owner = () => process.env.DESK_OWNER_EMAIL?.trim().toLowerCase();
const key = () => new TextEncoder().encode(process.env.DESK_SESSION_SECRET);
const lifetime = 60 * 60 * 24 * 7;
export function localFolder() {
  return !process.env.VERCEL && process.env.DESK_MODE === "local"
    ? process.env.DESK_LOCAL_DIR
    : undefined;
}
export function configured() {
  return !!(
    process.env.GOOGLE_CLIENT_ID &&
    owner() &&
    key().byteLength >= 32 &&
    process.env.BLOB_READ_WRITE_TOKEN
  );
}
export function sameOrigin(request: Request) {
  const host = request.headers.get("host");
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (
    !host ||
    request.headers.get("x-desk") !== "1" ||
    (site && site !== "same-origin")
  )
    return false;
  if (localFolder() && !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host))
    return false;
  const expected =
    (localFolder() ? new URL(request.url).protocol : "https:") + "//" + host;
  return (!origin && request.method === "GET") || origin === expected;
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      Vary: "Cookie",
    },
  });
}
export async function authorized() {
  if (localFolder()) return true;
  if (!configured()) return false;
  const session = (await cookies()).get(sessionName)?.value;
  if (!session) return false;
  try {
    const { payload } = await jwtVerify(session, key(), {
      algorithms: ["HS256"],
      issuer: "sunny-desk",
      audience: "planner",
    });
    return !!payload.sub && payload.email === owner() && !!payload.exp;
  } catch {
    return false;
  }
}
export async function challenge() {
  const nonce = randomUUID();
  (await cookies()).set(challengeName, nonce, {
    ...cookieOptions,
    maxAge: 300,
    sameSite: "strict",
  });
  return json({ clientId: process.env.GOOGLE_CLIENT_ID, nonce }, 401);
}
export async function signIn(credential: string) {
  const jar = await cookies();
  const nonce = jar.get(challengeName)?.value;
  // Expiring a __Host- cookie also requires Secure and Path=/.
  jar.set(challengeName, "", {
    ...cookieOptions,
    sameSite: "strict",
    maxAge: 0,
  });
  if (!nonce || !credential || credential.length > 8192) return false;
  const { OAuth2Client } = await import("google-auth-library");
  const audience = process.env.GOOGLE_CLIENT_ID!;
  const ticket = await new OAuth2Client(audience).verifyIdToken({
    idToken: credential,
    audience,
  });
  const identity = ticket.getPayload();
  if (
    !identity?.sub ||
    !identity.email_verified ||
    identity.email?.toLowerCase() !== owner() ||
    !("nonce" in identity) ||
    identity.nonce !== nonce
  )
    return false;
  const session = await new SignJWT({ email: owner() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("sunny-desk")
    .setAudience("planner")
    .setSubject(identity.sub)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + lifetime)
    .sign(key());
  jar.set(sessionName, session, { ...cookieOptions, maxAge: lifetime });
  return true;
}
export async function signOut() {
  const jar = await cookies();
  for (const name of [sessionName, challengeName])
    jar.set(name, "", { ...cookieOptions, maxAge: 0 });
}
