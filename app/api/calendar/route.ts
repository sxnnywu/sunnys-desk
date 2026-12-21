import {
  authorized,
  json,
  localFolder,
  sameOrigin,
} from "../../../server/access";

export const dynamic = "force-dynamic";

// This is the same public web client ID as sign-in. Local sample workspaces
// bypass owner authentication and must never connect to a real calendar.
export async function GET(request: Request) {
  if (!sameOrigin(request) || localFolder() || !(await authorized()))
    return json({ error: "forbidden" }, 403);
  return json({
    clientId: process.env.GOOGLE_CLIENT_ID,
    owner: process.env.DESK_OWNER_EMAIL!.trim().toLowerCase(),
  });
}
