# Claude Code Agent Runtime Lib

Embeddable TypeScript runtime for a Claude Code-style agent loop. The host app provides model, workspace, permission, storage, agent, and skill adapters; the runtime exposes a session-oriented streaming API that can be wired into any chat UI.

## Install And Build

```powershell
npm install
npm run check
npm test
npm run build
```

## Minimal Chat Integration

```ts
import {
  createClaudeCodeAgentRuntime,
  createNodeWorkspaceAdapter,
  createOpenAICompatibleModelAdapter,
  createFileSystemAgentProvider,
  createFileSystemSkillProvider,
  createLocalStorageAdapter,
} from '@local/claude-code-agent-runtime'

const runtime = await createClaudeCodeAgentRuntime({
  defaultModel: 'your-model',
  thinking: { mode: 'provider-blocks' },
  adapters: {
    model: createOpenAICompatibleModelAdapter({
      baseURL: 'https://your-provider.example/v1',
      apiKey: process.env.OPENAI_API_KEY,
      model: 'your-model',
    }),
    workspace: createNodeWorkspaceAdapter(process.cwd()),
    permissions: {
      async decide() {
        return { behavior: 'ask', message: 'Confirm workspace change?' }
      },
    },
    storage: createLocalStorageAdapter({
      rootDir: '.agent-runtime/sessions',
    }),
    agents: createFileSystemAgentProvider(),
    skills: createFileSystemSkillProvider(),
  },
})

const session = await runtime.createSession({
  cwd: process.cwd(),
  permissionMode: 'default',
  resume: true,
})

for await (const event of session.send('Read package.json and summarize it')) {
  if (event.type === 'assistant_text_delta') {
    process.stdout.write(event.text)
  }

  if (event.type === 'permission_request') {
    await session.resolvePermission(event.requestId, { behavior: 'allow' })
  }
}
```

## Run The Basic CLI Demo

The demo uses a real OpenAI-compatible Chat Completions streaming endpoint and prints runtime events to the terminal.

Create `.env.local` in the project root:

```dotenv
AI_PROVIDERS=centit,deepseek,qwen,ofox,tencent,n1n
AI_PROVIDER=centit

CENTIT_BASE_URL=https://cloud.centit.com/locode/api/llvm
CENTIT_API_KEY=replace-me
CENTIT_PLANNER_MODEL=qwq
CENTIT_BLOCK_MODEL=qwq
CENTIT_MODELS=qwq
CENTIT_MAX_TOKENS=8192

QWEN_BASE_URL=https://coding.dashscope.aliyuncs.com/v1
QWEN_API_KEY=replace-me
QWEN_PLANNER_MODEL=qwen3.6-plus
QWEN_BLOCK_MODEL=qwen3.6-plus
QWEN_MODELS=qwen3.6-plus,qwen3.5-plus,glm-5,glm-4.7,kimi-k2.5,MiniMax-M2.5

AGENT_CWD=C:\path\to\workspace
AGENT_MAX_TURNS=80

# Optional diagnostics. Prints provider stream summaries to stderr.
# MODEL_DEBUG=1
# MODEL_DEBUG_RAW=1
```

Then run:

```powershell
pnpm run example:basic -- --cwd C:\path\to\workspace
```

After the CLI starts, enter a project creation prompt in the chat window. For example:

```text
请阅读 @"油料仓库管理系统软件需求说明书.docx"，并基于 Vue 3、Element Plus、Node.js 和 SQLite 创建项目。
```

This tells the agent to read the referenced requirements document first, then scaffold and implement the project according to the selected frontend, backend, and database stack.

The selected provider is resolved from `AI_PROVIDER`. For `AI_PROVIDER=centit`, the demo reads `CENTIT_BASE_URL`, `CENTIT_API_KEY`, and model values from `CENTIT_BLOCK_MODEL`, `CENTIT_PLANNER_MODEL`, `CENTIT_MODEL`, or the first item in `CENTIT_MODELS`, in that order. Existing shell environment variables take precedence over `.env.local`.

You can switch provider/model from the command line:

```powershell
pnpm run example:basic -- --provider qwen --model qwen3.6-plus
pnpm run example:basic -- --model qwen3.5-plus
pnpm run example:basic -- --max-turns 120
```

The selection is saved to `.agent-runtime.local.json`, which is gitignored. Later runs reuse that provider/model unless you pass another `--provider` or `--model`. Use `--no-save-selection` for a one-off run.

The directory where you run the example is only the runtime package directory. The agent reads and writes files under the workspace selected by `--cwd`; if `--cwd` is omitted, it falls back to `AGENT_CWD`, then to `./agent-workspace`. The default `agent-workspace/` directory is gitignored.

The demo stores resumable sessions under `./.agent-runtime/sessions` by default. Re-running `pnpm run example:basic` resumes the latest session for the selected workspace. Use these flags when you need explicit control:

```powershell
pnpm run example:basic -- --list-sessions
pnpm run example:basic -- --new-session
pnpm run example:basic -- --resume session_...
pnpm run example:basic -- --session-store C:\path\to\sessions
```

The old `OPENAI_*` variables still work as a fallback:

```powershell
$env:OPENAI_BASE_URL="https://api.openai.com/v1"
$env:OPENAI_API_KEY="sk-..."
$env:OPENAI_MODEL="your-model"
$env:AGENT_CWD="C:\path\to\workspace"
pnpm run example:basic
```

`OPENAI_BASE_URL` defaults to `https://api.openai.com/v1`. A provider-specific model or `OPENAI_MODEL` is required. API keys may be omitted for local providers that do not require auth.

The basic example sends a model output token limit on every request. It defaults to `8192` when no provider-specific value is set. Override it with `<PROVIDER>_MAX_TOKENS`, `OPENAI_MAX_TOKENS`, or `MODEL_MAX_TOKENS`; set `MODEL_MAX_TOKENS_FIELD=max_completion_tokens` if your OpenAI-compatible provider expects that field instead of `max_tokens`.

The basic example also raises the agent loop limit to `80` turns by default because some OpenAI-compatible models emit only one tool call per model response. For large file-generation tasks, increase it with `--max-turns 120` or `AGENT_MAX_TURNS=120`.

During `Edit` and `Write`, the CLI prints the structured patch preview and prompts for approval. Enter `a` / `all` / `always` to allow the current change and all later permission requests in this process. You can also start the example with `pnpm run example:basic -- --allow-all` or set `AGENT_ALLOW_ALL=1`. This mirrors the intended host integration: render `permission_request.preview`, then call `session.resolvePermission(...)`.

If the assistant says it will inspect files but no `[tool]` line appears, the provider did not return OpenAI `tool_calls`. Set `MODEL_DEBUG=1` in `.env.local` and rerun the example; the debug output prints `toolCallCount` and `finishReason` for each streamed chunk. A real agent loop requires a model/provider combination that supports Chat Completions function calling.

If the provider ends a response with `finish_reason=length`, the runtime no longer treats that as success. It appends a Claude Code-style recovery message and retries up to three times. If the model still cannot finish, the turn emits `runtime_error` and the final `result` has `isError=true`, so the log is marked `[log:error]`.

To inspect the latest non-empty example log without writing PowerShell:

```powershell
pnpm run logs
pnpm run logs -- --text
pnpm run logs -- --raw --type model_input,model_output
pnpm run logs -- --file C:\path\to\basic-chat.jsonl
```

Each user turn records `durationMs` in `turn_end` / `turn_error`. The CLI prints it on the final `[log:complete]` or `[log:error]` line, and `pnpm run logs` shows it as `elapsed=...`.

## Stream Events For Chat UI

The MVP event protocol is intentionally UI-friendly:

- `session_init`: session metadata, visible tools, agents, and skills.
- `assistant_text_delta`: append to the visible assistant bubble.
- `thinking_delta`: render provider-supplied reasoning blocks when the model exposes them.
- `tool_use_start`: show a tool invocation row.
- `tool_result`: complete the tool invocation row.
- `permission_request`: pause for host confirmation.
- `permission_resolved`: show the chosen permission result.
- `file_read`: show file read metadata.
- `file_edit_preview`: show a diff/patch preview before approval.
- `file_edit_applied`: mark an edit as committed.
- `file_write_applied`: mark a full-file write as committed.
- `skill_start` / `skill_result`: show skill loading or forked skill results.
- `subagent_start` / `subagent_event` / `subagent_result`: show delegated agent progress.
- `runtime_error`: render a recoverable runtime error.
- `result`: final response status for the `send()` call.

## Host Adapter Responsibilities

### ModelAdapter

`createOpenAICompatibleModelAdapter` targets Chat Completions streaming:

- Converts runtime tools to `tools: [{ type: "function" }]`.
- Streams `delta.content` as `assistant_text_delta`.
- Aggregates `delta.tool_calls[*].function.arguments` into runtime tool calls.
- Emits `thinking_delta` only for explicit provider fields such as `reasoning_content`, `reasoning`, or `thinking` when `thinking.mode` is `provider-blocks`.

Provider/model compatibility rules live in `src/adapters/modelProfiles`. Pass `provider` when creating the adapter so the runtime can select the right profile:

```ts
createOpenAICompatibleModelAdapter({
  provider: 'deepseek',
  baseURL,
  apiKey,
  model,
})
```

Profiles centralize request and stream differences such as `stream_options`, `max_tokens` field names, reasoning field names, and whether prior `reasoning_content` must be replayed. DeepSeek uses this to replay assistant `reasoning_content` for tool-call history; Qwen keeps reasoning display-only and does not replay it.

If your provider has incompatible stream chunks, implement `ModelAdapter` directly and yield `ModelStreamEvent`.

### WorkspaceAdapter

The host owns file access. The built-in Node adapter is for local development. A production host can replace it with a sandbox, remote workspace, browser-backed FS, or permissioned API.

Required capabilities:

- `resolvePath`
- `stat`
- `readTextRange`
- `readTextWithMetadata`
- `writeTextAtomic`
- `listDir`
- `glob`
- `grep`

`Read(offset, limit)` uses 1-based line offsets and stores per-session read state. Session state is not global.

### PermissionAdapter

Write-like tools call the permission channel before committing. The adapter can immediately allow/deny or return `ask`.

When it returns `ask`, the runtime yields `permission_request` and waits for:

```ts
await session.resolvePermission(requestId, { behavior: 'allow' })
await session.resolvePermission(requestId, { behavior: 'deny', message: 'No' })
```

Advanced host flows can return:

- `allow_with_modified_content`
- `allow_with_modified_edits`

Those are used by `Edit` and `Write` to commit host-modified content instead of the model's original proposal.

### StorageAdapter

`StorageAdapter` stores session transcripts. The built-in `createLocalStorageAdapter({ rootDir })` writes `index.json` plus one JSON file per session. `writeTranscript` stores the full current message snapshot so resumed sessions do not duplicate old messages. `listSessions({ cwd })` and `getLatestSession({ cwd })` let a host build a session picker or resume the latest workspace session.

## File Editing Semantics

`Edit` keeps Claude Code's model-facing contract:

- Input is `file_path`, `old_string`, `new_string`, and optional `replace_all`.
- It is exact string replacement, not a unified diff protocol.
- The file must be explicitly read first.
- Partial reads are tracked as session file state; before commit, the tool reads the full file again.
- It rejects stale files, missing `old_string`, and ambiguous multiple matches unless `replace_all` is true.
- It emits a structured patch preview for UI display.
- It rechecks staleness after permission approval.
- It commits through `WorkspaceAdapter.writeTextAtomic`.

Diffs are presentation and audit artifacts only; they are not the edit protocol sent to the model.

`Write` creates new files directly. Overwriting an existing file requires a prior `Read` and also goes through preview plus permission.

## Agents And Skills

`Agent` runs synchronously in the MVP. It creates a child query loop with isolated file read state and streams child progress through `subagent_event`.

Disabled for MVP:

- background agents
- `TaskOutput`
- `TaskStop`
- worktree isolation

Project agents can be loaded from:

```text
.claude/agents/*.md
```

Project skills can be loaded from:

```text
.claude/skills/*.md
.claude/skills/*/SKILL.md
```

Both providers support simple frontmatter for fields such as `name`, `description`, `tools`, `model`, `context`, and `agent`.

## MVP Boundaries

The runtime currently does not expose Bash, PowerShell, MCP, Web, Git, hooks, background agents, or worktree isolation unless a future adapter and feature flag are added. Unavailable tools are not registered in the model-visible tool list.
