# Locode MCP

Locode MCP exposes live Locode backend context and artifact IO to external Codex clients. It does not
generate page/API/flow JSON by itself; Codex should still load the `locode`, `locode-page`,
`locode-api`, and `locode-flow` skills, then use these tools for context, validation, staging, and
confirmed draft + publish commits.

## Environment

- `LOCODE_BASE_URL`: Locode host, such as `http://localhost:5173` or the deployed shell origin.
- `LOCODE_API_PREFIX`: Backend API prefix. Defaults to `/apis/locode`.
- `LOCODE_AUTH_TOKEN`: Existing Locode `x-auth-token`.
- `LOCODE_APPLICATION_ID`: Current application id.
- `LOCODE_MCP_DEBUG`: Set to `1` to write request/response debug logs.
- `LOCODE_MCP_LOG_FILE`: Optional log file path. Defaults to `%TEMP%\locode-mcp.log` on Windows.

## Recommended Setup

In the Locode shell, open an application and click the `Codex MCP` button in the top toolbar. The
setup dialog reads the current origin, API prefix, login token, and application id, then generates:

- a `~/.codex/config.toml` snippet
- a PowerShell `codex mcp add locode ...` command

The browser does not write `~/.codex/config.toml` directly. Copy one of the generated outputs into
your local Codex configuration flow. The displayed token is masked, but copied configuration includes
the real token.

## Manual Run

Build the package first:

```bash
pnpm --filter @local/claude-code-agent-locode-mcp build
```

Then point the MCP client command to the package bin wrapper:

```bash
locode-mcp-server
```

For local Codex configuration, this is usually more stable as an explicit `node` command:

```toml
[mcp_servers.locode]
command = "node"
args = ["vendor/claude-lib/packages/locode-mcp/bin/locode-mcp-server.mjs"]
cwd = "C:\\Users\\zhang\\Code\\Centit\\locode-platform\\locode-www"
startup_timeout_sec = 20
tool_timeout_sec = 120
default_tools_approval_mode = "prompt"

[mcp_servers.locode.env]
LOCODE_BASE_URL = "http://localhost:5173"
LOCODE_API_PREFIX = "/apis/locode"
LOCODE_AUTH_TOKEN = "replace-with-x-auth-token"
LOCODE_APPLICATION_ID = "replace-with-current-application-id"
# Optional debug:
# LOCODE_MCP_DEBUG = "1"
# LOCODE_MCP_LOG_FILE = "C:\\Users\\zhang\\AppData\\Local\\Temp\\locode-mcp.log"
```

The server runs over stdio and provides these tools:

- `mcp__locode_context__get`
- `mcp__locode_file__read`
- `mcp__locode_artifact__validate`
- `mcp__locode_artifact__stage`
- `mcp__locode_artifact__commit`

`commit` writes backend drafts, immediately publishes the corresponding formal versions, and only
then updates the shared file tree manifest. If publish fails, the staged artifacts are kept so the
same stage can be retried.

## Debugging

For MCP-side backend IO, add these env values to the Codex MCP config and restart Codex:

```toml
LOCODE_MCP_DEBUG = "1"
LOCODE_MCP_LOG_FILE = "C:\\Users\\zhang\\AppData\\Local\\Temp\\locode-mcp.log"
```

The log is JSON lines and includes request URLs, methods, payload summaries, response payloads, and
errors. It never logs `x-auth-token`.

For Locode shell file-tree sync logs, open the app with:

```text
http://localhost:5173/?id=<applicationId>&debugSyncedVfs=1
```

Then check Chrome DevTools Console for `[LocodeSyncedVfs]` messages.
