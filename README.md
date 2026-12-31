<p align="center">
  <a href="https://crossly.net"><img src="https://crossly.net/logo.png" alt="Crossly" height="64"></a>
</p>
<h1 align="center">Crossly MCP servers</h1>
<p align="center">Model Context Protocol servers that give an AI agent the Crossly APIs as tools.</p>
<p align="center">
  <a href="https://crossly.net"><img src="https://raw.githubusercontent.com/crossly-dev/.github/main/badges/mcp-server.svg" alt="Crossly MCP server" height="28"></a><br>
  <a href="https://www.npmjs.com/package/@crossly/mcp"><img src="https://img.shields.io/npm/v/@crossly/mcp?label=%40crossly%2Fmcp" alt="npm @crossly/mcp"></a>
  <a href="https://www.npmjs.com/package/@crossly/buyer-mcp"><img src="https://img.shields.io/npm/v/@crossly/buyer-mcp?label=%40crossly%2Fbuyer-mcp" alt="npm @crossly/buyer-mcp"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/crossly-dev/crossly-mcp" alt="License"></a>
  <a href="https://github.com/crossly-dev/crossly-mcp/actions/workflows/ci.yml"><img src="https://github.com/crossly-dev/crossly-mcp/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/crossly-dev/crossly-mcp"><img src="https://api.securityscorecards.dev/projects/github.com/crossly-dev/crossly-mcp/badge" alt="OpenSSF Scorecard"></a>
  <a href="https://www.bestpractices.dev/projects/18992"><img src="https://www.bestpractices.dev/projects/18992/badge" alt="OpenSSF Best Practices"></a>
  <a href="https://glama.ai/mcp/servers/crossly-dev/crossly-mcp"><img src="https://glama.ai/mcp/servers/crossly-dev/crossly-mcp/badges/score.svg" alt="crossly-dev/crossly-mcp MCP server"></a>
</p>
<p align="center">
  <a href="https://crossly.net/docs">Docs</a> ·
  <a href="https://crossly.net/docs/mcp-agent">Guide</a> ·
  <a href="https://crossly.net/register">Free account</a> ·
  <a href="https://github.com/crossly-dev">All Crossly repos</a>
</p>

## Quick start

Hosted, nothing to install (sign in with your Crossly account when the client asks). Claude Code:

```bash
claude mcp add --transport http crossly https://crossly.net/mcp
```

Or run the seller server locally with a Personal Access Token. Add this to your MCP client config:

```json
{
  "mcpServers": {
    "crossly": {
      "command": "npx",
      "args": ["-y", "@crossly/mcp"],
      "env": { "CROSSLY_PAT": "crossly_pat_live_..." }
    }
  }
}
```

## Packages in this repo

Crossly has two APIs with separate keys: the **seller** API runs a store, the **buyer** API is for shoppers. Each has its own package in this repo.

| Folder | Package | For |
|---|---|---|
| [`seller/`](./seller) | [`@crossly/mcp`](https://www.npmjs.com/package/@crossly/mcp) | run a reselling account: every seller endpoint as a tool |
| [`buyer/`](./buyer) | [`@crossly/buyer-mcp`](https://www.npmjs.com/package/@crossly/buyer-mcp) | manage a shopper's cart, orders, wishlists and offers |

Each folder has its own README with setup and examples. Docs: https://crossly.net/docs/mcp-agent

## Authentication

- **Hosted server** (`https://crossly.net/mcp`): OAuth. The client finds the Crossly authorization server, opens your browser and you approve the permissions. No token to copy.
- **Seller server** (`@crossly/mcp`): `CROSSLY_PAT`, a Personal Access Token. Its scopes decide what the agent can do, so grant the minimum.
- **Buyer server** (`@crossly/buyer-mcp`): `CROSSLY_BUYER_TOKEN`, a buyer OAuth token with `buyer:*` scopes. A seller token is refused.

## Running the tests

Each package has its own test suite ([Vitest](https://vitest.dev)). From a clone of this repo, with Node 22:

```bash
cd seller        # or: cd buyer
npm install
npm run build
npm test
```

The [CI workflow](.github/workflows/ci.yml) runs these steps for every package on each push and pull request, and prints a coverage summary. New features and bug fixes come with tests: see [Contributing](https://github.com/crossly-dev/.github/blob/main/CONTRIBUTING.md#tests).

## Releases

Every version is on the [releases page](https://github.com/crossly-dev/crossly-mcp/releases) with what changed in it, and in each package's changelog ([seller](seller/CHANGELOG.md), [buyer](buyer/CHANGELOG.md)).

## Links

**[Crossly](https://crossly.net)** is the crosslisting platform for resellers: list an item once to eBay, Poshmark, Mercari, Depop, Grailed, Etsy and more, keep one inventory synced across every marketplace, and delist sold items everywhere automatically.

- [Create a free Crossly account](https://crossly.net/register)
- [Use Crossly from an AI agent (MCP guide)](https://crossly.net/docs/mcp-agent)
- [Crossly docs](https://crossly.net/docs)
- [Get a personal access token](https://crossly.net/guides/personal-access-tokens)
- [Crossly: list once, sell on eBay, Poshmark, Mercari, Depop, Etsy and more](https://crossly.net)
- [All Crossly developer tools](https://github.com/crossly-dev)

## Help

Questions or bugs: [support@crossly.net](mailto:support@crossly.net), [crossly.net/contact](https://crossly.net/contact), or open an issue here.

## License

[MIT](LICENSE)

_Synced from the Crossly monorepo at 2e7f14e0c7. Open issues here; pull requests are welcome but are applied upstream._

---

<p align="center">
  <a href="https://crossly.net"><img src="https://raw.githubusercontent.com/crossly-dev/.github/main/badges/crossly.svg" alt="Crossly"></a>
</p>
<p align="center">
  <b>Crossly</b>: list once, sell everywhere.<br>
  <a href="https://crossly.net">Website</a> · <a href="https://crossly.net/docs">API docs</a> · <a href="https://github.com/crossly-dev/crossly-sdk">SDK</a> · <a href="https://github.com/crossly-dev/crossly-cli">CLI</a> · <a href="https://github.com/crossly-dev/crossly-mcp">MCP</a> · <a href="https://github.com/crossly-dev">All repos</a>
</p>
