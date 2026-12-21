import { issuer, reply, scopes, unavailable } from "../../../server/mcpAuth";
export function GET(req: Request) {
  const origin = issuer(req);
  if (!origin) return unavailable();
  return reply({
    resource: origin + "/mcp",
    authorization_servers: [origin],
    scopes_supported: scopes,
    bearer_methods_supported: ["header"],
    resource_name: "Sunny’s Desk planner",
  });
}
