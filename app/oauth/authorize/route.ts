import { authorize } from "../../../server/oauth";
import { unavailable } from "../../../server/mcpAuth";
export function GET(req: Request) {
  return authorize(req).catch(unavailable);
}
