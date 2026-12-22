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

## Book covers

Saving or renaming a book from the dashboard or MCP starts a background title search on Open Library. When needed, the server checks public edition ISBNs with Google Books. An optional server-side `GOOGLE_BOOKS_API_KEY` also enables direct title searches there. Author hints stay local to the desk.

Cover IDs and manual choices live in a separate private `workspace/book-covers.json` file. Cover updates leave the planner version and undo history intact. Unmatched books use illustrated covers. Open a book and choose **Change cover** to pick another edition.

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
