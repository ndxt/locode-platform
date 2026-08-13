# Web API

`apps/web-api` is the lightweight backend for `apps/web`. It keeps model API keys on the server and proxies model streaming plus WebFetch helpers.

## Configuration

By default the server loads the repository root `.env.local`, the same file used by the cwd app. Existing process environment variables win over values in the file.

Use `WEB_API_ENV_FILE` or `ENV_FILE` to point at another file:

```powershell
$env:WEB_API_ENV_FILE="C:\path\to\.env.local"
pnpm --filter @local/claude-code-agent-web-api dev
```

Supported model variables match the cwd app:

```dotenv
AI_PROVIDER=centit
CENTIT_BASE_URL=https://example.com/v1
CENTIT_API_KEY=replace-me
CENTIT_BLOCK_MODEL=your-model

# Optional
WEB_API_PORT=3100
MODEL_MAX_TOKENS=8192
MODEL_MAX_TOKENS_FIELD=max_tokens
MODEL_API_FORMAT=openai
MODEL_WEB_SEARCH=auto
MODEL_WEB_SEARCH_OPTIONS={"enable_source":true}
MODEL_THINKING_EFFORT=medium
# MAX_THINKING_TOKENS=4096

# Anthropic-compatible providers
ANTHROPIC_API_FORMAT=anthropic
ANTHROPIC_BASE_URL=https://api.anthropic.com
ANTHROPIC_API_KEY=replace-me
ANTHROPIC_BLOCK_MODEL=claude-sonnet-4-20250514
```

### MCP status and activity channel

Production deployments should protect the realtime MCP status channel independently from the
Locode business API credential:

```dotenv
# Global rolling-upgrade token accepted by POST /api/agent/mcp/status and the WS auth frame.
LOCODE_MCP_STATUS_TOKEN=replace-with-a-status-only-secret

# Optional per application + status-scope tokens. Keys use "applicationId:statusScope".
# LOCODE_MCP_STATUS_TOKENS={"app-1:scope-1":"replace-with-a-scoped-secret"}

# Browser origins allowed to connect or post. Comma separated; omit only for local development.
LOCODE_MCP_ALLOWED_ORIGINS=https://locode.example.com

# Optional channel throttling. Defaults: 240 reports per 60 seconds.
LOCODE_MCP_STATUS_RATE_LIMIT=240
LOCODE_MCP_STATUS_RATE_WINDOW_MS=60000
```

The MCP process sends the token as a Bearer credential. Browser WebSockets authenticate with the
same token in their first frame, so it is not exposed in the WebSocket URL. Activity payloads are
limited to 128 KiB and are validated against the closed Locode activity contract before broadcast.

Provider-specific variables use the uppercased provider prefix. For `AI_PROVIDER=qwen`, configure `QWEN_BASE_URL`, `QWEN_API_KEY`, and one of `QWEN_BLOCK_MODEL`, `QWEN_MODEL`, or `QWEN_MODELS`.

Provider-specific API format variables use the same prefix, for example `ANTHROPIC_API_FORMAT=anthropic`. If omitted, providers use OpenAI-compatible format.

Provider-specific web search variables use the same prefix, for example `QWEN_WEB_SEARCH=responses_web_search` or `DEEPSEEK_WEB_SEARCH=chat_enable_search`. `MODEL_WEB_SEARCH_FORCE=1` maps to provider `forced_search` when supported.

Provider-native thinking controls also use the same prefix. Set `MODEL_THINKING=auto|enabled|off`, `MODEL_THINKING_EFFORT=low|medium|high|max`, or provider-prefixed overrides; `CLAUDE_CODE_EFFORT_LEVEL` is accepted as a compatibility alias. Anthropic sends `output_config.effort`; Qwen Chat/DashScope sends `enable_thinking` plus optional `thinking_budget`; Qwen Responses sends `reasoning.effort`; DeepSeek V4 official OpenAI format sends `thinking.type` plus `reasoning_effort`. `MAX_THINKING_TOKENS`, `MODEL_MAX_THINKING_TOKENS`, or `<PROVIDER>_MAX_THINKING_TOKENS` only apply on providers that support explicit thinking budgets, and `0` disables provider thinking.

## Start

From the repository root:

```powershell
pnpm --filter @local/claude-code-agent-web-api dev
pnpm --filter @local/claude-code-agent-web-app dev
```

The web app proxies `/api/*` to `http://127.0.0.1:8787` by default.
