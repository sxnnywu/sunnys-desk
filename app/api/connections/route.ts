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
        request: { name: client.name, redirectUri: client.redirectUri },
      });
    }
    return reply({
      connections: (await grants(origin)).here.map(publicConnection),
    });
  }
  const body = (await jsonBody(req)) as {
    action?: string;
    id?: string;
    request?: string;
  } | null;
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
    return decide(origin, body.request, body.action === "allow");
  return invalid();
}
const endpoint = (request: Request) => handle(request).catch(unavailable);
export { endpoint as GET, endpoint as POST };
