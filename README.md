# Sunny’s Desk

A personal planner for scheduling tasks and routines through a web dashboard or an AI assistant.

## Tech stack

- **Frontend** — React, Next.js, TypeScript, Tailwind CSS
- **Backend** — Node.js, MCP TypeScript SDK, Zod, Google OAuth
- **Hosting and storage** — Vercel, private Vercel Blob

## Architecture

The dashboard and MCP server share a scheduling engine. The engine separates commitments from their calendar slots, so rescheduling preserves deadlines and completion history.

```mermaid
flowchart TD
    UI[React dashboard] --> API["Desk API · /api/desk"]
    Agent[AI assistant] --> MCP["MCP server · /mcp"]
    UI --> Rules[Shared scheduling engine]
    MCP --> Rules
    API --> Store[("Vercel Blob · versioned JSON")]
    MCP --> Store
```
