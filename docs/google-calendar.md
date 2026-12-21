# Google Calendar

## Connect the hosted desk

1. In the Google Cloud project for the existing web sign-in client, [enable the Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com). Check that the production origin is an authorized JavaScript origin and that the desk owner can use the consent screen. If the OAuth app is in testing, include the owner as a test user.
2. Open **Desk settings → Google Calendar** and choose **Connect Google Calendar**. Sign in with the same Google account that owns the desk. **Connect for read-only imports** skips publishing access.
3. Review **Desk → Google** and select **Sync all scheduled blocks**, then confirm. The first sync creates a separate calendar called **Sunny’s Desk**. Keep the panel open until the result appears.
4. For incoming events, choose **Enable event imports** and select calendars under **Google → Desk**. Choose **Preview events**, check the changes, then **Apply to Desk**. This step is optional.

The browser uses the [Google Identity Services token client](https://developers.google.com/identity/oauth2/web/guides/use-token-model) and the existing `GOOGLE_CLIENT_ID`. The hosted owner-only endpoint returns the public client ID and owner email. Sign-in alone does not connect Calendar. The access token stays in memory in the connected tab. Reconnect after a reload or expiry. Local sample desks cannot authorize a real calendar.

## What syncs

- **Desk → Google** publishes the title and time of every timed block from today onward. It includes all saved future dates and expands the next eight weeks of repetitions as individual blocks. A blank end uses the next start. If the final end is unknown, the preview lists the block for correction. Imported events, protected routines, unplaced intentions, deadlines without time, private notes and guests stay out of the export.
- With all-block sync enabled, new and changed blocks follow edits while the connected tab is visible and the planner has saved. Changes from another device or MCP first need to arrive in that tab. Sync pauses when the tab closes, loses Google access or edits are still pending. Opening the calendar panel switches to preview mode. **Pause automatic sync** leaves the copies in Google.
- **Google → Desk** imports busy events for eight weeks, starting one week before the selected planner week. A refresh replaces the entire previous import, including dates outside the new window. The preview refreshes every five minutes while the panel is visible. Approve it to replace the existing snapshot. Google resolves recurring exceptions. Free, declined and cancelled events are excluded. All-day events count through the last included date. Overnight events split at Toronto midnight. Edit imported events in Google.
- **Linked blocks** compares published pairs. A Google-side change waits for review. Choose **Use Google** or **Use Desk** when both copies differ. An accepted time from Google sets an explicit end. A change to a single repeated block applies only to that occurrence. Rename multi-session tasks in Desk. Resolve Google guests and recurring edits directly in Google. Deletions always need a separate decision. **Unlink** stops automatic publishing for that item and leaves existing copies in place.

Publishing requests [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth) for the calendar list and `calendar.app.created`. **Enable event imports** adds read-only access to events across the account. Desk requests events only from the selected calendars and the linked destination. The app checks owner identity and the dedicated calendar’s description before writing. Keep that description intact. Requests send no invitations. Private backups include imported titles, calendar and event identifiers, and the last published title and time. **Disconnect** drops the local token. To revoke Google’s grant, use [Google Account connections](https://myaccount.google.com/connections).

## Verification

Run `node --experimental-strip-types --test lib/googleCalendar.test.ts` for calendar conversion, permissions, partial writes and conflict handling. Run `npm run e2e -- tests/google-calendar.spec.ts` against the local app to test the browser flow with fictional responses. The test intercepts Google and Desk requests and does not need real credentials. These checks do not verify a live Google consent screen or calendar.

The integration uses bounded, paginated [event lists](https://developers.google.com/workspace/calendar/api/v3/reference/events/list), [stable event IDs](https://developers.google.com/workspace/calendar/api/guides/create-events) on retries and [conditional writes](https://developers.google.com/workspace/calendar/api/guides/version-resources) to reject changes made after the preview.
