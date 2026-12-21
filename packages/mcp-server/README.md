# `ai-trader-mcp`

Zero-dependency Model Context Protocol (`stdio`) server connecting **OpenBot**, **Google ADK**, **OpenCode**, **Claude**, and **Antigravity** to `apps/api` using a scoped service-account Bearer token.

## Environment Variables

```bash
AI_TRADER_API_URL=https://ai-trader-api-jpl9.onrender.com
AI_TRADER_BOT_TOKEN=<matching BOT_API_KEY on apps/api>
```

## Example MCP Client Config

```json
{
  "mcpServers": {
    "ai-trader": {
      "command": "bun",
      "args": ["run", "packages/mcp-server/src/index.ts"],
      "env": {
        "AI_TRADER_API_URL": "https://ai-trader-api-jpl9.onrender.com",
        "AI_TRADER_BOT_TOKEN": "<your-bot-token>"
      }
    }
  }
}
```
