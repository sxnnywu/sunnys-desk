import { register } from "../../../server/oauth";
import { unavailable } from "../../../server/mcpAuth";
export function POST(req: Request) {
  return register(req).catch(unavailable);
}
