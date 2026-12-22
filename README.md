# Sunny’s Desk

A personal planner and media library, accessible from the dashboard or an AI assistant.

## Tech stack

- **Frontend** — React, Next.js, TypeScript, Tailwind CSS
- **Backend** — Node.js, MCP TypeScript SDK, Zod, Google OAuth
- **Hosting and storage** — Vercel, private Vercel Blob

## Architecture

```mermaid
flowchart TD
    UI[Dashboard] <-->|Versioned saves and conditional reads| API[Desk API]
    Agent[Assistant] --> MCP[MCP tools]
    UI & MCP & API --> Engine[Shared scheduling engine]
    UI & MCP & API --> Shelf[Shared Shelf rules and validation]
    API & MCP --> Store[(Versioned private workspace)]
    Store --> Config[Source events, time zones, profiles and vacations]
    Config --> Engine
    Store --> Items[Shelf items, dates, flags, notes and queue order]
    Items -->|Tags| Collections[Collections and pins]
```

## Shelf

Browse **Books**, **Podcasts**, **Journal prompts**, **Rabbit holes** and **Resources** by format or shared topic. **All media** keeps the full library, imports and planner links. Topic names are the same tags used by the [five MCP tools](docs/mcp.md#saving-and-finding-shelf-items).

Podcasts in rotation track shows without recording playback. Mark a paper journal prompt used today or choose an earlier date. Rabbit holes stay together on a topic board with built-in drawings. Resources groups articles, websites, courses and YouTube.

Podcast and resource previews load near the viewport. The desk looks up show titles or IDs with Apple Podcasts and uses identifiers from supported YouTube, English Wikipedia, GitHub and Coursera links. Other links use local illustrations. The browser reuses up to 64 previews in memory for up to three hours.

### Book covers

Saving or renaming a book from the dashboard or MCP starts a background title search on Open Library. When needed, the server checks public edition ISBNs with Google Books. An optional server-side `GOOGLE_BOOKS_API_KEY` also enables direct title searches there. Author hints stay local to the desk.

Cover IDs and manual choices live in a separate private `workspace/book-covers.json` file. Cover updates leave the planner version and undo history intact. Unmatched books use illustrated covers. Open a book and choose **Change cover** to pick another edition.

The open tab keeps the index in memory and checks its ETag when Books reopens. Expanded grids request covers near the visible rows. The browser keeps up to 96 recently loaded Open Library thumbnails for up to three hours, subject to provider cache headers. Signing out clears this cache. Google Books uses the browser’s normal HTTP cache.

## Scheduling engine

Fixed events stay put during automatic planning. Manual edits can override a single occurrence. Nested routines share their parent’s time.

```mermaid
flowchart TD
    Date[Requested dates] --> Series[Expand recurrence]
    Series --> Profile[Apply effective profile and weekday rules]
    Profile --> Vacation[Exclude paused activities]
    Vacation --> Override[Honor individual overrides and history]
    Zone[Location, travel or preview zone] --> Resolve
    Override --> Resolve[Resolve floating times and anchored instants]
    Resolve --> Calendar[Calendar and routine tracking]
    Resolve --> Gaps[Availability, conflicts and suggestions]
```
