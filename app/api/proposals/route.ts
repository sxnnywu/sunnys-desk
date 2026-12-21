import { z } from "zod";
import { authorized, sameOrigin, json } from "../../../server/access";
import { grants, issuer } from "../../../server/mcpAuth";
import { jsonBody } from "../../../server/oauth";
import { decideChange, inbox } from "../../../server/scheduleChanges";
import { readDesk } from "../../../server/storage";

const decision = z.strictObject({
  id: z.uuid(),
  action: z.enum(["approve", "dismiss", "undo"]),
  version: z.string().min(1).max(128),
});

async function handle(req: Request) {
  if (!sameOrigin(req) || !(await authorized()))
    return json({ error: "Sign in to review changes." }, 403);
  const origin = issuer(req);
  if (!origin) return json({ error: "This desk is unavailable." }, 503);
  const { here } = await grants(origin);
  if (req.method === "GET") return json(inbox((await readDesk()).record, here));
  const body = decision.safeParse(await jsonBody(req));
  if (!body.success) return json({ error: "Invalid request." }, 400);
  try {
    return json(inbox(await decideChange(body.data, here), here));
  } catch (err) {
    if (err instanceof RangeError) return json({ error: err.message }, 409);
    throw err;
  }
}

const endpoint = (req: Request) =>
  handle(req).catch(() =>
    json(
      {
        error: "Couldn’t reach your desk. Refresh to check the latest changes.",
      },
      503,
    ),
  );
export { endpoint as GET, endpoint as POST };
