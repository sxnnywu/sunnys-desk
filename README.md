# Sunny’s Desk

A single-person planner with a timeline, an adjustable weekly calendar and a choice of task editors.

## Tech stack

- **Web** — Next.js 16, React 19, TypeScript, Tailwind CSS and custom CSS.
- **Server** — Node.js on Vercel, Google sign-in, MCP TypeScript SDK and Zod.
- **Storage** — Private Vercel Blob for hosted data.

## Architecture and system design

The [dashboard](app/page.tsx) reads and saves the planner through [`/api/desk`](app/api/desk/route.ts). Assistants call [`/mcp`](app/mcp/route.ts) with scoped OAuth permissions. Both use the same TypeScript scheduling rules.

- **Scheduling** — The [planner](lib/planner.ts) finds uninterrupted gaps around fixed events and protected time. The [routine scheduler](lib/routinePlan.ts) fits sessions into those gaps. Moving a block preserves the underlying session and its completion history.
- **Writes** — The [storage layer](server/storage.ts) saves the desk as a versioned JSON document. Conditional writes prevent stale edits from overwriting newer changes. Agent proposals for protected changes require owner approval.

## Choose a desk

| Mode | How to open it | Where edits go |
| --- | --- | --- |
| Hosted | Open the same deployed URL on each device and sign in with the owner's Google account. | A private Vercel Blob store shared across signed-in devices |
| Local live | [Open the local desk](http://127.0.0.1:3217/?live=1) after the import below. | A separate file on this computer |
| Demo | [Try the sample week](http://127.0.0.1:3217/?demo=1) on the local server. | This browser's storage, shared by tabs on the same origin |

Both live modes use Toronto time. **Desk settings** shows **Synced** or **Saved on this Mac** and offers backup downloads and restores. Restoring replaces the entire desk, including appearance and logs.

The hosted planner checks for updates on focus and every minute while visible and idle. If two devices edit the same version, the first save wins. On the other device, choose **Save a copy** before **Reload**, then reapply the missing edits.

## Run the demo

Use Node.js 24 and npm.

1. Run `npm ci`.
2. Run `npm run dev`.
3. Open [Sunny’s Desk in demo mode](http://127.0.0.1:3217/?demo=1).

The demo runs on loopback without credentials. The fictional week is fixed at 4:20 PM on Monday, March 1, 2027. Use sample information only. **Desk settings → Reset sample data and designs** starts over. All exploration links below open the demo.

## Import a local desk

This is a one-time copy. Edits in Sunny’s Desk and Notion stay independent.

1. Create a private `.desk-private/` directory in the project root. Save a normalized snapshot as `notion.json` inside it, following [NotionSnapshot](lib/notionImport.ts). Use an inclusive `asOf` date (`YYYY-MM-DD`), `zone` set to `America/Toronto`, category names and Notion colors, and dated rows with [source fields](lib/planner.ts) and a title. Omit undated rows. To start empty, use `{"asOf":"2027-03-01","zone":"America/Toronto","categories":[],"rows":[]}` and adjust the date.
2. Run `node scripts/prepare-desk.mjs`. It skips earlier dates and duplicate IDs, maps **Routine** to individual fixed events, and imports **Not started** and **In progress** as tasks. It refuses to overwrite `desk.json`.
3. Set `DESK_MODE=local` and `DESK_LOCAL_DIR=.desk-private` in `.env.local`. Restart `npm run dev` and open [the local desk](http://127.0.0.1:3217/?live=1). Keep this server on loopback because local mode skips sign-in.

## Set up hosted sync

1. Register the deployed HTTPS origin as an authorized JavaScript origin for a Google web client. Set `GOOGLE_CLIENT_ID`, `DESK_OWNER_EMAIL` and a random `DESK_SESSION_SECRET` of at least 32 bytes in the production environment. Only the specified verified Google account can open the desk.
2. Connect a private Vercel Blob store to production, which supplies `BLOB_READ_WRITE_TOKEN`. Deploy with those settings.
3. From the project root, run `node scripts/initialize-private-store.mjs` with the store token supplied securely to the process. It copies `.desk-private/desk.json` once and refuses to overwrite a different record. Use the hosted URL for subsequent edits on every device.

Keep snapshots, backups and credentials out of source control and deployment uploads. The ignore files cover `.desk-private/`, `.env*` and `*.desk-backup.json`.

## Connect Google Calendar

On the hosted desk, open **Desk settings → Google Calendar**. Follow the [Google Calendar setup guide](docs/google-calendar.md) to connect your account. Review the preview and confirm **Sync all scheduled blocks** to create a separate **Sunny’s Desk** calendar.

Desk publishes timed blocks from today onward, including automatic ends and the next eight weeks of repeats. A final open block needs an end time. Protected routines, untimed tasks and imported events stay out of the export. Automatic updates run while the connected tab is visible. Reconnect after a reload or when access expires. Review Google edits and deletions in the calendar panel. Importing busy time from other calendars is optional.

## Deploy updates

Vercel builds each push to `main` on GitHub and publishes successful builds to production. Check the Vercel status on the GitHub commit to follow a deployment. Routine updates use the existing private store and need no data import.

## Flexible routines

1. Open **Desk settings → Flexible routines**. Choose an editable example or **New routine**. Nothing is active by default.
2. Set a daily, weekly or monthly quota and the time each session needs. **Review plan** shows the proposed blocks and any shortfall. **Apply plan** adds the routine and the blocks together.
3. To reuse existing workouts, choose **Save without planning**. Open a session marked **Needs time** and select an existing standalone timed block. **Link block** keeps its identity and makes it a movable task. Use **Find time** for the rest.

The planner creates new obligations automatically. Open **Desk assistant** to see suggested blocks around your other plans. Review placements for the selected week and current monthly quotas before applying them. The availability calculation reserves unplaced daily minutes. The week and month summaries count longer commitments once per period.

Drag a routine in Split to move it. Removing its block keeps the session available for planning. Check it off to record completion. For a missed workout, open the session and choose **Mark missed & review a new plan**. Desk considers the remaining period and protects completed sessions. **Skip** closes a session without credit.

Weekly quotas reset on Mondays. Use **History** to review past periods and catch up on carried entries. Completing a journal entry from an earlier date saves today as its actual completion date. Changes to an active routine take effect next period. Stopping a routine preserves earlier progress.

Connected assistants can read progress and propose routine changes. Each change requires approval, even with direct task edits enabled. See the [MCP guide](docs/mcp.md).

## Desk assistant

Choose the sparkle in the header, press **A**, or [open the local assistant](http://127.0.0.1:3217/?demo=1&assistant=1). A small dot flags an upcoming overlap, a flexible reservation or a deadline that still needs a plan. The assistant shows the time left today and the longest gap separately. **Week** compares all seven days.

- **Plan my day** makes room for deadlines, flexible intentions and unfinished work. Adjust the estimate for tasks without a duration. Remove unwanted moves with their checkboxes.
- **Running late** looks for a later slot without moving appointments, routines or repeats. Check **Staying put** for details.
- **Focus time** finds one continuous opening. Review a new block or attach it to an inbox task or weekly goal. Leave the window open if you prefer.

These previews run locally. Only **Apply** saves the checked moves. **Undo** restores them together. The connected AI assistants use the same scheduling logic through [MCP](docs/mcp.md). **Ask ChatGPT, Dot or Codex** copies a prompt you can paste into your preferred assistant. The prompt includes the requested date and duration, without event titles.

## Connect an assistant to the planner

Open **Desk settings → Connections** to grant read-only planner access, allow suggestions or enable direct edits to individual tasks. Use **Schedule changes** to review before-and-after details, approve or dismiss proposals and undo the last applied change. Fixed events, conflicts, repeated items, deletions and group changes always need review.

Each connection has separate options for the learning shelf, adding expenses or income, and adding meals. The shelf option includes reading and updating shelf notes. Logging only adds entries. Assistants cannot retrieve past logs, access accounts or make payments. See the [setup and testing guide](docs/mcp.md) for Codex, ChatGPT, Dot and a fictional sample desk.

## Explore Timeline

New desks open in [Split with Inline editing](http://127.0.0.1:3217/?demo=1&editor=inline). At the top right of the timeline, the pencil changes the task editor, the view icon switches between Daily, Continuous and Split, and the paintbrush opens Style. The pencil appears only in Split. Press Escape to close a menu.

[Daily with the Style panel](http://127.0.0.1:3217/?demo=1&theme=timeline&mode=daily&style=1) opens the centered day view. **Continuous** scrolls through the week, with earlier items folded on the sample day. **Split** places the week beside the timeline on a laptop and above it on a phone. Use **Hide week** to collapse the calendar.

Drag the divider in [Split](http://127.0.0.1:3217/?demo=1&theme=timeline&mode=split) to resize the timeline and week. You can also focus it and use the left and right arrows. Double-click or press Enter to restore the original widths.

**Style** stays available across Timeline views, including the expanded week. Pick Original, Sunny, Petal, Paper or Honey, or adjust the title and body fonts, accent, category colors and row spacing separately. **Calendar text** changes the size of event labels independently of the preset. On small screens it's under **Type**.

In Split or the expanded week, drag **Hour height** in Style to set the calendar scale from 32 to 96 pixels per hour. On small screens, open **Spacing** first. **Fit** gives a compact overview and keeps the grid scrollable when space is tight. Select **Fit** again to return to the previous height.

Each timeline row has a category label that matches its calendar block. Change the colors in **Desk settings → Task categories**. Leave the end blank to use **Auto end**. The block runs until the next later start that day, even across categories. Moving that next item updates the block automatically. Deleting it leaves a gap and preserves the previous block’s displayed end as a set time. Choose **Auto end** on that block to follow the next start again. Items that start together share the same next start. Protected routines don't set an automatic end. If there's no later start, the item remains open. You can always set an end yourself. Untimed tasks stay in the list.

Appearance and divider width save with the desk. The **Sunny** preset restores Newsreader titles, DM Sans body text, Blush, Pastel and Airy spacing. **Revert** returns to the style from when you opened the panel. **Reset** restores the original Timeline look. Neither action changes planner entries.

Click a date to open a month or type **tomorrow**, **Fri**, **3/14** (month/day in the current year), or **2027-03-14**. A weekday means its next occurrence. Press **G** and pick a day to jump there. Logs offer past dates.

Choose a quarter hour, select **Now** for today, or type a precise time such as **930**, **2:07p** or **17:30**. Bare numbers use the 24-hour clock. Tap **Type time** on a phone for exact minutes. While the picker is open, Enter confirms the field, Tab moves on and Escape closes the picker. Use **Auto end** or set a duration from the start.

## Try the Split task editors

Use the pencil icon to change editors. Click **Add item**, press **N**, or click a free spot in the calendar to create a task. Click an existing row or block to edit it. The three editors share a single plan.

1. [Inline](http://127.0.0.1:3217/?demo=1&editor=inline&add=1) opens the form in the list. Expand **Due date & completion** to plan work on Wednesday with a Friday deadline.
2. [Side panel](http://127.0.0.1:3217/?demo=1&editor=panel&add=1) suggests open slots for the selected day and duration.
3. [Quick entry](http://127.0.0.1:3217/?demo=1&editor=quick&add=1) accepts a title, or try `Lunch 12:30` for an automatic end, `Read ~20m #Learning` for flexible time, or `Review slides 18:00-18:30 #Work @+1d` for a fixed duration. Press Enter to apply recognized details, then Enter to save. **Keep as typed** preserves the whole title.

A **Task** with blank times is a checklist item. Give it a start to schedule it. **Flexible** reserves minutes for a day without a deadline. Placing it later uses those minutes only once. A **Fixed event** requires confirmation before it moves.

Use **Categories → New category** to choose a name and color, or click **+** next to the category in an editor. Pick a category to browse the week by day. New items inherit that category. Select **All categories** to go back to your day.

## Plan a task across days

1. Open **Task inbox** to capture a task with an optional deadline. The deadline marks the due day without blocking any time.
2. Under **Unscheduled**, tap the task or drag it onto the calendar. Choose **Work sessions → + Add session** to set aside another block. Each session moves independently. The title, category, deadline and checkmark apply to the whole task.
3. Press **Cmd/Ctrl + K** to search the planner, inbox and shelf. Open **Archive** or **Trash** there to restore a removed task and its saved sessions.

For a goal like practicing piano three times a week, choose **Repeat → Times per week** on a task. That task counts as the first plan. Use **Weekly goals** to pick the other days as you go. Completed and planned counts start fresh on Monday. Create or pause a goal under **Desk settings → Weekly goals**.

## Try the looks

[Explore layouts](http://127.0.0.1:3217/?demo=1&theme=notebook&gallery=1) or open **Designs** using the palette icon in the header. The five layouts use the same editable schedule.

1. **Notebook** puts a daily table on a page with a month picker in the desktop sidebar. Hide the cover or switch row spacing from the toolbar.
2. **Timeline** connects events along a single column. Choose a date from the strip at the top.
3. **Weekboard** lets you drag task cards between days on desktop. Pick a day on mobile.
4. **Calendar** puts the week first. Select a day to open its agenda.
5. **Focus** shows the current task and the time left on the sample clock. Open the earlier items to review them.

Use **[** and **]** on the planner to cycle within a collection. Heart two designs to compare. In **Mix**, choose a pastel accent, title font and spacing. Each layout remembers your selections. The phone icon previews a 390 px screen. **Earlier styles** holds the original 15 variations on the split view.

## Try the planner

- **Move and resize.** In Split, drag a calendar block or timeline row into a day and time. The preview snaps to 15 minutes. Drag to a date heading to keep the original time, or drag the bottom edge of a block to change its length. Touch users can grab the icon on a timeline row. Escape cancels. Fixed events require explicit confirmation in the editor. A conflict opens the editor for review and leaves the original plan in place until you save.
- **Replan.** Open **Earlier tasks** or use the calendar icon on an unfinished task. Pick today, tomorrow or another date and review an open slot or **Anytime**. The deadline stays the same. A move in a repeating series changes that occurrence only.
- **Repeat.** Choose daily, weekdays, weekly or monthly. Weekly can run on several days, and custom intervals and an end date are optional. The date you pick is the first occurrence. Monthly dates adjust to a shorter month and return to the original day when possible. Deadlines repeat at the same offset. Checklists start fresh and missed ones expire unless you select **Keep for catch-up**.
- **Change a series.** Edit just this occurrence or this and following, skip once, pause or resume. Find paused series under **Desk settings → Paused repeats**. A pause keeps the selected day. Completed history and individual edits are preserved. Upcoming conflict hints check the next three repeat dates.
- **Routines.** Set wake time, wind-down and bedtime for one day or a recurring schedule. A bedtime after midnight belongs to the night you selected. Keep your sleep duration to adjust the next wake time, or uncheck that option to keep the scheduled wake time. Review conflicts before saving. Existing single-day exceptions take priority.

## Shelf, Logs and Insights

Use **Continue** for books and podcasts in progress. The three most recent appear first. Choose **Update** to save a page, episode or timestamp. Keep the backlog in **Saved** and search the library by title, creator or series. Filter by format or switch to **All** to include finished and dropped items.

Enter a title or link and choose **Add details** to set the format and status. For a longer list, use **Paste a list** for up to 500 rows per batch. Paste one title or link per line, or spreadsheet columns in the order title, creator, link. Review skipped duplicates before adding.

Choose **Plan** on a shelf item to start a flexible session or link it to an existing plan. A podcast linked to a walk shares the walk’s minutes. **Insights → This week’s plans** shows linked items and weekly goal progress.

Press **L** to open Quick log. Choose **Money** for expenses or income, **Meals** for food notes, or **Activity** for a short journal entry. Calories and grams of protein, carbs and fat are optional. Choose **Planner block (optional)** to connect a meal or activity to that day’s plan. If a matching entry already exists, use **Edit existing** to update it. Open **Logs** to edit or delete entries. Older activity times remain visible on their original entries.

**Insights → Time allocation** compares the current Monday–Sunday plan with the previous week. Pick a day in the chart to inspect its categories. Time comes from the calendar, including automatic ends. Open items with no later start, untimed tasks and protected routines are excluded. Overlapping minutes count once, with explicit end times taking priority over automatic ends. Categories with equal priority share those minutes evenly. Logging a meal or activity never changes the totals.

Check spending by category for the week or month to date, compare income and review the nutrition fields you entered. Set optional weekly goals for planned time, spending or shelf finishes. X follower goals use a target date and manually recorded counts.

## Shortcuts

Press **?** to view shortcuts and access undo and redo for up to 50 changes since opening this tab. **N** starts a new item. **Shift + Enter** in Inline saves and opens another in the same category. **Cmd/Ctrl + Enter** saves from a field. Click a row’s time to edit the start directly. With a timeline row focused, use **↑ / ↓** for rows, **← / →** for days, **T** for today, **X** to check off or reopen and **M** to replan. **Cmd/Ctrl + Z** undoes and **Cmd/Ctrl + Shift + Z** redoes. Text fields retain their native undo.

### Demo examples

- In Daily, add a row under any date. Enter saves and continues. **N** opens the editor. Click a row to edit its timing, category or deadline.
- Choose Thursday on the week, change a row, and see the calendar update. **G** jumps to a date.
- Open the unclaimed time summary. Place reading at 4:30 PM and check the 2h 45m total. Release it and try wind-down instead. Set Thursday’s wake time to 8 AM to see a conflict with the dentist.
- Try changing the end time of a scheduled task. Open **Insights** to see how this changes the time allocated to its category.
- **Try agent demo** previews a 30-minute delay on the sample day. Dinner and the call stay fixed. Accept or dismiss the suggestion. Use **Undo** in the notification to revert an accepted change.

## Scope and checks

The sample and hosted desks use the same suggestion rules. The hosted desk also has an agent review inbox. Planner repeats are generated when a week is opened. Checklists marked for catch-up also fill in earlier dates, including weeks you have not visited.

| Command | What it checks |
| --- | --- |
| `npm test` | Planner rules, clock and import |
| `npm run check` | TypeScript |
| `npm run build` | Optimized build |
| `npm run e2e` | Demo tests in Chrome with the local dev server running and default environment |

For the optional storage and two-browser sync tests, use a disposable directory. These tests write synthetic records. Keep them separate from the live desk.

1. Run `npm run build`.
2. Run `mktemp -d /private/tmp/desk-test.XXXXXX`. In both terminals, run `export DESK_LOCAL_DIR="<returned absolute path>"` with that same new directory.
3. In the first terminal, run `DESK_MODE=local npm run start -- --port 3238`.
4. In a second terminal, run `DESK_STORAGE_TESTS=1 DESK_URL=http://127.0.0.1:3238 npm run e2e -- tests/storage.spec.ts`.

[Illustration details and prompts](docs/artwork.md)
