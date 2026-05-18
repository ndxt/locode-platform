# Codex App 实现提示词：将 Claude Code Agents 能力改造成可复用 TS Runtime Lib

> 将本 Markdown 直接作为 Codex App 的任务提示词使用。目标是让 Codex 在当前 Claude Code 源码工程中完成一次工程化改造：把原本面向 CLI/终端 UI 的 Claude Code Agents 能力，抽象成可被其他 TypeScript 工程调用的 Runtime Library。外部聊天窗口只需要向 Session 传入用户文本，Runtime 内部保留 Claude Code 原始 agents-loop、thinking、skills、sub-agent、工具调用、局部文件读取/修改等能力，并通过 stream events 返回给宿主应用显示。

---

## 0. 给 Codex 的角色与任务

你是一个资深 TypeScript/Node.js 架构工程师。请在当前仓库中完成 Claude Code Agents Runtime Library 的改造设计与实现。

当前仓库包含 Claude Code 源码。请优先复用已有核心逻辑，不要重写 agent loop。重点是把 CLI/UI 相关能力与核心 runtime 解耦，导出一个可以被其他 TS 工程接入的 lib。

请按本文档要求完成：

1. 新增 Runtime Library 导出入口。
2. 新增 Session API。
3. 保留原 Claude Code 的 agents-loop、thinking、skills、sub-agent、tool-use loop、context/memory/compact 能力。
4. 将文件系统、Shell、权限、模型调用、MCP、Web、Git、Storage、TaskManager、Hooks 等外部能力抽象为 adapters。
5. 保留并移植 Claude Code 的局部读取文件与局部修改文件语义：`Read(offset, limit)`、`Edit(old_string, new_string, replace_all)`、`Write`、`NotebookEdit`。
6. 将内部消息、模型流式输出、工具调用、权限请求、sub-agent 事件统一映射为宿主聊天窗口可消费的 stream events。
7. 处理多会话隔离，避免全局 `cwd`、全局 fs、全局 app state、全局 task registry 互相污染。
8. 不改变模型可见工具名和核心 schema，避免破坏 Claude Code 原始 prompt 与 agent/skill 行为。

不要只把某个 `AgentTool` 导出成函数。目标是完整的 runtime/session 抽象。

---

## 1. 现有源码中的关键入口与复用点

请重点阅读并复用以下文件。路径按当前仓库现有源码结构理解，若实际路径有细微差异，请以仓库实际文件为准。

### 1.1 SDK 类型入口

- `src/entrypoints/agentSdkTypes.ts`

该文件已经有 SDK 风格的类型导出，但核心函数是 stub。需要把真实 runtime 接进去，而不是继续保留空实现。

重点关注：

- `query()`
- `unstable_v2_createSession()`
- SDK message 类型
- session options 类型

改造方向：保留兼容出口，同时新增更清晰的 runtime API。

### 1.2 QueryEngine

- `src/QueryEngine.ts`

这是最适合作为 lib 内核的入口。

重要语义：

- 一个 `QueryEngine` 对应一个 conversation/session。
- 每次 `submitMessage()` 对应一轮用户输入。
- 消息历史、工具状态、上下文应该在 session 内保持。

需要复用：

- `submitMessage()`
- `interrupt()`
- `getMessages()`
- `QueryEngineConfig`
- `includePartialMessages`
- `thinkingConfig`
- `canUseTool`
- `getAppState` / `setAppState`
- `tools`
- `commands`
- `agents`
- `mcpClients`

### 1.3 Agent loop

- `src/query.ts`

这是 Claude Code 的核心 agents-loop。

需要保留的行为：

- 模型 streaming。
- tool_use 检测。
- tool execution。
- tool_result 回灌。
- 多轮循环直到没有工具调用或达到上限。
- thinking config。
- auto compact。
- memory attachment。
- skill discovery。
- MCP tool refresh。
- max turns / budget / fallback model。
- sub-agent 内部复用同一个 query loop。

不要重新实现一个简化 loop，应该让 Runtime Session 内部继续调用现有 `QueryEngine -> query()` 链路。

### 1.4 Tools 总入口

- `src/tools.ts`
- 各 `src/tools/**`

需要保留的工具名与模型可见 schema：

- `Read`
- `Write`
- `Edit`
- `NotebookEdit`
- `Bash`
- `Glob`
- `Grep`
- `Agent` / `Task`
- `TaskOutput`
- `TaskStop`
- `Skill`
- `TodoWrite`
- `AskUserQuestion`
- `WebFetch`
- `WebSearch`
- MCP resource / MCP tool 相关工具

不要把模型可见工具名改成 `readFile`、`patchFile`、`runCommand` 之类的新名字。

### 1.5 AgentTool / Sub-agent

重点文件：

- `src/tools/AgentTool/AgentTool.tsx`
- `src/tools/AgentTool/runAgent.ts`
- `src/tools/AgentTool/loadAgentsDir.ts`
- `src/tools/AgentTool/forkSubagent.ts`

需要保留：

- `subagent_type`
- `description`
- `prompt`
- `model`
- `run_in_background`
- `isolation`
- `cwd`
- sub-agent system prompt
- sub-agent tools
- sub-agent permission mode
- sub-agent transcript / sidechain
- background agent
- task output / task stop
- worktree isolation，可通过 GitAdapter 实现或 feature 开关关闭

需要改造：

- 将 React/terminal UI 部分与 core execution 拆开。
- `runAgent()` 增加事件透传能力，使宿主聊天窗口可以看到 sub-agent 的实时文本、thinking、tool-use、tool-result，而不只是最终结果。

### 1.6 SkillTool / Skills

重点文件：

- `src/tools/SkillTool/SkillTool.ts`
- `src/skills/loadSkillsDir.ts`

需要保留：

- inline skill
- fork skill
- `context: fork`
- skill frontmatter
- allowed tools
- model override
- effort override
- argument hint
- user-invocable / hidden
- MCP skill
- plugin/user/project/bundled skill 来源

需要改造：

- 从直接读取本地 `.claude/skills` 改成 `SkillProvider` adapter。
- 保留默认文件系统 provider。
- 允许宿主应用从数据库、配置中心、远端平台注入 skills。

### 1.7 局部读取与局部修改文件

重点文件：

- `src/tools/FileReadTool/FileReadTool.ts`
- `src/utils/readFileInRange.ts`
- `src/tools/FileEditTool/types.ts`
- `src/tools/FileEditTool/FileEditTool.ts`
- `src/tools/FileEditTool/utils.ts`
- `src/tools/FileWriteTool/**`
- `src/tools/NotebookEditTool/**`
- `src/utils/diff.ts`
- `src/utils/file.ts`
- `src/utils/fsOperations.ts`

需要保留 Claude Code 的原始语义：

- `Read` 通过 `offset + limit` 按行局部读取，不是 diff。
- `Edit` 通过 `old_string -> new_string` 精确字符串替换，不是模型直接输出 patch。
- diff 只用于 preview、权限确认、UI 展示、日志、结果结构化，不是编辑指令。
- 写入通常是生成完整 updated file 后 atomic write，不是直接 byte patch。
- `readFileState` 是 `Read/Edit/Write` 安全性的核心，必须迁移。

---

## 2. 目标对外使用形态

宿主 TS 工程应能这样使用：

```ts
import { createClaudeCodeAgentRuntime } from '@your-scope/claude-code-agent-runtime'

const runtime = await createClaudeCodeAgentRuntime({
  adapters: {
    model,
    workspace,
    permissions,
    shell,
    storage,
    tasks,
    agents,
    skills,
    mcp,
    web,
    git,
    hooks,
    telemetry,
  },
})

const session = await runtime.createSession({
  sessionId: 'chat-001',
  cwd: '/project/root',
})

for await (const event of session.send('帮我分析这个项目结构')) {
  renderToChatWindow(event)
}
```

外部聊天窗口每轮可以只传用户输入文本，但 Runtime 内部必须持有 session 状态，包括：

- cwd
- message history
- tool list
- agent list
- skill list
- MCP state
- permissions
- read file state
- task state
- storage/transcript
- abort controller
- app state
- compact/memory 状态

---

## 3. 总体改造原则

### 3.1 复用核心，不重写 loop

不要重新写一个简化版 agent loop。应复用：

```txt
Runtime
  -> Session
    -> QueryEngine
      -> query.ts agents-loop
        -> model streaming
        -> tool_use
        -> tool execution
        -> tool_result
        -> next model turn
```

### 3.2 保留模型可见协议

不要随意改：

- 工具名
- 工具描述
- input schema
- output schema
- agent frontmatter 字段
- skill frontmatter 字段
- `Read/Edit/Write/NotebookEdit` 的语义

### 3.3 外部依赖通过 adapter 注入

以下能力不要硬编码为本地 CLI 行为：

- 文件系统
- Shell
- 模型调用
- 权限确认
- Storage
- TaskManager
- Agent definitions
- Skill definitions
- MCP
- Web fetch/search
- Git/worktree
- Hooks
- Telemetry

### 3.4 多 session 必须隔离

源码中可能存在 process-global 状态，例如：

- `setCwd()` / `getCwd()`
- active fs
- session id
- app state
- task registry
- command queue
- event queue
- feature gate
- read file cache
- file history

改造时应尽量转为 per-session `RuntimeContainer`，或通过 `AsyncLocalStorage` / explicit context 注入。

### 3.5 UI 与 core 拆分

源码中不少工具混有 React/terminal rendering，例如 `AgentTool.tsx`。Lib 不应该依赖终端 UI。

拆分方向：

```txt
ToolCore.ts
ToolRenderer.tsx
```

Runtime library 只依赖 core。

### 3.6 Thinking 展示必须谨慎

Runtime 可以传递 provider 返回的 thinking/redacted thinking block，但不要自行伪造或暴露隐藏 chain-of-thought。

建议配置：

```txt
thinking.mode = 'none' | 'status' | 'provider-blocks'
```

默认可以是 `status` 或 `none`。

---

## 4. 推荐新增包结构

请新增或重组为以下结构。可以根据仓库现状微调，但职责边界要保持。

```txt
packages/
  claude-code-agent-runtime/
    package.json
    tsconfig.json
    src/
      index.ts

      runtime/
        createRuntime.ts
        ClaudeCodeRuntime.ts
        ClaudeCodeSession.ts
        RuntimeContainer.ts
        RuntimeAppState.ts
        RuntimeFeatureFlags.ts
        RuntimeEventBus.ts
        eventMapper.ts
        permissionChannel.ts
        messageNormalizer.ts
        errors.ts

      adapters/
        types.ts
        defaults.ts
        model.ts
        workspace.ts
        shell.ts
        permissions.ts
        storage.ts
        tasks.ts
        agents.ts
        skills.ts
        mcp.ts
        web.ts
        git.ts
        hooks.ts
        telemetry.ts

      tools/
        createToolPool.ts
        file/
          createReadTool.ts
          createEditTool.ts
          createWriteTool.ts
          createNotebookEditTool.ts
          fileState.ts
          diffTypes.ts
          fileEditSemantics.md
        shell/
          createBashTool.ts
          createPowerShellTool.ts
        agent/
          createAgentTool.ts
          runAgentRuntime.ts
          subagentEvents.ts
        skill/
          createSkillTool.ts
          skillProviderBridge.ts
        web/
          createWebFetchTool.ts
          createWebSearchTool.ts
        mcp/
          createMcpTools.ts
        todo/
          createTodoWriteTool.ts

      providers/
        fileSystemAgentProvider.ts
        fileSystemSkillProvider.ts
        defaultCommandsProvider.ts

      protocol/
        events.ts
        messages.ts
        permissions.ts
        sessions.ts
        tools.ts
        agents.ts
        skills.ts

      utils/
        path.ts
        hashing.ts
        tokenBudget.ts
        safeJson.ts
        lineNumbers.ts
        abort.ts
```

可选拆包：

```txt
packages/
  claude-code-agent-core/
  claude-code-agent-runtime/
  claude-code-agent-tools/
  claude-code-agent-adapters-node/
  claude-code-agent-ui-protocol/
```

如果当前工程不适合 monorepo，可以先只新增一个 `src/runtime-lib/**` 或 `src/lib/**`，但要保持相同的职责边界。

---

## 5. 对外 Runtime API 类型定义

以下是目标类型边界。请在实现中按仓库已有类型适当对齐，但不要删除这些能力点。

### 5.1 Runtime

```ts
export interface ClaudeCodeAgentRuntime {
  createSession(options: CreateSessionOptions): Promise<ClaudeCodeAgentSession>
  listAgents?(cwd?: string): Promise<AgentDefinitionView[]>
  listSkills?(cwd?: string): Promise<SkillDefinitionView[]>
  resolvePermission?(requestId: string, decision: PermissionDecision): Promise<void>
  dispose?(): Promise<void>
}
```

### 5.2 创建 Runtime

```ts
export interface CreateRuntimeOptions {
  adapters: RuntimeAdapters
  features?: RuntimeFeatureFlagsInput
  thinking?: ThinkingRuntimeOptions
  maxTurns?: number
  includePartialMessages?: boolean
  defaultModel?: string
  permissionMode?: PermissionMode
}
```

### 5.3 Session

```ts
export interface ClaudeCodeAgentSession {
  id: string
  send(input: string | UserInput): AsyncIterable<AgentStreamEvent>
  interrupt(reason?: string): void
  getMessages(): Promise<RuntimeMessage[]>
  dispose(): Promise<void>
}
```

### 5.4 用户输入

```ts
export type UserInput =
  | string
  | {
      text: string
      attachments?: RuntimeAttachment[]
      metadata?: Record<string, unknown>
    }

export interface RuntimeAttachment {
  type: 'image' | 'file' | 'document'
  name?: string
  mimeType?: string
  data?: Uint8Array
  uri?: string
}
```

### 5.5 创建 Session

```ts
export interface CreateSessionOptions {
  sessionId?: string
  cwd: string
  maxTurns?: number
  model?: string
  permissionMode?: PermissionMode
  metadata?: Record<string, unknown>
  resume?: boolean
}
```

---

## 6. Stream Event 协议

需要将 Claude Code 内部 SDK message / assistant message / tool event / sub-agent event 映射成宿主聊天窗口可消费的事件。

必须打开：

```txt
QueryEngineConfig.includePartialMessages = true
```

目标事件类型：

```ts
export type AgentStreamEvent =
  | SessionInitEvent
  | AssistantTextDeltaEvent
  | AssistantMessageEvent
  | ThinkingDeltaEvent
  | ToolUseStartEvent
  | ToolProgressEvent
  | ToolResultEvent
  | ToolPreviewEvent
  | PermissionRequestEvent
  | PermissionResolvedEvent
  | FileReadEvent
  | FileEditPreviewEvent
  | FileEditAppliedEvent
  | FileWriteAppliedEvent
  | SkillStartEvent
  | SkillResultEvent
  | SubagentStartEvent
  | SubagentEvent
  | SubagentResultEvent
  | TaskUpdateEvent
  | CompactBoundaryEvent
  | RuntimeErrorEvent
  | FinalResultEvent
```

核心事件字段：

```ts
export interface SessionInitEvent {
  type: 'session_init'
  sessionId: string
  model?: string
  tools: string[]
  agents: AgentDefinitionView[]
  skills: SkillDefinitionView[]
  permissionMode: PermissionMode
}

export interface AssistantTextDeltaEvent {
  type: 'assistant_text_delta'
  messageId: string
  text: string
  agentId?: string
  parentToolUseId?: string
}

export interface AssistantMessageEvent {
  type: 'assistant_message'
  messageId: string
  text: string
  content: unknown[]
  agentId?: string
}

export interface ThinkingDeltaEvent {
  type: 'thinking_delta'
  messageId: string
  text?: string
  redacted?: boolean
  agentId?: string
}

export interface ToolUseStartEvent {
  type: 'tool_use_start'
  toolUseId: string
  toolName: string
  input: unknown
  agentId?: string
}

export interface ToolProgressEvent {
  type: 'tool_progress'
  toolUseId: string
  toolName?: string
  progress: unknown
  agentId?: string
}

export interface ToolResultEvent {
  type: 'tool_result'
  toolUseId: string
  toolName?: string
  result: unknown
  isError?: boolean
  agentId?: string
}

export interface ToolPreviewEvent {
  type: 'tool_preview'
  toolUseId: string
  toolName: string
  preview: unknown
  agentId?: string
}

export interface PermissionRequestEvent {
  type: 'permission_request'
  requestId: string
  toolUseId?: string
  toolName: string
  input: unknown
  message: string
  preview?: unknown
  suggestions?: PermissionSuggestion[]
  agentId?: string
}

export interface PermissionResolvedEvent {
  type: 'permission_resolved'
  requestId: string
  decision: PermissionDecision
}

export interface SkillStartEvent {
  type: 'skill_start'
  skill: string
  args?: string
  agentId?: string
}

export interface SkillResultEvent {
  type: 'skill_result'
  skill: string
  result: unknown
  isError?: boolean
  agentId?: string
}

export interface SubagentStartEvent {
  type: 'subagent_start'
  agentId: string
  agentType: string
  description: string
  async: boolean
  parentToolUseId?: string
}

export interface SubagentEvent {
  type: 'subagent_event'
  agentId: string
  event: AgentStreamEvent
}

export interface SubagentResultEvent {
  type: 'subagent_result'
  agentId: string
  result: unknown
  isError?: boolean
}

export interface TaskUpdateEvent {
  type: 'task_update'
  taskId: string
  status: 'running' | 'completed' | 'failed' | 'killed'
  summary?: string
  outputFile?: string
}

export interface CompactBoundaryEvent {
  type: 'compact_boundary'
  metadata: unknown
}

export interface RuntimeErrorEvent {
  type: 'runtime_error'
  message: string
  code?: string
  error?: unknown
  agentId?: string
}

export interface FinalResultEvent {
  type: 'result'
  sessionId: string
  text: string
  isError: boolean
  stopReason?: string | null
  usage?: unknown
  costUsd?: number
  errors?: string[]
}
```

---

## 7. Runtime Adapters 类型定义

### 7.1 RuntimeAdapters

```ts
export interface RuntimeAdapters {
  model: ModelAdapter
  workspace: WorkspaceAdapter
  permissions: PermissionAdapter
  shell?: ShellAdapter
  storage?: StorageAdapter
  tasks?: TaskManagerAdapter
  agents?: AgentDefinitionProvider
  skills?: SkillProvider
  mcp?: McpAdapter
  web?: WebAdapter
  git?: GitAdapter
  hooks?: HookAdapter
  telemetry?: TelemetryAdapter
}
```

---

## 8. ModelAdapter

模型调用必须支持 Claude Code 的 tool-use loop。

```ts
export interface ModelAdapter {
  stream(request: ModelRequest): AsyncIterable<ModelStreamEvent>
  countTokens?(request: TokenCountRequest): Promise<number>
}

export interface ModelRequest {
  model?: string
  system: unknown
  messages: RuntimeMessage[]
  tools: RuntimeToolSchema[]
  thinking?: ThinkingRuntimeOptions
  signal?: AbortSignal
  metadata?: Record<string, unknown>
}

export type ModelStreamEvent =
  | { type: 'message_start'; messageId: string; raw?: unknown }
  | { type: 'content_block_start'; block: unknown; raw?: unknown }
  | { type: 'text_delta'; text: string; raw?: unknown }
  | { type: 'thinking_delta'; text?: string; redacted?: boolean; raw?: unknown }
  | { type: 'tool_use_delta'; toolUseId: string; name: string; inputDelta: unknown; raw?: unknown }
  | { type: 'content_block_stop'; raw?: unknown }
  | { type: 'message_stop'; stopReason?: string | null; usage?: unknown; raw?: unknown }
  | { type: 'error'; error: unknown }
```

实现要求：

- 如果继续使用 Anthropic API，可包装现有 `queryModelWithStreaming()`。
- 如果接其他模型，必须保证 tool_use/tool_result 协议兼容。
- 支持 abort signal。
- 支持 usage、stop reason、fallback model。
- 支持 thinking config，但不要暴露隐藏推理。

---

## 9. WorkspaceAdapter：文件系统与局部读写能力

这是必须重点实现的 adapter。

### 9.1 基础类型

```ts
export interface FileStat {
  exists: boolean
  isFile: boolean
  isDirectory: boolean
  size: number
  mtimeMs: number
  mode?: number
}

export interface WorkspaceTextRange {
  content: string
  startLine: number
  numLines: number
  totalLines: number
  totalBytes: number
  readBytes: number
  mtimeMs: number
}

export interface WorkspaceTextFile {
  exists: boolean
  content: string
  encoding: BufferEncoding
  lineEndings: 'LF' | 'CRLF'
  mtimeMs: number
  mode?: number
  contentHash?: string
}
```

### 9.2 WorkspaceAdapter

```ts
export interface WorkspaceAdapter {
  cwd(): string

  resolvePath(path: string, cwd?: string): Promise<string>

  stat(path: string): Promise<FileStat>

  readTextRange(
    path: string,
    options: {
      offsetLine?: number
      limitLines?: number
      maxBytes?: number
      signal?: AbortSignal
    },
  ): Promise<WorkspaceTextRange>

  readTextWithMetadata(path: string): Promise<WorkspaceTextFile>

  writeTextAtomic(
    path: string,
    content: string,
    options: {
      encoding?: BufferEncoding
      lineEndings?: 'LF' | 'CRLF'
      preserveMode?: boolean
      expectedMtimeMs?: number
      expectedContentHash?: string
      createDirs?: boolean
    },
  ): Promise<{ mtimeMs: number; contentHash?: string }>

  listDir(path: string, options?: ListOptions): Promise<DirEntry[]>

  glob(pattern: string, options?: GlobOptions): Promise<string[]>

  grep(pattern: string, options?: GrepOptions): Promise<GrepMatch[]>

  deleteFile?(path: string): Promise<void>

  readNotebook?(path: string): Promise<NotebookDocument>

  writeNotebook?(path: string, doc: NotebookDocument): Promise<void>
}
```

### 9.3 readFileState

必须为每个 Session 维护独立的 read file state。

```ts
export interface ReadFileStateEntry {
  content: string
  timestamp: number
  offset?: number
  limit?: number
  isPartialView?: boolean
  contentHash?: string
  etag?: string
}

export interface FileStateCache {
  get(path: string): ReadFileStateEntry | undefined
  set(path: string, state: ReadFileStateEntry): void
  delete(path: string): void
  clear(): void
}
```

重要语义：

- `Read` 成功后写入 `readFileState`。
- `Edit` / `Write` 修改已有文件前必须确认文件之前被显式读取过。
- 如果文件在读取后被外部修改，必须要求重新读取。
- 远程 workspace 建议额外使用 `contentHash` 或 `etag`，不要只依赖 `mtimeMs`。
- `isPartialView` 代表自动注入的非真实完整视图，不能直接作为写入依据。
- 显式 `Read(offset, limit)` 不等于 `isPartialView`，允许随后 `Edit`，因为 `Edit` 会在完整文件中检查 `old_string` 唯一性。

---

## 10. Claude Code 文件编辑语义，必须保留

### 10.1 Read 不是 diff

`Read` 工具通过 `offset + limit` 按行局部读取。

对外工具 schema 保持：

```ts
export interface ReadToolInput {
  file_path: string
  offset?: number
  limit?: number
  pages?: string
}
```

语义：

- `offset` 是 1-based 行号。
- 内部读取时可转为 0-based。
- 小文件可整文件读取后切行。
- 大文件必须支持 streaming/range，避免一次性读爆内存。
- 返回给模型时必须带行号。
- 行号只用于模型定位，不能被带入 `Edit.old_string`。
- 成功读取后更新 `readFileState`。

### 10.2 Edit 不是直接 apply diff

`Edit` 工具模型可见 schema 保持：

```ts
export interface EditToolInput {
  file_path: string
  old_string: string
  new_string: string
  replace_all?: boolean
}
```

核心语义：

```txt
Read file first
  -> Edit(old_string, new_string, replace_all)
  -> reload current full file
  -> stale check
  -> find actual old string
  -> uniqueness check unless replace_all=true
  -> preserve quote style / newline semantics
  -> exact string replacement
  -> generate structured diff for preview/result
  -> permission confirmation
  -> re-check before commit if user confirmation took time
  -> atomic full-file write
  -> update readFileState
```

diff 只用于：

- UI preview
- permission request
- tool result
- line change stats
- IDE review
- logs/transcript

diff 不是模型输入指令，不要把模型工具改成 `ApplyPatch`。

### 10.3 Write

`Write` 是完整覆盖文件，不是局部编辑。

```ts
export interface WriteToolInput {
  file_path: string
  content: string
}
```

语义：

- 创建新文件可以直接写。
- 覆盖已有文件前必须确认已 Read。
- 修改已有文件优先鼓励模型使用 `Edit`。
- 写入也要生成 structured patch 供 UI/权限/结果使用。
- 使用 atomic write。
- 更新 `readFileState`。

### 10.4 NotebookEdit

`.ipynb` 不应使用普通 `Edit` 直接改 JSON，应该使用 `NotebookEdit`。

```ts
export interface NotebookEditToolInput {
  notebook_path: string
  cell_id?: string
  new_source?: string
  cell_type?: 'code' | 'markdown'
  edit_mode?: 'replace' | 'insert' | 'delete'
}
```

语义：

- 读取 notebook JSON。
- 校验 readFileState。
- 定位 cell。
- 替换/插入/删除 cell。
- code cell 修改后清理 outputs。
- 写回 JSON。
- 更新 readFileState。

### 10.5 DiffAdapter

```ts
export interface StructuredPatchHunk {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  lines: string[]
}

export interface DiffAdapter {
  structuredPatch(options: {
    filePath: string
    oldContent: string
    newContent: string
    singleHunk?: boolean
  }): StructuredPatchHunk[]

  editsFromPatch?(patch: StructuredPatchHunk[]): FileEdit[]
}

export interface FileEdit {
  old_string: string
  new_string: string
  replace_all?: boolean
}
```

可以复用源码中的 `src/utils/diff.ts` 与 `FileEditTool/utils.ts`。

### 10.6 文件工具 stream events

```ts
export interface FileReadEvent {
  type: 'file_read'
  toolUseId: string
  filePath: string
  startLine: number
  numLines: number
  totalLines: number
  truncated?: boolean
}

export interface FileEditPreviewEvent {
  type: 'file_edit_preview'
  toolUseId: string
  filePath: string
  oldString: string
  newString: string
  replaceAll: boolean
  structuredPatch: StructuredPatchHunk[]
}

export interface FileEditAppliedEvent {
  type: 'file_edit_applied'
  toolUseId: string
  filePath: string
  structuredPatch: StructuredPatchHunk[]
  userModified: boolean
}

export interface FileWriteAppliedEvent {
  type: 'file_write_applied'
  toolUseId: string
  filePath: string
  mode: 'create' | 'update'
  structuredPatch: StructuredPatchHunk[]
}
```

权限确认时需要把 diff preview 放入 `PermissionRequestEvent.preview`。

---

## 11. ShellAdapter

`Bash`/`PowerShell` 不能默认在宿主服务器无权限执行。

```ts
export interface ShellAdapter {
  exec(
    command: string,
    options: {
      cwd: string
      env?: Record<string, string>
      timeoutMs?: number
      signal?: AbortSignal
      sandbox?: SandboxPolicy
      onStdout?: (chunk: string) => void
      onStderr?: (chunk: string) => void
    },
  ): Promise<ShellResult>

  spawnBackground?(
    command: string,
    options: {
      cwd: string
      env?: Record<string, string>
      signal?: AbortSignal
      onStdout?: (chunk: string) => void
      onStderr?: (chunk: string) => void
    },
  ): Promise<BackgroundProcessHandle>
}
```

安全要求：

- cwd jail
- timeout
- max output
- env whitelist
- sandbox
- kill/interrupt
- 权限确认
- 可配置禁止网络
- 可配置命令白名单/黑名单

---

## 12. PermissionAdapter 与双向权限协议

写文件、执行命令、联网、MCP 工具等都可能需要权限确认。

```ts
export interface PermissionAdapter {
  decide(request: ToolPermissionRequest): Promise<PermissionDecision>
}

export interface ToolPermissionRequest {
  requestId: string
  sessionId: string
  toolUseId?: string
  toolName: string
  input: unknown
  message: string
  preview?: unknown
  agentId?: string
}

export type PermissionDecision =
  | { behavior: 'allow'; updatedInput?: unknown; userModified?: boolean }
  | { behavior: 'deny'; message?: string }
  | { behavior: 'ask'; message: string; suggestions?: PermissionSuggestion[] }
  | {
      behavior: 'allow_with_modified_content'
      filePath: string
      oldContent: string
      newContent: string
    }
  | {
      behavior: 'allow_with_modified_edits'
      edits: FileEdit[]
    }
```

实现要求：

- 如果宿主 UI 只消费 stream，则权限请求需要作为 `permission_request` event 发出去。
- Runtime 需要提供 `resolvePermission(requestId, decision)` 或 Session 层等价 API。
- 如果 adapter 内部自动决策，也可以直接 resolve。
- 文件编辑 preview 后，用户确认前后可能文件已变化，因此 commit 前必须重新 stale check。

---

## 13. StorageAdapter

```ts
export interface StorageAdapter {
  appendTranscript(sessionId: string, messages: RuntimeMessage[]): Promise<void>
  readTranscript(sessionId: string): Promise<RuntimeMessage[]>

  appendSidechainTranscript(
    agentId: string,
    messages: RuntimeMessage[],
    parentUuid?: string | null,
  ): Promise<void>

  readSidechainTranscript(agentId: string): Promise<RuntimeMessage[]>

  writeAgentMetadata(agentId: string, metadata: AgentMetadata): Promise<void>
  readAgentMetadata(agentId: string): Promise<AgentMetadata | undefined>

  writeTaskOutput(taskId: string, output: string): Promise<void>
  readTaskOutput(taskId: string): Promise<string | undefined>

  writeLargeToolResult?(key: string, content: string): Promise<string>
  readLargeToolResult?(uri: string): Promise<string>
}
```

没有 Storage 时可以提供内存默认实现，但要明确限制：

- 不能 resume。
- background agent 输出不持久。
- sub-agent transcript 不持久。
- large tool result 无法落盘。
- compact/replay 能力较弱。

---

## 14. TaskManagerAdapter

background agent 不是普通 Promise，必须可查询、可停止、可持久化输出。

```ts
export interface TaskManagerAdapter {
  createTask(task: CreateAgentTask): Promise<AgentTaskHandle>
  updateTask(taskId: string, update: AgentTaskUpdate): Promise<void>
  completeTask(taskId: string, result: AgentTaskResult): Promise<void>
  failTask(taskId: string, error: string): Promise<void>
  killTask(taskId: string): Promise<void>
  getTask(taskId: string): Promise<AgentTask | undefined>
  listTasks(sessionId: string): Promise<AgentTask[]>
}
```

必须支持：

- `run_in_background`
- `TaskOutput`
- `TaskStop`
- task status stream
- output storage
- sub-agent sidechain transcript

如果第一版不实现，可用 feature flag 关闭 background agents，但不要假装完整支持。

---

## 15. AgentDefinitionProvider

```ts
export interface AgentDefinitionProvider {
  listAgents(context: {
    cwd: string
    workspace: WorkspaceAdapter
  }): Promise<AgentDefinition[]>
}
```

```ts
export interface AgentDefinition {
  name: string
  description: string
  prompt: string
  tools?: string[]
  disallowedTools?: string[]
  model?: string | 'inherit'
  permissionMode?: PermissionMode
  mcpServers?: string[]
  skills?: string[]
  maxTurns?: number
  background?: boolean
  isolation?: 'none' | 'worktree'
  source?: 'project' | 'user' | 'plugin' | 'managed' | 'built-in' | string
  metadata?: Record<string, unknown>
}

export interface AgentDefinitionView {
  name: string
  description: string
  source?: string
  tools?: string[]
}
```

实现要求：

- 保留文件系统 `.claude/agents/*.md` 加载能力。
- 支持用户/项目/plugin/built-in/managed 来源。
- 支持宿主低代码平台从 DB/配置中心注入 agents。
- 不破坏 `AgentTool` 对 `subagent_type` 的解析。

---

## 16. SkillProvider

```ts
export interface SkillProvider {
  listSkills(context: {
    cwd: string
    workspace: WorkspaceAdapter
  }): Promise<SkillDefinition[]>

  loadSkill(
    name: string,
    context: {
      cwd: string
      args?: string
      workspace: WorkspaceAdapter
    },
  ): Promise<LoadedSkill | undefined>
}
```

```ts
export interface SkillDefinition {
  name: string
  description: string
  allowedTools?: string[]
  argumentHint?: string
  whenToUse?: string
  model?: string
  context?: 'inline' | 'fork'
  agent?: string
  effort?: 'low' | 'medium' | 'high'
  disableModelInvocation?: boolean
  hidden?: boolean
  userInvocable?: boolean
  source?: string
  metadata?: Record<string, unknown>
}

export interface LoadedSkill extends SkillDefinition {
  content: string
  files?: Array<{ path: string; content?: string; uri?: string }>
}

export interface SkillDefinitionView {
  name: string
  description: string
  source?: string
  userInvocable?: boolean
}
```

必须保留：

- inline skill
- `context: fork`
- fork skill 通过 sub-agent 执行
- allowed tools
- model override
- effort override
- MCP skills
- slash command skill

---

## 17. MCPAdapter

```ts
export interface McpAdapter {
  listClients(): Promise<McpClientInfo[]>

  listTools(): Promise<RuntimeTool[]>

  callTool(
    serverName: string,
    toolName: string,
    input: unknown,
    options: { signal?: AbortSignal },
  ): Promise<McpToolResult>

  listResources?(): Promise<McpResource[]>
  readResource?(uri: string): Promise<McpResourceContent>

  listPrompts?(): Promise<McpPrompt[]>
  getPrompt?(name: string, args?: unknown): Promise<McpPromptResult>

  handleElicitation?(
    serverName: string,
    request: McpElicitationRequest,
  ): Promise<McpElicitationResult>
}
```

实现要求：

- MCP tools 映射为 Claude Code tools。
- MCP resources 支持 list/read。
- MCP skills 支持注入到 SkillProvider。
- MCP elicitation 需要映射到权限/用户交互事件。

---

## 18. WebAdapter

```ts
export interface WebAdapter {
  fetch(url: string, options?: WebFetchOptions): Promise<WebFetchResult>
  search(query: string, options?: WebSearchOptions): Promise<WebSearchResult[]>
}
```

如果宿主环境不允许联网，需要从工具列表中移除 `WebFetch` / `WebSearch`，不要暴露不可用工具给模型。

---

## 19. GitAdapter / WorktreeAdapter

```ts
export interface GitAdapter {
  getRoot(cwd: string): Promise<string | undefined>
  status(cwd: string): Promise<string>
  diff(cwd: string, options?: GitDiffOptions): Promise<string>

  createWorktree(options: {
    gitRoot: string
    baseRef?: string
    branchName?: string
  }): Promise<WorktreeInfo>

  hasWorktreeChanges(worktreePath: string, headCommit?: string): Promise<boolean>
  removeWorktree(worktreePath: string, branchName?: string): Promise<void>
}
```

如果不实现，应通过 feature flag 关闭：

```txt
features.worktreeIsolation = false
```

---

## 20. HookAdapter 与 TelemetryAdapter

```ts
export interface HookAdapter {
  runHook(
    event: HookEventName,
    payload: unknown,
    context: RuntimeHookContext,
  ): Promise<HookResult[]>
}
```

```ts
export interface TelemetryAdapter {
  event(name: string, data?: Record<string, unknown>): void
  error(error: unknown, data?: Record<string, unknown>): void
  debug(message: string, data?: Record<string, unknown>): void
}
```

Telemetry 默认实现应为 no-op，避免泄露 prompt、文件路径、工具输入、用户代码。

---

## 21. RuntimeContainer 与多会话隔离

新增 per-session container。

```ts
export interface RuntimeContainer {
  sessionId: string
  cwd: string
  adapters: RuntimeAdapters
  appState: RuntimeAppStateStore
  featureFlags: RuntimeFeatureFlags
  eventBus: RuntimeEventBus
  permissionChannel: PermissionChannel
  fileState: FileStateCache
  abortController: AbortController
  metadata?: Record<string, unknown>
  dispose?(): Promise<void>
}
```

实现要求：

- 每个 session 一个 `RuntimeContainer`。
- 不允许不同 session 共用 mutable app state。
- 不允许全局 cwd 污染。
- 不允许全局 fs adapter 污染。
- 不允许 background task 跨 session 可见。
- sub-agent 需要继承或隔离父 session 的 context，按 Claude Code 原语实现。

可选实现方式：

- explicit dependency injection：所有工具通过 `ToolUseContext` 拿 container。
- `AsyncLocalStorage<RuntimeContainer>`：用于兼容现有全局调用。
- 二者结合：优先 explicit context，少量 legacy 代码用 AsyncLocalStorage bridge。

---

## 22. Feature gates 与 `bun:bundle`

源码中可能存在：

```ts
import { feature } from 'bun:bundle'
```

普通 TS/Node 工程无法直接解析。需要处理：

### 方案 A：构建 alias

将：

```txt
bun:bundle
```

alias 到：

```txt
runtime/RuntimeFeatureFlags.ts
```

### 方案 B：静态裁剪

关闭缺失/内部实验功能，例如：

```txt
KAIROS
BRIDGE_MODE
DAEMON
COORDINATOR_MODE
未包含的内部 managed feature
```

保留 agents runtime 必需功能，例如：

```txt
AgentTool
SkillTool
FORK_SUBAGENT
BUILTIN_EXPLORE_PLAN_AGENTS
Read/Edit/Write/NotebookEdit
TaskOutput/TaskStop
```

---

## 23. 工具池实现方式

新增：

```txt
src/runtime/tools/createToolPool.ts
```

目标：根据 adapters 和 feature flags 生成工具列表。

工具暴露原则：

- 可用才暴露。
- 工具名保持 Claude Code 原名。
- schema 保持原样或尽量兼容。
- 调用实现改为 adapter。

建议最小工具池：

```txt
Read
Write
Edit
NotebookEdit
Glob
Grep
Bash
TodoWrite
Agent
TaskOutput
TaskStop
Skill
AskUserQuestion
```

可选工具：

```txt
WebFetch
WebSearch
MCP tools/resources
PowerShell
ToolSearch
```

实现路线：

1. 第一阶段可包装现有工具，替换底层 fs/shell/model/permission 依赖。
2. 如果现有工具 UI/全局状态耦合过深，则新建同名 wrapper tools，复用原 schema、description、prompt、validation、result mapping。
3. 保证模型看到的工具协议不变。

---

## 24. Sub-agent stream 增强

原始 `runAgent()` 可能主要把 sub-agent 最终 recordable messages 回传给父 agent，并过滤部分 stream event。

需要新增事件透传能力：

```ts
export interface RunAgentRuntimeOptions {
  parentSessionId: string
  agentId: string
  agentType: string
  prompt: string
  cwd: string
  model?: string
  maxTurns?: number
  runInBackground?: boolean
  isolation?: 'none' | 'worktree'
  onRuntimeEvent?: (event: AgentStreamEvent) => void
}
```

实现要求：

- sub-agent 启动时发 `subagent_start`。
- sub-agent 内部 assistant text delta 发 `subagent_event`。
- sub-agent 内部 thinking 发 `subagent_event`。
- sub-agent 内部 tool-use/tool-result 发 `subagent_event`。
- 完成时发 `subagent_result`。
- background agent 则通过 `TaskManagerAdapter` 管理，并发 `task_update`。

---

## 25. Skill 改造实现方式

保留 `SkillTool` 原始行为，但替换 skill 来源。

实现路线：

1. 新增 `SkillProvider` adapter。
2. 将 `loadSkillsDir.ts` 的文件系统读取逻辑封装成 `fileSystemSkillProvider`。
3. `SkillTool` 通过 provider 获取 skill。
4. inline skill 修改当前 loop context。
5. `context: fork` skill 通过 sub-agent runtime 执行。
6. allowed tools/model/effort/argument-hint 保留。
7. MCP skills 通过 McpAdapter 注入或桥接。

---

## 26. Agent definitions 改造实现方式

实现路线：

1. 新增 `AgentDefinitionProvider`。
2. 将 `.claude/agents/*.md` 读取逻辑封装成默认 provider。
3. 允许宿主应用注入 DB/配置中心定义。
4. `AgentTool` 查询 provider 结果。
5. 保留 `tools`、`disallowedTools`、`model`、`permissionMode`、`mcpServers`、`skills`、`maxTurns`、`background`、`isolation` 等 frontmatter。

---

## 27. QueryEngine 封装实现方式

新增 `ClaudeCodeSession`，内部持有 `QueryEngine`。

实现要求：

- 创建 Session 时构造 per-session `RuntimeContainer`。
- 创建 per-session `RuntimeAppStateStore`。
- 创建 per-session `FileStateCache`。
- 创建 per-session `PermissionChannel`。
- 构造 tool pool。
- 加载 agents。
- 加载 skills/commands。
- 注入 MCP clients。
- 注入 `canUseTool`。
- 设置 `includePartialMessages = true`。
- 每次 `send(input)` 调用 `engine.submitMessage(prompt)`。
- 遍历内部 messages 并通过 `eventMapper` 转成 `AgentStreamEvent`。
- `interrupt()` 调用 engine abort/interrupt。
- `dispose()` 清理 session、task、background process、adapter resources。

---

## 28. AppState 实现方式

新增 per-session app state store。

```ts
export interface RuntimeAppStateStore {
  get(): unknown
  set(updater: unknown): void
}
```

需要覆盖 Claude Code 原始 app state 中与以下相关的字段：

- tool permission context
- MCP state
- todos
- agent tasks
- agent name registry
- effort value
- fast mode
- file history
- attribution
- command state
- queued commands
- UI interaction state，如果 core 需要

不要多个 session 共用同一个 object。

---

## 29. 权限与文件编辑 preview 流程

写操作和 shell 操作需要 preview + permission。

### 29.1 Edit 推荐流程

```txt
model emits Edit tool_use
  -> validate input
  -> reload file
  -> stale check
  -> calculate proposed replacement
  -> generate structuredPatch
  -> emit file_edit_preview
  -> permission request with preview
  -> wait decision
  -> if allow: reload file again
  -> stale check again
  -> apply exact replacement
  -> atomic write
  -> update readFileState
  -> emit file_edit_applied
  -> return tool_result
```

### 29.2 Write 推荐流程

```txt
model emits Write tool_use
  -> if existing file, require prior Read
  -> generate structuredPatch
  -> emit file write preview / permission request
  -> wait decision
  -> stale check if existing
  -> atomic write
  -> update readFileState
  -> emit file_write_applied
  -> return tool_result
```

### 29.3 用户修改 diff 后确认

支持：

```txt
allow_with_modified_content
allow_with_modified_edits
```

用于 IDE 或聊天窗口让用户编辑 Claude proposed change 后再应用。

---

## 30. 局部读取/修改迁移验收点

必须通过以下行为验收：

1. `Read(file, offset=100, limit=50)` 只返回目标范围，并带行号。
2. `Edit` 不能在未读取文件前修改已有文件。
3. `Edit` 的 `old_string` 不允许和 `new_string` 完全一致。
4. `Edit` 必须在当前完整文件中查找 `old_string`。
5. 多处匹配且 `replace_all` 非 true 时必须拒绝。
6. `replace_all=true` 时允许多处替换。
7. 文件自上次 Read 后变化时必须拒绝或要求重新 Read。
8. 生成的 diff 只用于 UI/权限/结果，不作为模型编辑指令。
9. 写入保持编码和行尾风格。
10. 写入使用 atomic write。
11. 写入后更新 `readFileState`。
12. `.ipynb` 使用 `NotebookEdit`，普通 `Edit` 应提示不适用。
13. permission preview 后 commit 前再次 stale check。
14. sub-agent 中的文件读取/编辑也要有独立或正确继承的 readFileState。

---

## 31. 安全边界

必须实现或预留以下安全控制：

- 文件路径限制在 workspace/cwd 内，除非宿主明确允许。
- Shell 默认不自动允许危险命令。
- Web/MCP/Git/Bash 需要权限策略。
- 工具输出需要截断，避免巨大输出污染上下文。
- 文件读取需要 max bytes / max tokens。
- binary/device/special files 要拒绝或特殊处理。
- 不要把 telemetry 默认发到外部。
- 不要把用户文件路径、prompt、工具输入泄露给未授权服务。
- permission request 中要包含足够 preview，让用户知道将执行什么。

---

## 32. 最小可行版本范围

如果一次实现完整能力过大，请按以下 MVP 顺序实现，但接口必须为完整能力预留。

### 32.1 MVP 必须包含

```txt
Runtime / Session API
QueryEngine 封装
stream event mapper
ModelAdapter
WorkspaceAdapter
PermissionAdapter
Read
Edit
Write
Glob
Grep
TodoWrite
AgentTool 同步 sub-agent
SkillTool inline skill
per-session app state
per-session readFileState
basic storage memory implementation
```

### 32.2 MVP 可暂时关闭

```txt
background agents
TaskOutput / TaskStop
worktree isolation
MCP
WebFetch / WebSearch
PowerShell
Hooks
session resume
remote skills
large tool result storage
IDE diff editing
```

关闭时必须通过 feature flags 不暴露相关工具，不要让模型调用不可用工具。

---

## 33. 完整版本范围

完整版本需要包含：

```txt
background agents
TaskOutput / TaskStop
sub-agent sidechain transcript
session resume
skill fork
MCP tools/resources/prompts/skills
worktree isolation
hooks
large tool result storage
auto compact persistence
permission request UI protocol
tool result streaming
shell sandbox
web tools
git status/diff/worktree
multi-session isolation
IDE diff review / modified edits
```

---

## 34. 测试要求

请新增测试，至少覆盖以下场景。

### 34.1 Runtime / Session

- createRuntime 成功。
- createSession 成功。
- `session.send(text)` 返回 async iterable。
- 多轮 send 保持历史。
- interrupt 能终止当前 turn。
- dispose 清理资源。

### 34.2 Stream events

- assistant text delta 映射正确。
- thinking delta 按配置处理。
- tool use start / result 映射正确。
- permission request 能被 stream 出来。
- final result 正确。

### 34.3 File tools

- Read offset/limit。
- Read 大文件局部读取。
- Edit 未读文件拒绝。
- Edit stale file 拒绝。
- Edit old_string not found 拒绝。
- Edit old_string 多处匹配拒绝。
- Edit replace_all 成功。
- Edit 生成 structured patch。
- Write 创建新文件。
- Write 覆盖已读文件。
- NotebookEdit 修改 cell。

### 34.4 Agent / Skill

- AgentTool 启动同步 sub-agent。
- sub-agent event 能透传。
- Skill inline 能修改上下文。
- fork skill 能启动 sub-agent。
- agent/skill provider 能加载 mock definitions。

### 34.5 Multi-session

- Session A/B cwd 不互相污染。
- Session A/B readFileState 不互相污染。
- Session A/B permissions 不互相污染。
- Session A/B background task 不互相可见。

---

## 35. 构建与导出要求

新增 package export，例如：

```json
{
  "name": "@your-scope/claude-code-agent-runtime",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  }
}
```

入口导出：

```ts
export { createClaudeCodeAgentRuntime } from './runtime/createRuntime'
export type {
  ClaudeCodeAgentRuntime,
  ClaudeCodeAgentSession,
  CreateRuntimeOptions,
  CreateSessionOptions,
  RuntimeAdapters,
  AgentStreamEvent,
  WorkspaceAdapter,
  ModelAdapter,
  PermissionAdapter,
  ShellAdapter,
  StorageAdapter,
  TaskManagerAdapter,
  AgentDefinitionProvider,
  SkillProvider,
  McpAdapter,
  WebAdapter,
  GitAdapter,
  HookAdapter,
  TelemetryAdapter,
}
```

---

## 36. 不要做的事情

请避免：

1. 不要重写一个弱化版 agent loop。
2. 不要把 `AgentTool` 单独导出当成 runtime。
3. 不要把模型可见工具名改掉。
4. 不要把 `Edit` 改成模型输出 unified diff。
5. 不要跳过 `readFileState`。
6. 不要让全局 cwd/fs/session/appState 在多 session 间共享。
7. 不要默认允许 Bash 任意执行。
8. 不要暴露不可用工具给模型。
9. 不要让 sub-agent 的实时过程完全丢失。
10. 不要将 thinking 当成可随意展示的隐藏推理。
11. 不要默认开启外部 telemetry。
12. 不要将 CLI/React UI 作为 runtime lib 的必要依赖。

---

## 37. 交付物

请最终交付：

1. Runtime Library 新增源码。
2. Adapter 类型定义。
3. 默认 memory adapters。
4. 默认 file-system agent provider。
5. 默认 file-system skill provider。
6. Tool pool factory。
7. File tools 的局部读取/局部编辑语义迁移。
8. QueryEngine session wrapper。
9. Stream event mapper。
10. Permission channel。
11. Sub-agent stream event 透传。
12. Feature flag / `bun:bundle` 兼容处理。
13. 测试用例。
14. README 或 docs，说明如何在外部 TS 工程中接入。

---

## 38. 验收标准

改造完成后，宿主工程应能：

1. 创建 runtime。
2. 创建 session。
3. 每轮只传用户文本。
4. 通过 stream events 实时显示 assistant 文本、工具调用、工具结果、权限请求、文件 diff preview、sub-agent 过程、最终结果。
5. 通过 adapters 接入自己的文件系统、Shell、模型、权限、Storage、MCP、Web、Git 等实现。
6. 保留 Claude Code 原始 agents-loop 行为。
7. 支持 skills 和 sub-agent。
8. 支持 `Read(offset, limit)` 局部读。
9. 支持 `Edit(old_string, new_string, replace_all)` 局部改。
10. diff 只作为 preview/result，不作为模型编辑协议。
11. 多 session 并发不互相污染。
12. 不暴露不可用工具。
13. 不默认执行危险操作。

---

## 39. 推荐实现顺序

请按以下顺序实现，以降低风险：

1. 新增 runtime package/目录与公共 types。
2. 新增 RuntimeContainer、AppStateStore、FileStateCache、EventBus、PermissionChannel。
3. 新增 createRuntime/createSession/ClaudeCodeSession wrapper。
4. 将 QueryEngine 接入 Session，打开 `includePartialMessages`。
5. 实现 eventMapper。
6. 实现 ModelAdapter bridge。
7. 实现 WorkspaceAdapter bridge 与 file tools。
8. 实现 PermissionAdapter bridge。
9. 实现 ToolPool MVP：Read/Edit/Write/Glob/Grep/TodoWrite。
10. 接入 AgentTool 同步 sub-agent。
11. 增强 runAgent sub-agent stream 透传。
12. 接入 SkillTool inline skill。
13. 接入 fork skill。
14. 接入 TaskManager/background agents。
15. 接入 MCP/Web/Git/Hooks。
16. 处理 `bun:bundle` / feature flags。
17. 完成测试。
18. 写接入 README。

---

## 40. 最核心结论

本次改造的本质不是“导出 Claude Code 的某个 Agent 函数”，而是把 Claude Code 变成：

```txt
ClaudeCodeAgentRuntime
  -> ClaudeCodeAgentSession
    -> QueryEngine
      -> query.ts agents-loop
        -> ModelAdapter
        -> ToolPool
          -> WorkspaceAdapter
          -> ShellAdapter
          -> PermissionAdapter
          -> AgentDefinitionProvider
          -> SkillProvider
          -> TaskManagerAdapter
          -> McpAdapter
          -> WebAdapter
          -> GitAdapter
        -> Stream Event Mapper
```

宿主聊天窗口只需要：

```txt
send(userText)
receive(stream events)
```

Runtime 内部必须保留：

```txt
thinking
agents-loop
tool-use loop
Read/Edit/Write/NotebookEdit
局部读取
局部修改
structured diff preview
Skill
fork skill
Agent / Task
sub-agent
background agent
MCP
permissions
compact
memory
streaming
multi-session isolation
```
