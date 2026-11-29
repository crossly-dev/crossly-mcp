# Crossly MCP servers

Model Context Protocol servers that give an AI agent the Crossly APIs as tools.

**[Crossly](https://crossly.net)** is the crosslisting platform for resellers: list an item once to eBay, Poshmark, Mercari, Depop, Grailed, Etsy and more, keep one inventory synced across every marketplace, and delist sold items everywhere automatically.

- [Create a free Crossly account](https://crossly.net/register)
- [Use Crossly from an AI agent (MCP guide)](https://crossly.net/docs/mcp-agent)
- [Crossly docs](https://crossly.net/docs)
- [Get a personal access token](https://crossly.net/guides/personal-access-tokens)

Crossly has two APIs with separate keys: the **seller** API runs a store, the **buyer** API is for shoppers. Each has its own package in this repo.

| Folder | Package | For |
|---|---|---|
| [`seller/`](./seller) | `@crossly/mcp` | run a reselling account: every seller endpoint as a tool |
| [`buyer/`](./buyer) | `@crossly/buyer-mcp` | manage a shopper's cart, orders, wishlists and offers |

```bash
npm install @crossly/mcp
npm install @crossly/buyer-mcp
```

Each folder has its own README with setup and examples. Docs: https://crossly.net/docs

_Synced from the Crossly monorepo at 1b79925f0. Open issues here; pull requests are welcome but are applied upstream._
