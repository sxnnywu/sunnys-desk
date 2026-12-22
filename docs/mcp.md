# Use Sunny’s Desk with MCP

Ask “What’s left today?”, “Suggest a new time for reading before my call” or “Add a task to buy stamps on Friday.” The server uses the same week, exceptions, automatic ends, protected routines and flexible reservations as the planner.

## Planning with an assistant

Use **Desk assistant** (sparkle icon or **A**) to try the same suggestions locally. In a connected client, ask “I’m running 30 minutes late. Show what could move, keep my appointments fixed and send me a proposal.” The client can call `suggest_day_plan` to draft the moves. To send them for review it uses `propose_schedule_change` with the returned version, the complete set of changes and a new request ID. An empty draft needs no write.

For a weekly check-in, ask “Which day has the most uninterrupted time and what’s due?” A weekly brief summarizes seven calendar days starting Monday. It flags uncertain durations and leaves private weekly goals, the shelf, undated inbox items without deadlines and logs out of the response. Shelf search still uses its separate permission. The assistant can also find a continuous focus window without adding a calendar block.

## Flexible routines

Ask “Am I on track with workouts this week?” or “I missed today’s workout. Suggest a new plan for the rest of the week.” Existing connections can refresh their tools. Routine reads use `planner:read`. Every routine change requires `planner:changes` and a decision in **Schedule changes**, including requests from a connection with direct edits.

1. Call `get_flexible_routines` with a date in the period. Check `progress` for completions, outstanding sessions, time already booked and time still needed. A nested session uses its parent's protected window without a separate calendar block. A past end time does not establish completion.
2. Use the returned `version`, a fresh `requestId` and one `command` in `propose_routine_change`. For an individual session, use its occurrence `id` and original `first` as `date`. Its calendar block has a separate ID. Share the review link and mention any sessions that could not fit.
3. Check `get_schedule_change` after review. If the schedule, routine rules or recorded progress changed, request a fresh plan. **Undo** restores the previous rules, progress records and calendar blocks together.

| Command | What to supply |
| --- | --- |
| `create` | A `routine` definition with title, category, period, since, count, minutes, priority, strategy and carry. Set `plan` to true to propose initial slots. |
| `edit`, `pause` | The definition’s `routineId`. Edit with the complete updated `routine` from the read result, keeping its original `since`. Changes start next period, or on the original start day for future routines. For pause, provide the last active `date`. |
| `plan` | `routineId` and `date`. Set `rebalance` to true to reconsider scheduled slots. To place just one session, use `occurrenceId` and supply `occurrenceDate` if it belongs to an older period. |
| `move`, `unschedule` | The occurrence `id` and original `date`. Move also takes `toDate`, `start` and `end`. Unscheduling removes only the block. |
| `complete`, `miss`, `skip`, `reopen` | The occurrence `id` and original `date`. A miss with `rebalance` set to true includes the revised plan in the same approval. |
| `windDownPair` | Start on `date` with daily journalling followed by reading. Each prefers 30 minutes. Their minimums are 10 and 15 minutes respectively. Both expire daily. |
| `wind_down` | Adjust one night's `date`, `start` and `end` (bedtime). Check both days first. The next wake time stays fixed. Only set `allowLessSleep` when explicitly requested. The review shows the change in sleep. |
| `report` | Supply `date` and up to 12 nested `results`, each with an occurrence `id` and `status` of `completed`, `missed` or `skipped`. All results share one review and undo. |

### Nested sessions

For a custom routine, include `"placement":{"mode":"nested","parent":"wind-down","order":1}` inside the definition on create or edit. The other parent is `screen-free-morning`. Omit placement to schedule independently. Use `move` to place a single occurrence in a free calendar slot outside its parent. Use `unschedule` to return that occurrence to the parent.

Read `parents` for the original date, protected windows, child IDs, actual allocations, remaining unstructured minutes and any capacity issue. The full window remains reserved even when a session is missed or the children cannot fit. A crossing-midnight session keeps its original date and ID. Use `startDate` and `endDate` to display actual dates. For a shorter night ending at midnight, send `{"action":"wind_down","date":"2027-03-01","start":"23:30","end":"24:00"}`. The review shows the adjusted activities together. No additional reservations are required.

For retrospective journaling, read the day being journaled about and complete that occurrence. Its `completedOn` gives the actual completion day. `historyDays` looks back 7 days by default and accepts 0–90. The response includes summaries of prior periods and up to 12 recent carried occurrences per routine in that window. Read an earlier `date` to see older details. Use `routineId` to focus on one definition or pass `nextOffset` as `offset` for more results.

## Review and apply changes

1. Ask an assistant to **suggest** a change. Open the review link to see that exact proposal or open **Schedule changes** in the planner and choose a request. Compare dates, times, categories, deadlines, completion and any affected automatic ends.
2. **Approve** saves the whole proposal together. **Dismiss** leaves the planner alone. If the schedule on an affected day changes, ask for a fresh suggestion. Other days can still have pending proposals.
3. In **History**, check which connection made a change. **Undo** restores the latest applied change while the schedule is still current. This works for approvals and direct edits.

Only the signed-in owner can decide. A request for a preview always goes to the inbox. A direct request follows the connection setting.

| Access | What the assistant can do |
| --- | --- |
| Read only | Read any date and find available time |
| Propose changes | Send changes to the inbox and check their status |
| Direct edits | Also add, edit, move or complete one ordinary task immediately |

Fixed events, repeats, flexible reservations, conflicts, deletions, reopening a task, multiple changes and adjustments to neighboring automatic ends always need review. Repeat changes apply to one occurrence. Assistants can propose a single night’s wind-down adjustment. Edit recurring protected routine rules in the planner. An assistant cannot approve, dismiss, undo or give itself access.

Moving one work session leaves the others in place. Editing a shared title, category, deadline or completion updates all linked sessions and requires review. Send a shared edit once, separately from session moves. Deleted standalone tasks can be restored from **Task inbox → Trash**.

Imported Google Calendar events appear as **Busy** and are read-only. Edit the original in Google. If [Google Calendar sync](google-calendar.md) is enabled, scheduled Desk edits made through an assistant can also reach the separate Sunny’s Desk calendar when the connected tab is active.

## Connect an app

1. In the hosted desk, open **Desk settings → Connections**. **Test connection** checks whether the planner can be read without sharing anything. Copy the server URL ending in `/mcp`.
2. Add the URL to a client below. Choose OAuth with dynamic client registration (DCR) if asked.
3. Sign in to the desk as its owner. Check the callback address and approve only requests you started. The app supplies its own display name. **Deny** returns no code.

Access starts off. An approval grants one client access to **any date** for up to 30 days. The `planner:read` scope includes titles, categories, planned times, status, deadlines, routines and availability. Text in a title is visible to that client. Separate notes, source metadata, logs, money, shelf entries, follower history, backups and credentials are excluded.

The planner defaults to **Read only**. Request `planner:changes` alongside `planner:read` to see the other planner settings. Three optional permissions start unchecked and work independently of the planner setting.

| Permission | Scope | What it allows |
| --- | --- | --- |
| Learning shelf | `shelf:manage` | Read, save, edit and delete Shelf items, notes and tag-based collections |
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

For an existing private app, refresh its tools. Reconnect if you need additional scopes. When Dot uses the same ChatGPT connection, both share its permissions and history. Client confirmation prompts can still appear independently of desk approval.

With **Learning shelf** enabled, try “Show my favourite books rated four stars or higher” or “Move Evening Walks to the top of Up next.” Search for a matching item before adding one.

A generic client needs [Streamable HTTP](https://modelcontextprotocol.io/specification/latest/basic/transports), OAuth discovery, DCR and PKCE S256. Use the exact URL without a trailing slash. The server accepts loopback HTTP callbacks for native apps and OpenAI's ChatGPT connector callbacks. It rejects other hosted callbacks. A client that only supports static bearer keys or client metadata documents needs another integration.

## Tool reference

| Tool | Example arguments | Result |
| --- | --- | --- |
| `get_week_brief` | `{"date":"2027-03-01"}` | Weekly capacity, largest reliable gaps, deadlines, conflicts and up to three priority tasks per day |
| `suggest_day_plan` | `{"intent":"late","minutes":30}` | Read-only preview with reasons, fixed blocks, skipped items and proposed moves. Use `plan` for daily scheduling or `focus` for one opening |
| `get_day` | `{"date":"2027-03-01"}` | Planned items with stable opaque IDs, automatic ends, current and next items, conflicts, availability and outstanding deadlines, including inbox tasks with no work date |
| `find_open_windows` | `{"minMinutes":60}` | Only time windows of at least an hour, plus totals for the full day without item names |
| `get_flexible_routines` | `{"date":"2027-03-01","historyDays":28}` | Definitions, period and subtype progress, bookings, outstanding sessions and historical completions |
| `propose_routine_change` | `{"version":"<version>","requestId":"routine-001","command":{"action":"miss","date":"2027-03-01","id":"<occurrence id>","rebalance":true}}` | A single pending proposal to record a miss and rebalance the routine |
| `propose_schedule_change` | `{"version":"<version>","requestId":"plan-001","changes":[{"action":"edit","date":"2027-03-01","id":"<item id>","start":"14:00"}]}` | A pending preview with a review link |
| `apply_schedule_change` | `{"version":"<version>","requestId":"task-001","change":{"action":"add","title":"Buy stamps","date":"2027-03-05","due":"2027-03-08"}}` | An applied change or a pending preview if approval is required |
| `get_schedule_change` | `{"requestId":"plan-001"}` | Status of a request from this connection |
| `get_time_summary` | `{"date":"2027-03-01"}` | Planned minutes by day and category, automatic ends, overlaps and the previous week's total |
| `find_learning_items` | `{"category":"Books","flags":["favourite"],"minRating":4}` | Matches and total. Pass `nextOffset` as `offset` for another page, or use `id` for one item |
| `save_learning_item` | `{"requestId":"shelf-001","title":"Evening Walks","category":"Podcasts","tags":["Nature","Culture"]}` | A saved item with a stable ID and version. Put links in `description` |
| `update_learning_item` | `{"requestId":"shelf-002","id":"<item id>","version":"<item version>","status":"Up next","queuePosition":1}` | Updated item. Use `appendNotes`, `addTags` or `removeTags` for incremental changes |
| `list_shelf_collections` | `{}` | Tag names, counts, pins and a collection version. Use `tags` in `find_learning_items` to get members |
| `manage_shelf_collection` | `{"requestId":"shelf-003","version":"<collection version>","action":"rename","name":"Audio","target":"Listening"}` | Updated collection version. Also supports create, merge, remove, pin and unpin |
| `log_transaction` | `{"requestId":"money-001","type":"Expense","amount":18.50,"label":"Groceries"}` | Confirmation of a single new entry |
| `log_meal` | `{"requestId":"meal-001","title":"Soup","meal":"Lunch"}` | Confirmation of a single meal. Only include calories or macro grams when supplied |

For shelf and log writes, use a unique request ID per action. Retry the same action with identical arguments and ID. The desk keeps up to 100 recent receipts privately until the corresponding grants expire. Shelf actions leave the planner unchanged.

### Saving and finding Shelf items

Search for an existing item first. For a new item, supply a `category` and use `tags` for the shared topics that fit, such as Psychology and Creativity. Reuse names from `list_shelf_collections` where possible. A title alone still works. To browse one topic across formats, pass `{"tags":["Psychology"]}` to `find_learning_items`. Add `section` to narrow the search to one of the five dashboard sections. Use `category` to select an exact format.

| Section | How to save and update |
| --- | --- |
| Books | Use `Books` and the book title. The desk looks up covers by title in public catalogs. |
| Podcasts | Use `Podcasts` and the show title. `In progress` means in rotation. Queue another show with `Up next`. Playback is not tracked. For artwork the dashboard can look up a show by its title or Apple Podcasts ID. |
| Journal prompts | Use `Journal prompts` and save only the question. `Saved` and `Up next` are unused prompts. Set `status` to `Finished` when used. The desk records the local date in `finishedOn`. Supply an earlier date if needed. Set `Saved` or `Up next` to undo. Keep journal entries on paper. |
| Rabbit holes | Use `Rabbit holes` and relevant topics. `Saved` means unexplored and `Finished` means explored. Both stay on the board. Omit `illustration` for an automatic local drawing, select one of the listed names, or clear a manual choice with `null` on update. |
| Resources | Use `Articles`, `Resources` for websites, `Courses` or `Videos` for YouTube. Include the URL in `description`. Videos skip the in-progress stage. Other media and uncategorized items remain searchable here. |

Use `Archived` to hide an item. The `queuePosition` field is one-based across the shared Up next queue. Use `{"view":"Up next"}` to check the overall order before moving an item. Artwork lookups can send book and podcast titles, show IDs or identifiers from supported YouTube, English Wikipedia, GitHub and Coursera links to those providers. Keep sensitive context out of titles and external links.

Older clients can use `Ideas` with the tag `Rabbitholes` or `Journal prompts`. The desk recognizes these as formats and keeps the original tags. When a legacy rabbit hole has only a format tag, a local title match can add an editable subject. The topic browser omits these format tags, TBR and priority labels. All media retains every tag.

Omit unchanged fields on updates. Use `null` to clear notes, description or rating. Archive with `"status":"Archived"`, find with `"status":"All"` and restore by choosing another status. For permanent deletion, send `"action":"delete"` with the item ID, version and request ID. Refresh stale item or collection versions before retrying an edit.

Read `get_day` for the affected dates and supply its current `version`. For a move, identify the original `date` and set `toDate`. Changing only the start preserves duration or an automatic end. Use a new request ID for a new action and reuse the exact arguments on a retry. A group of up to 12 changes belongs in one proposal. The server retains up to 24 current proposals and roughly 50 recent decisions privately outside the exported desk. The planner and each decision are saved in one conditional write. A stale client must read the day again.

Dates default to the current local day. Use `get_schedule_settings` with a date and optional local time for location changes. Use `propose_schedule_settings` to request changes to time zones, travel, profiles and vacations. The owner reviews them in Schedule changes. Vacation notes stay private.

Floating items follow local time. Anchored items have a source `timeZone` and may have a separate `endTimeZone`. Use the original times when editing anchored items. The authenticated `GET /api/desk?date=YYYY-MM-DD` and `get_day` share one calendar projection.

A date is `YYYY-MM-DD` in 1900–2100. Times are local, with `24:00` for midnight at the end of a day. Minimum duration is an integer from 1 to 1440 minutes. A blank end follows the next later item that day. A final open start has unknown duration. When `uncertain` is true, treat openings as provisional. Unplaced reservations reduce total unclaimed time without blocking a particular gap. Elapsed time and task completion are distinct.

## Try a fictional workspace

From the repository root with Node 24, run `npm ci`, `npm run build` and `npm run mcp:sample`. This starts a fresh temporary workspace on loopback with the sample week shifted to today. Each start is independent. Keep this local server on loopback because the sample owner screen skips Google sign-in.

1. Open [the sample desk](http://127.0.0.1:3239/?live=1).
2. Run `codex mcp add desk-sample --url http://127.0.0.1:3239/mcp` or use another local client. Approve access in the sample desk.
3. Compare the availability tools against the display. To test edits, sign in with the scopes above using the name `desk-sample`. Propose a move, approve it and undo it from History. Try saving a shelf item and logging a meal twice with the same request ID to check that the meal only appears once. Revoke the app and check that further requests require sign-in. Run `codex mcp remove desk-sample` if added and stop the sample server with Ctrl+C.

## Deployment and checks

The production issuer uses Vercel's `VERCEL_PROJECT_PRODUCTION_URL`. The production domain, OAuth issuer and MCP endpoint must use the same host. The hosted desk must already have Google sign-in and private Blob storage configured. Preview deployments cannot issue grants. Registration alone grants no access. Access tokens last up to one hour. Refresh credentials rotate and expire with the grant. Connections are held in a separate private object, outside planner backups. No client secret belongs in a repository or chat message.

Run `npm test` for planner parity and privacy checks. Run `npm run e2e -- tests/mcp-routines.spec.ts tests/mcp-shelf.spec.ts` for offline routine and Shelf checks using synthetic data. For the browser and SDK checks on macOS, build first, then use the same empty temporary folder in both terminals.

```sh
export DESK_LOCAL_DIR=$(mktemp -d /private/tmp/desk-mcp.XXXXXX)
echo "$DESK_LOCAL_DIR"
DESK_MODE=local npm run start -- --port 3238
```

In the second terminal, set `DESK_LOCAL_DIR` to the path printed above, then run

```sh
DESK_STORAGE_TESTS=1 DESK_MCP_TESTS=1 DESK_URL=http://127.0.0.1:3238 npm run e2e -- tests/mcp.spec.ts --workers=1
```

The tests use two independent SDK clients and synthetic data. They cover matching 165 unclaimed minutes, placing a reservation without counting it twice, direct edits, approvals, dismissal, retries, conflicting saves, undo, scope enforcement, token rotation, revocation and excluded private fields. Run `tests/assistant.spec.ts` and `tests/proposal-ui.spec.ts` for mobile previews, exact proposal links and sync checks. `tests/mcp-calendar.spec.ts` covers undo after a Google publication and staleness after a real edit. For live client verification, check tool discovery separately in each client and use a fictional desk for edit tests.
