import {
  sameOrigin,
  signIn,
  signOut,
  configured,
  localFolder,
  json,
} from "../../../server/access";

export async function POST(req: Request) {
  if (!sameOrigin(req) || localFolder() || !configured()) return json({}, 403);
  try {
    const { credential } = await req.json();
    if (typeof credential === "string" && (await signIn(credential)))
      return json({ ok: true });
  } catch {
    /* Don't echo credentials or token verification details. */
  }
  return json({}, 403);
}
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({}, 403);
  await signOut();
  return json({ ok: true });
}
