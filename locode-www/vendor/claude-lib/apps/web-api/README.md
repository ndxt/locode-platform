# Web API

`apps/web-api` is the lightweight backend for `apps/web`. It keeps model API keys on the server and proxies model streaming plus WebFetch helpers.

The built server keeps `pdf-parse` external so PDF.js can resolve its native canvas and worker
from the installed package. Deploy the app with its production dependencies, including
`pdf-parse`; copying `dist` alone is insufficient. After building, run
`pnpm --filter @local/claude-code-agent-web-api test:built` to check real PDF extraction and
invalid-PDF handling through the built server's public attachment routes.

The standalone `docker/agent/Dockerfile` installs the locked workspace dependencies
on Linux, builds the server, and copies external production dependencies from that
installed tree without reinstalling version ranges. Its
Node Debian build and runtime stages use the same base so PDF.js's native canvas
matches the target platform. Do not copy Windows `node_modules` into this image.
From `locode-www`, build and verify an Ubuntu amd64 delivery image with:

```powershell
docker build --platform linux/amd64 -f docker/agent/Dockerfile -t locode-agent:verification .
node docker/agent/test-image.mjs locode-agent:verification
```

The image verification starts a temporary container with its network disabled and
image filesystem read-only. It checks the real server and image healthcheck,
bundled Skills, and both public PDF routes against the full repository PDF,
including an invalid PDF followed by a valid retry. It removes only that temporary
container. `NODE_IMAGE` can be supplied as a build argument to freeze the same
approved Node base digest for both stages. `/app/runtime-dependencies.json` records
the source lockfile hash and the copied package versions/platform for verification.

## Configuration

The server uses the shared `locode-www/.env.local` for frontend and LLM Agent startup configuration. Existing process environment variables win over values in this file. App, vendor, build-output, and parent-directory environment files are not discovered or merged.

A direct package launch uses the same shared reader. The health endpoint reports the actual root file path when it exists; no environment-file pointer is passed between services:

```powershell
pnpm --filter @local/claude-code-agent-web-api dev
```

Configure model variables in the shared file. API keys remain on the Node server and are never added to browser environment definitions. Builds do not copy environment files into `dist`.

The business assistant composer loads `GET /api/agent/runtime/model/options?applicationId=…`.
Normal application admission binds the request to the target application's tenant. The response
exposes the effective provider, default model and allowed model names. Java resolves the tenant
default and then the platform default. The runtime checks explicit composer selections against
that catalog and checks the effective connection again before contacting the provider.
A restored session whose provider or model is no longer available uses the current default.
The IDE uses its separate development catalog.

Starting the IDE or applications portal alone does not start the Agent API. Check
`/api/agent/health` for the loaded `envFile` path, then verify the model endpoint through the IDE's
same-origin proxy. Use the package `dev` command above for the Agent alone, or run
`pnpm preview:web -t localhost` from `locode-www` to start Preview, applications and Agent together.
If catalogue loading fails, the IDE displays an error with retry and preserves stored preferences;
it does not replace the configured providers with a hardcoded OpenAI catalogue.

The runtime business API base defaults to `http://<LOCODE_DEV_HOST>:<APPLICATIONS_PORT>/apis/locode`, with `localhost` and `8890` as defaults. `LOCODE_API_BASE_URL` explicitly overrides this address. Mobile pairing retains its explicit `MOBILE_AGENT_LOCODE_API_BASE_URL` override.

Supported model variables:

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

Provider-specific web search variables use the same prefix, for example `QWEN_WEB_SEARCH=responses_web_search`, `DEEPSEEK_WEB_SEARCH=chat_enable_search`, or `ZHIPU_WEB_SEARCH=chat_zhipu_web_search`. Zhipu search uses its native Chat Completions `web_search` tool and returns structured source links. `MODEL_WEB_SEARCH_FORCE=1` maps to provider `forced_search` when supported.

Provider-native thinking controls also use the same prefix. Set `MODEL_THINKING=auto|enabled|off`, `MODEL_THINKING_EFFORT=low|medium|high|max`, or provider-prefixed overrides; `CLAUDE_CODE_EFFORT_LEVEL` is accepted as a compatibility alias. Anthropic sends `output_config.effort`; Qwen Chat/DashScope sends `enable_thinking` plus optional `thinking_budget`; Qwen Responses sends `reasoning.effort`; DeepSeek V4 official OpenAI format sends `thinking.type` plus `reasoning_effort`. `MAX_THINKING_TOKENS`, `MODEL_MAX_THINKING_TOKENS`, or `<PROVIDER>_MAX_THINKING_TOKENS` only apply on providers that support explicit thinking budgets, and `0` disables provider thinking.

Model requests share provider-aware admission and retry budgets. Remote endpoints start at two concurrent streams and can recover to four; loopback/private/local endpoints default to one to protect local model memory. Override only when the provider or local runtime is known to support it:

```dotenv
# auto detects local and remote endpoints
AGENT_MODEL_ENDPOINT_KIND=auto
AGENT_MODEL_REMOTE_MAX_CONCURRENCY=4
AGENT_MODEL_LOCAL_MAX_CONCURRENCY=1
AGENT_MODEL_QUEUE_LIMIT=32
AGENT_MODEL_MAX_RETRIES=2
```

The safety ceiling remains four remote streams, two explicitly configured local streams, and two retries per model request. The environment values can lower these caps; local concurrency may be raised from one to two.

429/503/529 responses reduce the affected pool's concurrency and respect `Retry-After` or provider reset headers. A root agent tree shares at most six retries and 90 seconds of accumulated retry waits; requests are never replayed after stream bytes have arrived.

## Local Agent traces

Development servers capture metadata by default. Production defaults to `off`; enable it explicitly when diagnosing a local or protected deployment:

```dotenv
AGENT_TRACE_LEVEL=metadata
# AGENT_TRACE_MAX_LEVEL=detailed
# AGENT_TRACE_DIR=.agent-runtime/traces
# AGENT_TRACE_RETENTION_DAYS=14
# AGENT_TRACE_MAX_BYTES=1073741824
# AGENT_TRACE_DETAIL_RETENTION_HOURS=24
# AGENT_TRACE_DETAIL_MAX_BYTES=104857600
# AGENT_TRACE_QUEUE_MAX_EVENTS=10000
# AGENT_TRACE_QUEUE_MAX_BYTES=33554432
# AGENT_TRACE_WRITER_FAILURE_THRESHOLD=3
# AGENT_TRACE_WRITER_BACKOFF_MS=30000
# AGENT_TRACE_API_ENABLED=1
# AGENT_TRACE_ALLOWED_ORIGINS=http://localhost:5173
```

Logs are append-only JSONL under `.agent-runtime/traces/YYYY-MM-DD/`. Metadata uses `<traceId>.jsonl`; detailed or automatically retained failure evidence uses `<traceId>.detail.jsonl`. Secrets, credential headers, URL tokens, base64 data, and binary attachment bytes are redacted before writing.

Detailed error causes retain only `name`, `message`, `code`, `errno`, `syscall`, and the next `cause`, up to three cause objects. Circular/deeper causes use explicit markers; messages are bounded to 512 characters and other strings to 128 after existing redaction. Arbitrary cause fields, request data, headers, and stacks are excluded. These diagnostics support future incident analysis; they do not establish the cause of an earlier `fetch failed` incident.

Root Error/plain-object fields use guarded allowlist reads as well; throwing getters are omitted and missing messages use a fixed diagnostic fallback without coercing the original error. Unlisted provider properties and stacks are not inspected.

In production, same-origin clients can always read the effective `GET /api/agent-traces/config` response. The default response explicitly reports an `off` maximum with `enforceMaxLevel: true`, allowing the browser to distinguish a privacy clamp from an unavailable sidecar. An explicit `AGENT_TRACE_LEVEL=metadata|detailed` also becomes a server-enforced minimum, so a client cannot turn model-stream capture off through request headers. `AGENT_TRACE_API_ENABLED=1` is a separate switch for browser event ingestion, export, and deletion; leave it unset if only server-side model traces are required. `AGENT_TRACE_MAX_LEVEL` remains the hard ceiling for both request capture and browser ingestion.

The model stream routes accept and echo these correlation headers:

- `x-locode-agent-trace-id`
- `x-locode-agent-run-id`
- `x-locode-model-request-id`
- `x-locode-agent-trace-level`

The trace API exposes `GET /api/agent-traces/config`, batched `POST /api/agent-traces/events`, `GET /api/agent-traces/:traceId/export`, `DELETE /api/agent-traces/:traceId`, and collection cleanup through `DELETE /api/agent-traces`. Collection cleanup only removes recognized trace JSONL/detail files beneath the configured trace root; it never accepts a client file path. Development enables the full API by default. Production always exposes same-origin config; ingestion/export/delete additionally require `AGENT_TRACE_API_ENABLED=1`. Cross-origin API callers must be local or explicitly allowlisted. Inspect local logs from the repository root with `pnpm agent:logs -- --latest` or `pnpm agent:logs -- --trace <traceId>`.

Trace export has one wire contract: `{ traceId, eventCount, detailEventCount, ndjson, detailNdjson }`.
The NDJSON strings are the complete retained metadata/detail streams; event arrays and `server*`
aliases are not returned. `AGENT_TRACE_EXPORT_MAX_BYTES` (default 20 MiB) bounds the combined raw
trace files before they are read, rather than counting JSON transport escaping or duplicate copies.
Truly oversized raw traces still return 413 / `AGENT_TRACE_EXPORT_TOO_LARGE`; exports are never
truncated to fit. The browser validates the trace identity and required fields, writes those streams
directly into the ZIP, and uses the supplied parsed-event counts in its manifest. An unavailable or
invalid sidecar export produces an explicit warning and cannot be reported as complete server evidence.

## Application knowledge ownership

Runtime knowledge bases belong to one application and tenant. Creation and updates derive
`applicationId` and `topUnit` from the existing Java scope authorizer; request fields cannot
assign another tenant. Catalogs, document management, session selection by knowledge-base or
document ID, and retrieval on every turn require both ownership fields to match the current
authorized scope. Uploaded source files still pass the existing Java file ACL before extraction;
an explicit management sync binds their extracted documents to the selected application knowledge
base. Session attachments retain their existing private-session ownership.

Unassigned records remain in `AGENT_RUNTIME_STATE_FILE` and are never implicitly shared. An
operator can explicitly set both ownership fields in that trusted configuration after confirming
the intended application and tenant, then restart the service. A record with an existing
application but no tenant may instead be explicitly updated through `POST /api/agent/runtime/knowledge/bases`
by a developer authorized for that same application; the server binds its verified tenant and
preserves omitted documents. An unassigned application cannot be claimed by guessing a knowledge-base
ID through the API. No automatic assignment or data deletion takes place.

Profile inline knowledge is an explicit binding only for an application-owned profile. Global
profile instructions can be reused, but their inline knowledge is excluded from business turns.
Saved conversations and historical answers are retained; the ownership check applies to fresh
retrieval and does not rewrite past messages.

## Runtime conversation text and work history

`POST /api/agent/runtime/sessions/:sessionId/messages/stream` accepts the current
`message` and optional `localHistory` containing earlier plain-text entries with
only `role` (`user` or `assistant`) and `content`. The limits are 12 entries,
2,000 UTF-16 code units per entry and 12,000 in total. Local history is untrusted
context for the model. Authorization, form edits, page actions and receipts use
server-issued state and the current verified identity.

The stream sends `message_start` with `userMessageId` and `assistantMessageId`.
After the final state save, `message_done` returns that assistant ID as `messageId`
and a boolean `localHistoryEligible`. Only a completed eligible pair may enter
browser history. Tool results, selected knowledge, attachments, charts and active
business work are excluded. A disconnect or error carries no approval to store a
partial answer.

A new ordinary conversation retains its profile title and remains in the owned
session list. Its messages consume no IM snapshot slots. The durable snapshot
holds issued navigation and source references, form values and revisions, and
structured execution receipts. Previously stored private messages and chart
snapshots survive a normal read or update. New chart rows stream to the active
client. An isolated server process may keep up to four recent snapshots per
conversation for presentation changes, for at most ten minutes; it rechecks the
source before use. After expiry or a restart, fetching new figures requires an
authorized query.

The Java IM store rejects fresh message bodies and chart rows on direct snapshot
writes. Updating an older snapshot preserves the original text and analyses.
A new form receipt matches its prior persisted dispatch claim and the result on
the same form revision. Closing an unresolved claim retains its status. These
checks reuse the existing IM metadata revision and part rows.

## Runtime conversation cleanup

Applications without `appSetUp.optAgent` use enabled dynamic discovery by default
(`schemaVersion: 2`). Omitted `schemaVersion` and `enabled` fields use the same
defaults. Explicit `enabled: false` still disables the assistant. Current-user
application access and formal API authorization are checked as before; enabling
the component does not grant business permissions.

`GET /api/agent/runtime/sessions/:sessionId/summary` returns only the owned
conversation title, persisted revision, optional form revision, and cleanup eligibility.
It still checks the current tenant/application authorization, but permits this bounded
projection when the saved policy digest has changed. Normal conversation reads and
execution remain subject to the existing policy check.

Explicit cleanup uses `DELETE /api/agent/runtime/sessions/:sessionId` with
`{ revision, discardFormRevision? }`. Discarding a form requires both observed
revisions and the existing persistence CAS. Active turns and unconfirmed execution
results reject cleanup; callers must reread after a conflict instead of retrying
automatically. Deletion removes conversation records only and never undoes, cancels,
or repeats a business operation. Legacy bodyless deletion of a conversation without
a form remains supported. The application UI obtains confirmation for cleanup.

There is no historical session-count quota or related configuration. Message-size,
tool-call and concurrent-turn protections remain unchanged.

`GET /api/agent/runtime/sessions` reads metadata only, 20 records by default (maximum
50), and returns an optional `nextCursor`. Pass that value as `cursor` to fetch older
records. Storage uses descending update time and session ID keyset pagination, scoped
to the current tenant, application and owner; it does not load message parts. Profile
and UI status filters apply to each loaded page, so an empty page may still have a
continuation. Refresh to see newly created or updated records. Stored work details and pre-existing history
are loaded only on selection. IM-wide historical retention/archival is a
separate performance task, not an automatic deletion policy in this service.

Runtime candidates supplied by the browser are optional hints. With dynamic discovery,
`search_capabilities` searches the requested source for authorized APIs, published pages,
business menus or the current user's active tasks. Menus match their title or description.
Task searches match the displayed workflow or node title on each page of the user's task list.
An empty task page can still return a `nextPage`. `load_capability` rechecks the selected
entry and exposes it as a tool for the following step. Each operation consumes the normal
tool-call budget and reuses existing authorization, parameter preparation and execution rules.
Discovery never executes a write. Used references remain attached to the current conversation for
history revalidation. The model loop supports 12 steps instead of stopping after four.

For a new transaction, the assistant first checks the published purpose, target and inputs of
available pages. A matching page accepts known values through its declared inputs. The user
reviews and submits on the original page. An explicit API request, an existing API draft, or
the absence of a suitable page uses the editable API card. The runtime tracks which handling
route it has prepared in the turn. Ordinary entrance lookup and read-only reports remain available.
For a newly discovered write API the tool first expects a page search, unless the user chose
the API/card explicitly. A successful handling-page choice prevents a competing API draft in
that turn. Form edits carry forward the original card.

## Agent Bubble application runtime

These business routes serve the Agent Bubble inside an application. They are not exposed by the
external ShenBi MCP package, which contains development-assistant capabilities only. Each request
is scoped to one application and verifies the current Java identity, owned conversation, tenant,
application assistant policy and business authorization; developer configuration access does not
grant a business operation. Development artifact tools do not enter the application runtime.

`POST /sessions/:sessionId/business/turn` starts a bounded tool turn without invoking an LLM.
The existing conversation retains the user's goal, corrections, parameter card and submission
receipt. Turn-local search results, object selections and query handles expire after ten minutes
or a replacement turn. A service restart requires a new turn and fresh queries; it never recreates
or automatically submits a pending business call. Tool budgets are shared across the turn.

The business knowledge/options, navigation and tools/call routes reuse application knowledge
ownership, current authorized menus/personal tasks, dynamic published API/page discovery and the
actual Bubble tool preparation/execution services. Parameter tools use the same durable form
and merge semantics as Bubble; submission uses the existing form/submit CAS claim and unknown
receipt protection. Analysis cards use real query handles, declared output fields and source
conditions; changing chart kind preserves the original values and query timestamp.

Offline HTTP integration exercises this application-runtime path. Production credentials, deployed
business permissions, actual application data and the client rendering/opening of returned cards
still require environment acceptance.

## Start

From `locode-www`:

```powershell
pnpm --filter @local/claude-code-agent-web-api dev
pnpm --filter @local/claude-code-agent-web-app dev
```

The optional Agent web app uses `AGENT_WEB_PORT` (default `5173`). Its `/api/*` proxy uses `WEB_API_ORIGIN` or the shared `LOCODE_DEV_HOST` and `WEB_API_PORT` (default `localhost:3100`). Choose a separate `AGENT_WEB_PORT` when running it alongside the editor.

### Locode application model routing

- Apply the [tenant model migration](../../../../../locode-background-apis/deploy/sql/20261106_llm_service_config_schema.sql) to an existing MySQL database. On a new installation the bootstrap schema includes the table.
- Set the same secret `LOCODE_LLM_BRIDGE_TOKEN` in Java and the Agent service. Set `LOCODE_API_BASE_URL` to the trusted Java API or its internal proxy. The connection endpoint also checks the user session and application scope.
- Tenant administrators set the default tenant provider under **Tenant information → Model settings**. This also applies to the `system` tenant. When an application has no usable tenant default, Java reads the global fallback from `platform.llm` in its deployment configuration. The default YAML supports `PLATFORM_LLM_PROVIDER`, `PLATFORM_LLM_BASE_URL`, `PLATFORM_LLM_DEFAULT_MODEL` and `PLATFORM_LLM_API_KEY`.
- List operator-approved origins for additional model services managed in the console in the Agent's `LOCODE_LLM_TENANT_ORIGINS`, separated by commas. An origin is the scheme, host and optional port, without the API path. The built-in provider presets use approved origins.
- Tenant model discovery uses `POST /api/agent/model/discover?topUnit=...`. Java authorizes the tenant administrator before 3100 sends a bounded model-list request to the provider. The active application model catalog uses scope-qualified provider IDs so a tenant and the platform can have the same provider ID.
- Per-model checks use `POST /api/agent/model/test?topUnit=...` with a model ID and the same draft or stored credential rules as discovery. Each check sends a short chat request and returns its status without saving the form.
- Scoped model options can include display names in each provider's `modelLabels` map. Model selection and upstream calls use the model IDs.
- The IDE catalog lists tenant providers and the global provider from deployment configuration. Users can select any listed provider for the current session. New IDE sessions and business assistants keep the configured default order.
