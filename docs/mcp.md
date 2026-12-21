# Read the planner with MCP

Ask “What’s left today?” or “Can I fit an uninterrupted hour in tomorrow?” The server uses the same week, exceptions, automatic ends, protected routines and flexible reservations as the planner.

## Connect an app

1. In the hosted desk, open **Desk settings → Connections**. **Test connection** checks whether the planner can be read without sharing anything. Copy the server URL ending in `/mcp`.
2. Add the URL to a client below. Choose OAuth with dynamic client registration (DCR) if asked.
3. Sign in to the desk as its owner. Check the callback address and approve only requests you started. The app supplies its own display name. **Deny** returns no code.

Access starts off. An approval grants one client access to **any date** for up to 30 days. The scope is `planner:read`. This includes titles, categories, planned times, status, deadlines, routines and availability. Text in a title is visible to that client. Separate notes, source metadata, logs, money, shelf entries, follower history, backups and credentials are excluded. Clients cannot change the planner.

Use **Revoke** in Connections to block future requests, including token refresh. A client may retain answers already received. Start a separate login per client so revoking one leaves the others alone. If two installations share credentials, they also share a grant.

### Codex

Replace the example URL with the address you copied.

```sh
codex mcp add sunnys-desk --url https://your-production-domain.example/mcp
```

If the browser flow doesn't start, run `codex mcp login sunnys-desk`. If a client asks for a registration method, select DCR. After approval, try “Use sunnys-desk to find my free windows of at least 45 minutes today.” [Codex MCP setup](https://developers.openai.com/codex/mcp/).

### ChatGPT and other clients

For a ChatGPT workspace with custom MCP app support, create a private app with the hosted HTTPS URL, OAuth and DCR. Leave preconfigured client credentials blank. Review the redirect shown by ChatGPT against the [OpenAI OAuth callback documentation](https://developers.openai.com/apps-sdk/build/auth/). Complete sign-in and enable the app in a conversation. This is a connection to your own workspace, with no public app submission.

A generic client needs [Streamable HTTP](https://modelcontextprotocol.io/specification/latest/basic/transports), OAuth discovery, DCR and PKCE S256. Use the exact URL without a trailing slash. The server accepts loopback HTTP callbacks for native apps and OpenAI's ChatGPT connector callbacks. It rejects other hosted callbacks. A client that only supports static bearer keys or client metadata documents needs another integration.

## Tool reference

| Tool | Example arguments | Result |
| --- | --- | --- |
| `get_day` | `{"date":"2027-03-01"}` | Planned items with stable opaque IDs, automatic end indicators, current, next, conflicts and availability |
| `find_open_windows` | `{"minMinutes":60}` | Only time windows of at least an hour, plus totals for the full day without item names |

Dates are optional and use the desk's local day in America/Toronto. A date is `YYYY-MM-DD` in 1900–2100. Times are local, with `24:00` for midnight at the end of a day. Minimum duration is an integer from 1 to 1440 minutes. A blank end follows the next later item that day. A final open start has unknown duration. When `uncertain` is true, treat openings as provisional. Unplaced reservations reduce total unclaimed time without blocking a particular gap. Elapsed time and task completion are distinct.

## Try a fictional workspace

From the repository root with Node 24, run `npm ci`, `npm run build` and `npm run mcp:sample`. This starts a fresh temporary workspace on loopback with the sample week shifted to today. Each start is independent. Keep this local server on loopback because the sample owner screen skips Google sign-in.

1. Open [the sample desk](http://127.0.0.1:3239/?live=1).
2. Run `codex mcp add desk-sample --url http://127.0.0.1:3239/mcp` or use another local client. Approve access in the sample desk.
3. Compare both tools against the displayed availability. Revoke the app in the sample desk and check that further requests require sign-in. Run `codex mcp remove desk-sample` if added and stop the sample server with Ctrl+C.

## Deployment and checks

The production issuer uses Vercel's `VERCEL_PROJECT_PRODUCTION_URL`. The production domain, OAuth issuer and MCP endpoint must use the same host. The hosted desk must already have Google sign-in and private Blob storage configured. Preview deployments cannot issue grants. Registration alone grants no access. Access tokens last up to one hour. Refresh credentials rotate and expire with the grant. Connections are held in a separate private object, outside planner backups. No client secret belongs in a repository or chat message.

Run `npm test` for planner parity and privacy checks. For the browser and SDK checks on macOS, build first, then use the same empty temporary folder in both terminals.

```sh
export DESK_LOCAL_DIR=$(mktemp -d /private/tmp/desk-mcp.XXXXXX)
echo "$DESK_LOCAL_DIR"
DESK_MODE=local npm run start -- --port 3238
```

In the second terminal, set `DESK_LOCAL_DIR` to the path printed above, then run

```sh
DESK_STORAGE_TESTS=1 DESK_MCP_TESTS=1 DESK_URL=http://127.0.0.1:3238 npm run e2e -- tests/mcp.spec.ts --workers=1
```

The tests create synthetic data. They cover independent grants, matching 165 unclaimed minutes, fresh reads, authorization denial, code reuse, token rotation, revocation, unavailable writes and excluded private fields. Codex CLI and two MCP SDK clients were exercised locally. ChatGPT and Dot have not been verified end to end.
