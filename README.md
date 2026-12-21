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

1. **Find gaps.** Keep fixed events and protected time in place. Each session needs one uninterrupted gap.
2. **Fit routines.** Enforce minimum duration and spacing. Score plans by timing preferences, recovery and disruption to existing blocks.
3. **Place daily work.** Try tasks with deadlines first, then flexible reservations, then other tasks.
4. **Preview changes.** Show proposed moves and explain what couldn’t fit.
