# Use Sunny’s Desk with MCP

Ask “What’s left today?”, “Suggest a new time for reading before my call” or “Add a task to buy stamps on Friday.” The server uses the same week, exceptions, automatic ends, protected routines and flexible reservations as the planner.

## Review and apply changes

1. Ask an assistant to **suggest** a change. Open the review link or the **Schedule changes** inbox in the planner. Compare dates, times, categories, deadlines, completion and any affected automatic ends.
2. **Approve** saves the whole proposal together. **Dismiss** leaves the planner alone. If the schedule on an affected day changes, ask for a fresh suggestion. Other days can still have pending proposals.
3. In **History**, check which connection made a change. **Undo** restores the latest applied change while the schedule is still current. This works for approvals and direct edits.

Only the signed-in owner can decide. A request for a preview always goes to the inbox. A direct request follows the connection setting.

| Access | What the assistant can do |
| --- | --- |
| Read only | Read any date and find available time |
| Propose changes | Send changes to the inbox and check their status |
| Direct edits | Also add, edit, move or complete one ordinary task immediately |

Fixed events, repeats, flexible reservations, conflicts, deletions, reopening a task, multiple changes and adjustments to neighboring automatic ends always need review. Repeat changes apply to one occurrence. Edit protected routine rules in the planner. An assistant cannot approve, dismiss, undo or give itself access.

## Connect an app

1. In the hosted desk, open **Desk settings → Connections**. **Test connection** checks whether the planner can be read without sharing anything. Copy the server URL ending in `/mcp`.
2. Add the URL to a client below. Choose OAuth with dynamic client registration (DCR) if asked.
3. Sign in to the desk as its owner. Check the callback address and approve only requests you started. The app supplies its own display name. **Deny** returns no code.

Access starts off. An approval grants one client access to **any date** for up to 30 days. The `planner:read` scope includes titles, categories, planned times, status, deadlines, routines and availability. Text in a title is visible to that client. Separate notes, source metadata, logs, money, shelf entries, follower history, backups and credentials are excluded.

The planner defaults to **Read only**. Request `planner:changes` alongside `planner:read` to see the other planner settings. Three optional permissions start unchecked and work independently of the planner setting.

| Permission | Scope | What it allows |
| --- | --- | --- |
| Learning shelf | `shelf:manage` | Search items including notes, save links and ideas, and update progress or status |
| Log money | `money:log` | Append one expense or income record in dollars |
| Log meals | `meals:log` | Append one meal or drink with optional nutrition details |

These actions save immediately when enabled. The logging tools cannot retrieve, edit or delete prior entries. They cannot move money. Correct entries in **Logs**. Planner notes, goals and follower counts stay private.

Change the selected permissions later in **Connections**. Older credentials keep their original access. Reconnect for missing scopes. A client registered with fewer scopes may need a fresh registration. Refreshing an old token cannot add access.

Use **Revoke** in Connections to block future requests, including token refresh. A client may retain answers already received. Start a separate login per client so revoking one leaves the others alone. If two installations share credentials, they also share a grant.

### Codex

Replace the example URL with the address you copied.

```sh
codex mcp add sunnys-desk --url https://your-production-domain.example/mcp
```

To make all permission choices available, run the following and select the access you want in Sunny’s Desk.

```sh
codex mcp login sunnys-desk --scopes planner:read,planner:changes,shelf:manage,money:log,meals:log --oauth-client-registration dcr
```

Try “Use sunnys-desk to find my free windows of at least 45 minutes today.” [Codex MCP setup](https://developers.openai.com/codex/mcp/).

### ChatGPT, Dot and other clients

For a ChatGPT workspace with custom MCP app support, create a private app with the hosted HTTPS URL, OAuth and DCR. Leave preconfigured client credentials blank. Review the redirect shown by ChatGPT against the [OpenAI OAuth callback documentation](https://developers.openai.com/apps-sdk/build/auth/). Complete sign-in and enable the app in a conversation. This is a connection to your own workspace, with no public app submission.

For an existing private app, refresh its tools and reconnect for the additional scopes. When Dot uses the same ChatGPT connection, both share its permissions and history. Client confirmation prompts can still appear independently of desk approval.

A generic client needs [Streamable HTTP](https://modelcontextprotocol.io/specification/latest/basic/transports), OAuth discovery, DCR and PKCE S256. Use the exact URL without a trailing slash. The server accepts loopback HTTP callbacks for native apps and OpenAI's ChatGPT connector callbacks. It rejects other hosted callbacks. A client that only supports static bearer keys or client metadata documents needs another integration.

## Tool reference

| Tool | Example arguments | Result |
| --- | --- | --- |
| `get_day` | `{"date":"2027-03-01"}` | Planned items with stable opaque IDs, automatic end indicators, current, next, conflicts and availability |
| `find_open_windows` | `{"minMinutes":60}` | Only time windows of at least an hour, plus totals for the full day without item names |
| `propose_schedule_change` | `{"version":"<version>","requestId":"plan-001","changes":[{"action":"edit","date":"2027-03-01","id":"<item id>","start":"14:00"}]}` | A pending preview with a review link |
| `apply_schedule_change` | `{"version":"<version>","requestId":"task-001","change":{"action":"add","title":"Buy stamps","date":"2027-03-05","due":"2027-03-08"}}` | An applied change or a pending preview if approval is required |
| `get_schedule_change` | `{"requestId":"plan-001"}` | Status of a request from this connection |
| `get_time_summary` | `{"date":"2027-03-01"}` | Planned minutes by day and category, automatic ends, overlaps and the previous week's total |
| `find_learning_items` | `{"context":"walk","minutes":25}` | Up to three active shelf suggestions by default. Items with unknown duration can appear last |
| `save_learning_item` | `{"requestId":"shelf-001","kind":"Podcast","title":"An interview","context":"walk","minutes":20}` | A saved shelf item with an ID and version |
| `update_learning_item` | `{"requestId":"shelf-002","id":"<item id>","version":"<item version>","status":"Continue","resume":"12:30"}` | Updated shelf item. Search again if someone has changed it |
| `log_transaction` | `{"requestId":"money-001","type":"Expense","amount":18.50,"label":"Groceries"}` | Confirmation of a single new entry |
| `log_meal` | `{"requestId":"meal-001","title":"Soup","meal":"Lunch"}` | Confirmation of a single meal. Only include calories or macro grams when supplied |

For shelf and log writes, use a unique request ID per action. Retry the same action with identical arguments and ID. The desk keeps up to 100 recent receipts privately until the corresponding grants expire. Searching the shelf never schedules anything.

Read `get_day` for the affected dates and supply its current `version`. For a move, identify the original `date` and set `toDate`. Changing only the start preserves duration or an automatic end. Use a new request ID for a new action and reuse the exact arguments on a retry. A group of up to 12 changes belongs in one proposal. The server retains up to 24 current proposals and roughly 50 recent decisions privately outside the exported desk. The planner and each decision are saved in one conditional write. A stale client must read the day again.

Dates are optional and use the desk's local day in America/Toronto. A date is `YYYY-MM-DD` in 1900–2100. Times are local, with `24:00` for midnight at the end of a day. Minimum duration is an integer from 1 to 1440 minutes. A blank end follows the next later item that day. A final open start has unknown duration. When `uncertain` is true, treat openings as provisional. Unplaced reservations reduce total unclaimed time without blocking a particular gap. Elapsed time and task completion are distinct.

## Try a fictional workspace

From the repository root with Node 24, run `npm ci`, `npm run build` and `npm run mcp:sample`. This starts a fresh temporary workspace on loopback with the sample week shifted to today. Each start is independent. Keep this local server on loopback because the sample owner screen skips Google sign-in.

1. Open [the sample desk](http://127.0.0.1:3239/?live=1).
2. Run `codex mcp add desk-sample --url http://127.0.0.1:3239/mcp` or use another local client. Approve access in the sample desk.
3. Compare the availability tools against the display. To test edits, sign in with the scopes above using the name `desk-sample`. Propose a move, approve it and undo it from History. Try saving a shelf item and logging a meal twice with the same request ID to check that the meal only appears once. Revoke the app and check that further requests require sign-in. Run `codex mcp remove desk-sample` if added and stop the sample server with Ctrl+C.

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

The tests use two independent SDK clients and synthetic data. They cover matching 165 unclaimed minutes, placing a reservation without counting it twice, direct edits, approvals, dismissal, retries, conflicting saves, undo, scope enforcement, token rotation, revocation and excluded private fields. Run `tests/proposal-ui.spec.ts` for mobile review and sync checks. For live client verification, check tool discovery separately in each client and use a fictional desk for edit tests.
