import { authorized, sameOrigin } from "../../../server/access";
import {
  grants,
  issuer,
  publicConnection,
  reply,
  save,
  unavailable,
} from "../../../server/mcpAuth";
import { decide, invalid, jsonBody, review } from "../../../server/oauth";
import { readDesk } from "../../../server/storage";
import { findOpenWindows } from "../../../lib/plannerRead";
import { validPermissions } from "../../../lib/extraPermissions";

async function handle(req: Request) {
  if (!sameOrigin(req) || !(await authorized()))
    return reply({ error: "forbidden" }, 403);
  const origin = issuer(req);
  if (!origin) return unavailable();
  if (req.method === "GET") {
    const request = new URL(req.url).searchParams.get("request");
    if (request !== null) {
      const client = await review(origin, request);
      if (!client) return invalid();
      return reply({
        connections: [],
        request: {
          name: client.name,
          redirectUri: client.redirectUri,
          changes: client.changes,
          available: client.available,
        },
      });
    }
    return reply({
      connections: (await grants(origin)).here.reverse().map(publicConnection),
    });
  }
  const body = (await jsonBody(req)) as {
    action?: string;
    id?: string;
    request?: string;
    mode?: unknown;
    permissions?: unknown;
  } | null;
  const mode = body?.mode;
  const permissions = body?.permissions;
  if (permissions !== undefined && !validPermissions(permissions))
    return invalid();
  if (
    mode !== undefined &&
    mode !== "read" &&
    mode !== "propose" &&
    mode !== "direct"
  )
    return invalid();
  if (body?.action === "access" && typeof body.id === "string" && mode) {
    const list = await grants(origin);
    const grant = list.here.find((g) => g.id === body.id);
    if (
      !grant?.active ||
      (!grant.changes && (mode !== "read" || !grant.available?.length)) ||
      permissions?.some((p) => !grant.available?.includes(p))
    )
      return invalid("invalid_scope");
    grant.mode = mode;
    if (permissions) grant.permissions = permissions;
    await save(list, list.all);
    return reply({ ok: true });
  }
  if (body?.action === "test") {
    const { record } = await readDesk();
    return reply({ ok: true, date: findOpenWindows(record.document).date });
  }
  if (body?.action === "revoke" && typeof body.id === "string") {
    const list = await grants(origin);
    if (list.here.some((g) => g.id === body.id))
      await save(
        list,
        list.all.filter((g) => g.id !== body.id),
      );
    return reply({ ok: true });
  }
  if (
    (body?.action === "allow" || body?.action === "deny") &&
    typeof body.request === "string"
  )
    return decide(
      origin,
      body.request,
      body.action === "allow",
      mode,
      permissions,
    );
  return invalid();
}
const endpoint = (request: Request) => handle(request).catch(unavailable);
export { endpoint as GET, endpoint as POST };
