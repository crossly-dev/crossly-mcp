# Crossly MCP server

The official [Model Context Protocol](https://modelcontextprotocol.io) server for [Crossly](https://crossly.net), the
crosslisting platform for resellers. It gives an AI agent the Crossly seller API as tools: create a listing once and
crosspost it to eBay, Poshmark, Mercari, Depop and more, keep inventory in sync, read orders and sales, and answer
offers.

This image runs the seller server (`@crossly/mcp`) over stdio. It is built from
[github.com/crossly-dev/crossly-mcp](https://github.com/crossly-dev/crossly-mcp) on every release, for `linux/amd64`
and `linux/arm64`.

## Quick start

1. Create a free account at [crossly.net/register](https://crossly.net/register).
2. Create a personal access token in **Settings → API & developers → Personal access tokens**
   ([guide](https://crossly.net/guides/personal-access-tokens)). It starts with `crossly_pat_`.
3. Run the server:

```sh
docker run -i --rm -e CROSSLY_PAT=crossly_pat_... crossly/crossly-mcp
```

The server speaks MCP on stdin and stdout, so it is started by an MCP host rather than by hand.

## Use it from an MCP host

Claude Desktop, Cursor, VS Code and other hosts take a server entry like this:

```json
{
  "mcpServers": {
    "crossly": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "-e", "CROSSLY_PAT", "crossly/crossly-mcp"],
      "env": { "CROSSLY_PAT": "crossly_pat_..." }
    }
  }
}
```

## Configuration

| Variable | Required | What it does |
| --- | --- | --- |
| `CROSSLY_PAT` | yes | Your personal access token. The server acts as this account. |
| `CROSSLY_STOREFRONT_ID` | no | Work in one storefront when the account has several. |
| `CROSSLY_API_BASE_URL` | no | Point at another Crossly API base URL. |

The full list is in the
[seller server README](https://github.com/crossly-dev/crossly-mcp/tree/main/seller#readme).

## Tags

- `latest`: the newest release.
- `X.Y.Z`: a specific release, matching the `@crossly/mcp` version on npm.

The same image is published at `ghcr.io/crossly-dev/crossly-mcp`.

## No Docker needed

- Hosted server, with OAuth sign-in and nothing to run: `https://crossly.net/mcp`
- npm: `npx -y @crossly/mcp`

## Links

- [MCP guide](https://crossly.net/docs/mcp-agent)
- [Crossly docs](https://crossly.net/docs)
- [Source and issues](https://github.com/crossly-dev/crossly-mcp)
- License: MIT
