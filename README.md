# Claude Code Agent Runtime Lib

用于 Claude Code 风格 Agent 循环的可嵌入 TypeScript 运行时。宿主应用提供模型、工作区、权限、存储、Agent 和 Skill 适配器；运行时则暴露面向会话的流式 API，可接入任意聊天 UI。

## 安装与构建

```powershell
npm install
npm run check
npm run check:browser
npm test
npm run build
```

## 入口拆分

根入口保持 Node 兼容，继续导出本地文件系统相关默认实现：

```ts
import { createClaudeCodeAgentRuntime, createNodeWorkspaceAdapter } from '@local/claude-code-agent-runtime'
```

浏览器或其他非 Node 宿主应从 core/browser 入口导入，只提供协议、运行时和 browser-safe 默认实现；workspace、持久化、附件、WebFetch 等能力由宿主通过 adapter/service 注入：

```ts
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser'
```

Node 专用能力也可以显式从 `@local/claude-code-agent-runtime/node` 导入。`package.json` 的 exports 为根入口提供了 `browser` condition，浏览器 bundler 误用根入口时会优先落到 browser-safe 产物；但浏览器宿主仍应显式导入 `@local/claude-code-agent-runtime/browser` 或 `@local/claude-code-agent-runtime/core`，不要从根入口依赖 Node 默认实现。`npm run check:browser` 会验证 `core` / `browser` 入口在无 Node types 的 TypeScript 配置下可导入并运行最小 smoke。

### API 稳定性

推荐稳定入口：

- `@local/claude-code-agent-runtime/browser`：浏览器宿主首选入口。只导出 browser-safe 的运行时、协议类型、模型/权限/内存存储适配器、workspace 协议和工具扩展类型，不导出 Node workspace、本地存储或文件系统 provider。
- `@local/claude-code-agent-runtime/core`：与 browser 入口同属 browser-safe 层，适合非浏览器但也不希望绑定 Node 文件系统的宿主。
- `@local/claude-code-agent-runtime/node`：Node convenience layer，包含 `createNodeWorkspaceAdapter`、`createLocalStorageAdapter`、文件系统 Agents/Skills provider，以及按需加载的附件、memory、WebFetch Node 实现。
- 根入口 `@local/claude-code-agent-runtime`：保持 Node 兼容，等价于 Node convenience layer；浏览器代码不要依赖根入口。

高级扩展点：

- `ToolRegistry`、`RuntimeTool`、`ToolExecutionContext`、`ToolServices` 和 `createToolPool` 用于宿主插入或替换工具装配逻辑。它们是公开的 advanced API，但比基础 runtime/adapters 更靠近内部执行协议；升级时宿主需要关注 changelog。
- `RuntimeServiceFactories`、`RuntimeAttachmentService`、`RuntimeMemoryService` 和 `RuntimeWebFetchService` 用于替换附件、memory、WebFetch 实现。浏览器宿主可以用这些接口接入自己的服务，但本库不会在浏览器入口内置 OPFS/IndexedDB/远程 workspace 实现。
- 未从 `./browser` / `./core` / `./node` 显式导出的源码文件都视为内部实现，不应直接 import。

### 可选 Node 能力依赖

核心运行时没有必需的第三方 runtime dependencies。以下 Node-only 能力依赖声明为 optional peer dependencies，并且只在功能启用或处理对应文件类型时加载：

- `webFetch.enabled=true`：需要安装 `lru-cache` 和 `turndown`。
- 附件文档文本提取：`.docx` 需要 `mammoth`，`.doc` 需要 `word-extractor`，`.pdf` 需要 `pdf-parse`。

本仓库把这些包放在 `devDependencies` 中用于测试和构建。只使用 `./core` 或 `./browser` 的浏览器宿主不需要安装这些 Node-only 可选依赖。

### 最小浏览器宿主骨架

浏览器环境不内置 OPFS、IndexedDB 或远程文件系统适配器。宿主必须实现自己的 `WorkspaceAdapter`，运行时只通过该协议读写文件和计划文件：

```ts
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
  type ModelAdapter,
  type PermissionAdapter,
  type WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser'

const workspace: WorkspaceAdapter = {
  cwd: () => '/workspace',
  async resolvePath(path, cwd = '/workspace') {
    return path.startsWith('/') ? path : `${cwd}/${path}`
  },
  async stat(path) {
    // 查询宿主的文件索引、OPFS、远程 workspace 或内存文件表。
    return { exists: false, isFile: false, isDirectory: false, size: 0 }
  },
  async readTextRange(path, options) {
    // 返回指定行范围，并带上 version/contentHash 更利于并发写入判断。
    throw new Error('Implement readTextRange in the host app.')
  },
  async readTextWithMetadata(path) {
    return { exists: false, content: '', encoding: 'utf8', lineEndings: 'LF' }
  },
  async writeTextAtomic(path, content, options) {
    // 只在宿主确认 expectedVersion/expectedContentHash 后提交。
    return { version: crypto.randomUUID() }
  },
  async listDir(path) {
    return []
  },
  async glob(pattern, options) {
    return []
  },
  async grep(pattern, options) {
    return []
  },
}

const model: ModelAdapter = yourBrowserModelAdapter
const permissions: PermissionAdapter = {
  async decide(request) {
    return request.toolName === 'Write'
      ? { behavior: 'ask', message: 'Confirm workspace change?' }
      : { behavior: 'allow' }
  },
}

const runtime = await createClaudeCodeAgentRuntime({
  adapters: {
    model,
    workspace,
    permissions,
    storage: createMemoryStorageAdapter(),
  },
})

const session = await runtime.createSession({
  cwd: workspace.cwd(),
  permissionMode: 'default',
})

for await (const event of session.send('/plan 先阅读代码并制定修改计划')) {
  if (event.type === 'permission_request') {
    // 对 ExitPlanMode，event.preview 会包含 { planFilePath, plan }。
    await session.resolvePermission(event.requestId, { behavior: 'allow' })
  }
}
```

`/plan` 使用的计划文件也会走同一个 `WorkspaceAdapter.writeTextAtomic`，默认路径为 `.agent-runtime/plans/<sessionId>.md`。测试夹具 [test/browserHarness.ts](D:/Code/agents/claude-lib/test/browserHarness.ts) 提供了一个完整的内存 workspace 示例，可作为浏览器宿主实现的参考。

## 最小聊天集成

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

## 运行基础 CLI 示例

该示例使用真实的 OpenAI 兼容 Chat Completions 流式接口，并将运行时事件打印到终端。

在项目根目录创建 `.env.local`：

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

# 可选诊断。将供应商流式摘要打印到 stderr。
# MODEL_DEBUG=1
# MODEL_DEBUG_RAW=1
```

然后运行：

```powershell
pnpm run example:basic -- --cwd C:\path\to\workspace
```

CLI 启动后，在聊天窗口输入创建项目的提示词。例如：

```text
请阅读 @"油料仓库管理系统软件需求说明书.docx"，并基于 Vue 3、Element Plus、Node.js 和 SQLite 创建项目。
```

这会让 Agent 先阅读引用的需求说明书，然后根据指定的前端、后端和数据库技术栈搭建并实现项目。

所选供应商由 `AI_PROVIDER` 决定。当 `AI_PROVIDER=centit` 时，示例会读取 `CENTIT_BASE_URL`、`CENTIT_API_KEY`，并按顺序从 `CENTIT_BLOCK_MODEL`、`CENTIT_PLANNER_MODEL`、`CENTIT_MODEL` 或 `CENTIT_MODELS` 的第一项中解析模型值。已有的 Shell 环境变量优先级高于 `.env.local`。

也可以通过命令行切换供应商或模型：

```powershell
pnpm run example:basic -- --provider qwen --model qwen3.6-plus
pnpm run example:basic -- --model qwen3.5-plus
pnpm run example:basic -- --max-turns 120
```

选择结果会保存到 `.agent-runtime.local.json`，该文件已被 git 忽略。后续运行会复用该供应商和模型，除非再次传入其他 `--provider` 或 `--model`。如果只想临时运行一次，可使用 `--no-save-selection`。

运行示例所在的目录只是运行时包目录。Agent 会在 `--cwd` 选定的工作区中读取和写入文件；如果省略 `--cwd`，则依次回退到 `AGENT_CWD` 和 `./agent-workspace`。默认的 `agent-workspace/` 目录已被 git 忽略。

示例默认将可恢复会话存储在 `./.agent-runtime/sessions` 下。再次运行 `pnpm run example:basic` 时，会恢复所选工作区的最新会话。如需显式控制，可使用以下参数：

```powershell
pnpm run example:basic -- --list-sessions
pnpm run example:basic -- --new-session
pnpm run example:basic -- --resume session_...
pnpm run example:basic -- --session-store C:\path\to\sessions
```

旧版 `OPENAI_*` 变量仍可作为回退配置：

```powershell
$env:OPENAI_BASE_URL="https://api.openai.com/v1"
$env:OPENAI_API_KEY="sk-..."
$env:OPENAI_MODEL="your-model"
$env:AGENT_CWD="C:\path\to\workspace"
pnpm run example:basic
```

`OPENAI_BASE_URL` 默认值为 `https://api.openai.com/v1`。必须提供供应商专用模型或 `OPENAI_MODEL`。对于不需要认证的本地供应商，可以省略 API key。

基础示例会在每次请求中发送模型输出 token 上限。如果未设置供应商专用值，则默认使用 `8192`。可通过 `<PROVIDER>_MAX_TOKENS`、`OPENAI_MAX_TOKENS` 或 `MODEL_MAX_TOKENS` 覆盖；如果你的 OpenAI 兼容供应商要求使用 `max_completion_tokens` 而不是 `max_tokens`，请设置 `MODEL_MAX_TOKENS_FIELD=max_completion_tokens`。

基础示例还默认将 Agent 循环上限提高到 `80` 轮，因为部分 OpenAI 兼容模型每次模型响应只会发出一个工具调用。对于大型文件生成任务，可通过 `--max-turns 120` 或 `AGENT_MAX_TURNS=120` 提高上限。

执行 `Edit` 和 `Write` 时，CLI 会打印结构化补丁预览并请求确认。输入 `a` / `all` / `always` 可允许当前变更以及本进程后续的所有权限请求。也可以使用 `pnpm run example:basic -- --allow-all` 启动示例，或设置 `AGENT_ALLOW_ALL=1`。这对应宿主集成的预期流程：先渲染 `permission_request.preview`，再调用 `session.resolvePermission(...)`。

如果助手表示将检查文件，但没有出现 `[tool]` 行，说明供应商没有返回 OpenAI `tool_calls`。请在 `.env.local` 中设置 `MODEL_DEBUG=1` 并重新运行示例；调试输出会为每个流式片段打印 `toolCallCount` 和 `finishReason`。真正的 Agent 循环需要支持 Chat Completions 函数调用的模型/供应商组合。

如果供应商以 `finish_reason=length` 结束响应，运行时不会再将其视为成功。它会追加一条 Claude Code 风格的恢复消息，并最多重试三次。如果模型仍无法完成，本轮会发出 `runtime_error`，最终 `result` 的 `isError=true`，日志也会标记为 `[log:error]`。

如果不想编写 PowerShell，可用以下命令查看最新的非空示例日志：

```powershell
pnpm run logs
pnpm run logs -- --text
pnpm run logs -- --raw --type model_input,model_output
pnpm run logs -- --file C:\path\to\basic-chat.jsonl
```

每个用户回合都会在 `turn_end` / `turn_error` 中记录 `durationMs`。CLI 会在最终的 `[log:complete]` 或 `[log:error]` 行打印该值，`pnpm run logs` 会将其显示为 `elapsed=...`。

## 面向聊天 UI 的流式事件

MVP 事件协议刻意设计为便于 UI 集成：

- `session_init`：会话元数据、可见工具、Agents 和 Skills。
- `assistant_text_delta`：追加到可见的助手消息气泡中。
- `thinking_delta`：当模型暴露推理内容时，渲染供应商提供的推理块。
- `tool_use_start`：显示一行工具调用。
- `tool_result`：完成该工具调用行。
- `permission_request`：暂停并等待宿主确认。
- `permission_resolved`：显示已选择的权限处理结果。
- `file_read`：显示文件读取元数据。
- `file_edit_preview`：在批准前显示 diff/patch 预览。
- `file_edit_applied`：将一次编辑标记为已提交。
- `file_write_applied`：将一次完整文件写入标记为已提交。
- `skill_start` / `skill_result`：显示 Skill 加载或分叉 Skill 的结果。
- `subagent_start` / `subagent_event` / `subagent_result`：显示委派 Agent 的进度。
- `runtime_error`：渲染可恢复的运行时错误。
- `result`：`send()` 调用的最终响应状态。

## 宿主适配器职责

### ModelAdapter

`createOpenAICompatibleModelAdapter` 面向 Chat Completions 流式接口：

- 将运行时工具转换为 `tools: [{ type: "function" }]`。
- 将 `delta.content` 作为 `assistant_text_delta` 流式输出。
- 将 `delta.tool_calls[*].function.arguments` 聚合为运行时工具调用。
- 当 `thinking.mode` 为 `provider-blocks` 时，仅针对 `reasoning_content`、`reasoning` 或 `thinking` 等明确的供应商字段发出 `thinking_delta`。

供应商/模型兼容规则位于 `src/adapters/modelProfiles`。创建适配器时传入 `provider`，运行时即可选择正确的 profile：

```ts
createOpenAICompatibleModelAdapter({
  provider: 'deepseek',
  baseURL,
  apiKey,
  model,
})
```

Profiles 集中处理请求和流式响应差异，例如 `stream_options`、`max_tokens` 字段名、推理字段名，以及是否必须重放先前的 `reasoning_content`。DeepSeek 会借此为工具调用历史重放助手的 `reasoning_content`；Qwen 则仅将推理内容用于显示，不会重放。

如果你的供应商返回不兼容的流式片段，请直接实现 `ModelAdapter` 并产出 `ModelStreamEvent`。

### WorkspaceAdapter

文件访问由宿主负责。内置 Node 适配器用于本地开发。生产宿主可以将其替换为沙箱、远程工作区、浏览器支持的文件系统或带权限控制的 API。

必需能力：

- `resolvePath`
- `stat`
- `readTextRange`
- `readTextWithMetadata`
- `writeTextAtomic`
- `listDir`
- `glob`
- `grep`

`Read(offset, limit)` 使用从 1 开始的行偏移，并按会话存储读取状态。会话状态不是全局状态。

### PermissionAdapter

写入类工具会在提交前调用权限通道。适配器可以立即允许/拒绝，也可以返回 `ask`。

当返回 `ask` 时，运行时会产出 `permission_request` 并等待：

```ts
await session.resolvePermission(requestId, { behavior: 'allow' })
await session.resolvePermission(requestId, { behavior: 'deny', message: 'No' })
```

高级宿主流程可以返回：

- `allow_with_modified_content`
- `allow_with_modified_edits`

这些结果供 `Edit` 和 `Write` 使用，用于提交宿主修改后的内容，而不是模型最初提出的内容。

## 计划模式

计划模式默认可在聊天中按需切换，行为接近 Claude Code 的 `/plan` 命令和 `EnterPlanMode` / `ExitPlanMode` 工具组合。宿主不需要在启动聊天时把会话固定成计划模式：

```ts
const runtime = await createClaudeCodeAgentRuntime({
  planMode: {
    // 默认 true；设为 false 会同时禁用 /plan 和计划工具
    enabled: true,
    // 默认是 <cwd>/.agent-runtime/plans
    plansDirectory: '.agent-runtime/plans',
  },
  adapters,
})

const session = await runtime.createSession({
  cwd: process.cwd(),
  permissionMode: 'default',
})
```

聊天中可直接输入：

- `/plan`：进入计划模式，不触发模型调用；下一条普通消息会继续计划。
- `/plan <你的需求>`：进入计划模式，并把 `<你的需求>` 作为本轮消息发送给模型。
- 已在计划模式时输入 `/plan`：显示当前会话计划文件内容。
- `/plan off` 或 `/exit-plan`：本地退出计划模式。

会话也仍可用 `permissionMode: 'plan'` 直接启动在计划模式。进入计划模式后，系统提示会要求模型只做只读探索，并且只能写当前会话的计划文件。计划文件路径稳定为 `<plansDirectory>/<sessionId>.md`。写入该计划文件不会触发普通 `Write` / `Edit` 审批；其他文件写入会被运行时拒绝。

`ExitPlanMode` 会发出 `permission_request`，其中 `preview` 包含：

```ts
{
  planFilePath: string,
  plan: string,
}
```

宿主 UI 应把该 preview 展示给用户。批准后运行时恢复到进入计划模式前的权限模式；拒绝后仍保持计划模式。默认计划目录位于 `.agent-runtime/plans`，本仓库已通过 `.gitignore` 忽略 `.agent-runtime/`。

### StorageAdapter

`StorageAdapter` 用于存储会话记录。内置的 `createLocalStorageAdapter({ rootDir })` 会写入 `index.json`，并为每个会话写入一个 JSON 文件。`writeTranscript` 会存储当前完整消息快照，因此恢复会话时不会重复旧消息。`listSessions({ cwd })` 和 `getLatestSession({ cwd })` 可帮助宿主构建会话选择器，或恢复最新的工作区会话。

## 文件编辑语义

`Edit` 保持 Claude Code 面向模型的契约：

- 输入为 `file_path`、`old_string`、`new_string`，以及可选的 `replace_all`。
- 它执行精确字符串替换，不是 unified diff 协议。
- 文件必须先被显式读取。
- 部分读取会作为会话文件状态被跟踪；提交前，工具会再次读取完整文件。
- 除非 `replace_all` 为 true，否则会拒绝过期文件、缺失的 `old_string` 以及有歧义的多处匹配。
- 它会发出结构化补丁预览，供 UI 展示。
- 权限批准后会再次检查文件是否过期。
- 通过 `WorkspaceAdapter.writeTextAtomic` 提交。

Diff 仅作为展示和审计产物，并不是发送给模型的编辑协议。

`Write` 会直接创建新文件。覆盖已有文件需要先执行 `Read`，并且同样要经过预览和权限确认。

## Agents 与 Skills

在 MVP 中，`Agent` 同步运行。它会创建一个子查询循环，拥有隔离的文件读取状态，并通过 `subagent_event` 流式输出子任务进度。

MVP 中暂不启用：

- 后台 Agents
- `TaskOutput`
- `TaskStop`
- worktree 隔离

项目 Agents 可从以下位置加载：

```text
.claude/agents/*.md
```

项目 Skills 可从以下位置加载：

```text
.claude/skills/*.md
.claude/skills/*/SKILL.md
```

两类 provider 都支持简单 frontmatter，可填写 `name`、`description`、`tools`、`model`、`context` 和 `agent` 等字段。

## MVP 边界

当前运行时不会暴露 Bash、PowerShell、MCP、Web、Git、hooks、后台 Agents 或 worktree 隔离，除非后续添加相应适配器和功能开关。不可用工具不会注册到模型可见的工具列表中。
