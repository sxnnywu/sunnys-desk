import { issuer, reply, scope, unavailable } from "../../../server/mcpAuth";
export function GET(req: Request) {
  const origin = issuer(req);
  if (!origin) return unavailable();
  return reply({
    issuer: origin,
    authorization_endpoint: origin + "/oauth/authorize",
    registration_endpoint: origin + "/oauth/register",
    token_endpoint: origin + "/oauth/token",
    scopes_supported: [scope],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  });
}
