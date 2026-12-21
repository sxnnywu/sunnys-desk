# Sunny’s Desk

A personal planner for scheduling tasks and routines through a web dashboard or an AI assistant.

## Tech stack

- **Frontend** — React, Next.js, TypeScript, Tailwind CSS
- **Backend** — Node.js, MCP TypeScript SDK, Zod, Google OAuth
- **Hosting and storage** — Vercel, private Vercel Blob

## Architecture

```mermaid
flowchart TD
    UI[React dashboard] --> API["Desk API · /api/desk"]
    Agent[AI assistant] --> MCP["MCP server · /mcp"]
    UI --> Rules[Shared scheduling logic]
    MCP --> Rules
    API --> Store[("Vercel Blob · versioned JSON")]
    MCP --> Store
```

## Scheduling engine

A workout keeps its identity and history when it moves from Tuesday to Friday.

| Data model | Weekly workout example |
| --- | --- |
| [Routine](lib/flexible.ts) | Weekly quota of five workouts (arms × 2, legs × 2, abs × 1). |
| Occurrence | Desk generates each session on demand with a stable ID of `routineId:periodStart:index`. |
| Calendar block | An optional time slot linked to the occurrence. Removing it leaves the session open. |
| Routine record | Tracks misses, moves and completion independently of the slot. |

**[Time accounting](lib/nested.ts).** A 60-minute wind-down can contain 30 minutes of journalling and 30 minutes of reading. Desk tracks two completions and reserves one hour.

**[Plan search](lib/routinePlan.ts).** The scheduler enforces uninterrupted time and minimum spacing, then scores candidates by timing, recovery and disruption. At each step it keeps the 16 lowest-cost plans and preserves the earliest-finishing alternative to leave room for later sessions.
