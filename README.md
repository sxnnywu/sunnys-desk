# Sunny’s Desk

A personal planner for scheduling tasks and routines through a web dashboard or an AI assistant.

## Tech stack

- **Frontend** — React, Next.js, TypeScript, Tailwind CSS
- **Backend** — Node.js, MCP TypeScript SDK, Zod, Google OAuth
- **Hosting and storage** — Vercel, private Vercel Blob

## Architecture

The dashboard and MCP server share the same scheduling rules and versioned planner data.

```mermaid
flowchart TD
    UI[React dashboard] --> API["Desk API · /api/desk"]
    Agent[AI assistant] --> MCP["MCP server · /mcp"]
    UI --> Rules[Shared scheduling engine]
    MCP --> Rules
    API --> Store[("Vercel Blob · versioned JSON")]
    MCP --> Store
```

## Scheduling model

A task can span several blocks with one deadline. Each routine occurrence has its own history and can use a standalone block or share protected time without counting it twice.

```mermaid
classDiagram
    direction TB
    class Routine {
        period
        quota
        duration
    }
    class Task {
        deadline
        status
    }
    class Occurrence {
        periodStart
        status
    }
    class CalendarBlock {
        start
        end
    }
    class ProtectedWindow {
        start
        end
    }
    class RoutineRecord {
        moves
        misses
        completedAt
    }
    Routine "1" --> "0..*" Occurrence : generates
    Task --> "0..*" CalendarBlock : spans
    Occurrence --> "0..1" CalendarBlock : occupies
    Occurrence --> "0..1" ProtectedWindow : nests in
    Occurrence --> "0..1" RoutineRecord : tracks
```
