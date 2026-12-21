import {
  authorized,
  challenge,
  configured,
  localFolder,
  sameOrigin,
  json,
} from "../../../server/access";
import { readDesk, updateDesk } from "../../../server/storage";
import { validDesk } from "../../../lib/deskFormat";
import { pendingCount } from "../../../server/scheduleChanges";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  if (!sameOrigin(req)) return json({}, 403);
  if (!localFolder() && !configured()) return json({ setup: true }, 503);
  if (!(await authorized())) return challenge();
  try {
    const { record } = await readDesk();
    const inbox =
      req.headers.get("x-include-pending") === "1"
        ? { pendingCount: pendingCount(record) }
        : {};
    if (req.headers.get("x-current-version") === record.version)
      return json({ unchanged: true, ...inbox });
    return json({
      version: record.version,
      document: record.document,
      local: !!localFolder(),
      ...inbox,
    });
  } catch {
    return json({ unavailable: true }, 503);
  }
}

export async function PUT(req: Request) {
  if (!sameOrigin(req) || !(await authorized())) return json({}, 403);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return json({}, 415);
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 3500000) return json({}, 413);
  let request;
  try {
    request = JSON.parse(raw);
  } catch {
    return json({}, 400);
  }
  if (typeof request?.version !== "string" || !validDesk(request.document))
    return json({}, 400);
  try {
    const version = await updateDesk(request.document, request.version);
    return version ? json({ version }) : json({ conflict: true }, 409);
  } catch {
    return json({ unavailable: true }, 503);
  }
}
