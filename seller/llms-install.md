# Installing the Crossly MCP server (`@crossly/mcp`)

Instructions for an AI agent (Cline and similar) setting up this server for a user. Crossly is a crosslisting
platform for resellers; this server gives the agent the seller API as tools: listings, crossposting to eBay /
Poshmark / Mercari / Depop / Etsy and more, orders, inventory, messages, offers, analytics.

## Prerequisites

- **Node.js 20 or newer** (`node --version`). The server runs through `npx`; nothing to clone or build.
- **A Crossly account.** If the user has none, they sign up (free) at https://crossly.net/register
- **A personal access token (PAT)** for that account. Only the user can create it; ask them for it.

## Get a token (the user does this)

1. Sign in at https://crossly.net and open https://crossly.net/settings/api/tokens/new
   (Settings → API & developers → Personal access tokens → New token).
2. Name it (e.g. `Cline`), choose the scopes the agent should have, and create it. Read-only scopes mean the agent
   can only call `list_*` / `get_*` tools; leave out scopes the agent should never use (for example `accounts:write`,
   which lets it create and delete tokens).
3. Copy the token right away: Crossly shows it once. A production token starts with `crossly_pat_live_`.

**Trying it without touching a real store:** under Settings → API & developers → your app → Sandbox, create a sandbox seller
(a seeded test store) and mint a test token for it. Test tokens start with `crossly_pat_test_` and go to the same
`https://crossly.net/api`; no other setting changes. A test token acts only on its sandbox seller, and a live token
never acts on one (https://crossly.net/docs/api-app-sandbox).

Never write the token into a file inside a project or repository; it belongs only in the MCP settings `env` block.

## Configure Cline

Add this to Cline's MCP settings file (`cline_mcp_settings.json`, opened from Cline → MCP Servers → Configure),
inside the existing `mcpServers` object, with the user's token:

```json
{
  "mcpServers": {
    "crossly": {
      "command": "npx",
      "args": ["-y", "@crossly/mcp"],
      "env": {
        "CROSSLY_PAT": "crossly_pat_live_...",
        "CROSSLY_TOOLSETS": "core"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

On Windows, if `npx` is not found when Cline starts the server, use `"command": "cmd"` and
`"args": ["/c", "npx", "-y", "@crossly/mcp"]`.

### Environment variables

| Variable | Required | What it does |
|---|---|---|
| `CROSSLY_PAT` | yes | The personal access token above. |
| `CROSSLY_TOOLSETS` | no | Which tools to serve. Default: every tool (one for every endpoint, too many for most models). **Recommend `core`**: listings, inventory, orders, marketplaces, messaging, analytics. Combine names with commas, e.g. `core,storefront`. Others: `account`, `automation`, `storefront`, `ads`, `money`, `wholesale`, `buyer`, `world`, `tcg`, `vault-markets`, `web3`. An unknown name is a startup error. |
| `CROSSLY_STOREFRONT_ID` | no | The store that store-scoped tools act on when a call names none. Default: the account's default store. |
| `CROSSLY_API_BASE_URL` | no | Override the API base (no trailing slash). Default: chosen from the token (`https://crossly.net/api`, or the sandbox for a `_test_` token). Leave unset. |

## Check it works

Once Cline shows the server as connected, call a read-only tool such as `get_me` (or `list_listings`). It answers
with the account the token belongs to. Do not test with a tool that changes anything.

Tools that destroy state in bulk (mass delist, reprice, archive) return a preview with a confirm token first; tools
that move money (`issue_refund`, `order_label`, `create_payout`) are marked as such. Confirm with the user before
calling either kind.

## Troubleshooting

- **Server exits at startup with "CROSSLY_PAT env var is required"**: the `env` block is missing or the value is
  not a Crossly token. Paste the token the user created, with no quotes or spaces around it inside the string.
- **`Crossly API 401`**: the token is wrong, revoked or expired. Ask the user to create a new one at
  https://crossly.net/settings/api/tokens/new and replace it. `credential_environment_mismatch` means a sandbox
  (`_test_`) token was sent to production or a live token to the sandbox: remove `CROSSLY_API_BASE_URL`.
- **`Crossly API 403 (insufficient_scope): missing scope …`**: the token works but lacks that scope. The user
  creates a token with the scope named in the message (scopes cannot be added to an existing token).
- **`Crossly API 429`**: rate limited. The server waits for `Retry-After` on its own; slow down bulk loops.
- **Too many tools / the model gets confused**: set `CROSSLY_TOOLSETS` to `core` (or a smaller set) and restart
  the server.
- **`npx` cannot find or install the package**: check `node --version` is 20+, and that the machine can reach
  https://registry.npmjs.org.

More: https://crossly.net/docs/mcp-agent · source: https://github.com/crossly-dev/crossly-mcp/tree/main/seller
