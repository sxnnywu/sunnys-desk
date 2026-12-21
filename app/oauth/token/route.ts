import { exchange } from "../../../server/oauth";
import { unavailable } from "../../../server/mcpAuth";
export function POST(req: Request) {
  return exchange(req).catch(unavailable);
}
