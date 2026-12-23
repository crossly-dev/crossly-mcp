# Crossly MCP servers

[![npm @crossly/mcp](https://img.shields.io/npm/v/@crossly/mcp?label=%40crossly%2Fmcp)](https://www.npmjs.com/package/@crossly/mcp) [![npm @crossly/buyer-mcp](https://img.shields.io/npm/v/@crossly/buyer-mcp?label=%40crossly%2Fbuyer-mcp)](https://www.npmjs.com/package/@crossly/buyer-mcp) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Docs](https://img.shields.io/badge/docs-crossly.net-0a7cff.svg)](https://crossly.net/docs/mcp-agent) [![crossly-dev/crossly-mcp MCP server](https://glama.ai/mcp/servers/crossly-dev/crossly-mcp/badges/score.svg)](https://glama.ai/mcp/servers/crossly-dev/crossly-mcp)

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

Each folder has its own README with setup and examples. Docs: https://crossly.net/docs/mcp-agent

## Links

- [Crossly](https://crossly.net): list once, sell on eBay, Poshmark, Mercari, Depop, Etsy and more
- [Create a free Crossly account](https://crossly.net/register)
- [Documentation](https://crossly.net/docs/mcp-agent)
- [All Crossly developer tools](https://github.com/crossly-dev)

## License

[MIT](LICENSE)

_Synced from the Crossly monorepo at 2dc387042d. Open issues here; pull requests are welcome but are applied upstream._
