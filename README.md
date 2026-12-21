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
