# Installing the Crossly Buyer MCP server (`@crossly/buyer-mcp`)

Instructions for an AI agent (Cline and similar) setting up this server for a user. It gives the agent a
**shopper's** own Crossly account as tools: cart, purchases, wishlists, offers, cashback, vault holdings.

It is not the seller server. To run a reselling store (listings, crossposting, orders to fulfil), install
`@crossly/mcp` instead: https://github.com/crossly-dev/crossly-mcp/blob/main/seller/llms-install.md

**Nothing here spends money.** No tool completes a purchase: `quote_my_cart` prices a basket and `offer_on_listing`
proposes a price, after which the user still checks out themselves. Never tell the user something was bought.

## Prerequisites

- **Node.js 20 or newer** (`node --version`). The server runs through `npx`; nothing to clone or build.
- **A Crossly account.** If the user has none, they sign up (free) at https://crossly.net/register
- **A buyer token** (`CROSSLY_BUYER_TOKEN`). Only the user can obtain it; ask them for it.

## Get a token (the user does this)

`CROSSLY_BUYER_TOKEN` is a **buyer OAuth token**: an Atlas access token (a JWT, starts with `eyJ`) carrying `buyer:*`
scopes, issued when the shopper approves an app on the Crossly consent screen. There is no buyer personal access
token, because these scopes are granted by the person agreeing to them. The authorization flow that issues one is at
https://crossly.net/shop/docs/authentication (MCP specifics: https://crossly.net/shop/docs/mcp). An access token lives
8 hours; after that the user refreshes it and the server is restarted with the new one.

A seller personal access token (`crossly_pat_…`) does **not** work here: the server refuses it at startup and says
which token it wanted. Never write the token into a file inside a project or repository; it belongs only in the MCP
settings `env` block.

## Configure Cline

Add this to Cline's MCP settings file (`cline_mcp_settings.json`, opened from Cline → MCP Servers → Configure),
inside the existing `mcpServers` object, with the user's token:

```json
{
  "mcpServers": {
    "crossly-buyer": {
      "command": "npx",
      "args": ["-y", "@crossly/buyer-mcp"],
      "env": {
        "CROSSLY_BUYER_TOKEN": "eyJ..."
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

On Windows, if `npx` is not found when Cline starts the server, use `"command": "cmd"` and
`"args": ["/c", "npx", "-y", "@crossly/buyer-mcp"]`.

| Variable | Required | What it does |
|---|---|---|
| `CROSSLY_BUYER_TOKEN` | yes | The buyer token above. |
| `CROSSLY_API_BASE_URL` | no | Override the API base (no trailing slash). Default `https://crossly.net/api`. Leave unset. |

The seller and buyer servers read different variables on purpose, so both can sit in one `mcpServers` block.

## Check it works

Once Cline shows the server as connected, call `get_my_shopping_profile`. It answers with the shopper's name and
saved address. Do not test with a tool that changes anything.

## Troubleshooting

- **Server exits at startup with "CROSSLY_BUYER_TOKEN is required"**: the `env` block is missing, or a seller
  `crossly_pat_…` token was given. Use a buyer OAuth token.
- **`401`**: the token is wrong or expired (access tokens live 8 hours). The user gets a fresh one and replaces it.
- **`403` / missing scope**: the token lacks that `buyer:*` scope (for example `buyer:cashback:read` for
  `get_my_cashback`). The user approves the app again with that permission.
- **`429`**: rate limited; wait for the `Retry-After` and slow down.
- **`npx` cannot find or install the package**: check `node --version` is 20+, and that the machine can reach
  https://registry.npmjs.org.

More: https://crossly.net/shop/docs/mcp · source: https://github.com/crossly-dev/crossly-mcp/tree/main/buyer
