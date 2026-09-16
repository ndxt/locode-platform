---
name: AI Chat Agent Plugin

> **状态（2026-09-16 复核）：未实施（12 个 todo 全部 pending），且部分前提已失效**：
> `demos/lowcode-agent` 已不存在、`@shenbi/ai-contracts` 包已删除、FetchAIClient 仅剩
> .cursor/plans 残留、文中 "AppShell.tsx 第 2291 行" 行号已漂移（现约 1872 行）、建议的
> AuxiliaryPanelContribution.icon 字段未加入。文内 `packages/...`、`apps/...` 等相对链接
> 按写作时的 locode-www 目录结构解析（文档后迁至 document/，需回到 `locode-www/` 下对照）。
> 重启此方案前需先重写前提与行号。
overview: 创建全新的 `ai-chat-agent` 编辑器插件，吸收 `demos/lowcode-agent` 的架构精华（事件流驱动、可插拔工具/技能、Plan 模式），在现有 AI 面板旁提供一个独立的 Agent 对话面板，通过自然语言生成页面/接口/数据模型 JSON 文件，并支持多轮修改。
todos:
  - id: scaffold
    content: 创建 ai-chat-agent 包脚手架：package.json、tsconfig、vitest.config、目录结构
    status: pending
  - id: agent-core
    content: 实现 Agent 核心引擎：AgentLoop、Conversation、AgentEvent 类型、tool-parser、prompt builder
    status: pending
  - id: llm-adapter
    content: 实现 LLM 适配器：封装 chatStream fetch 调用，适配 AgentLoop 的接口
    status: pending
  - id: tools
    content: 实现工具系统：Tool 接口、ToolRegistry、VirtualFileSystem、6 个内置工具
    status: pending
  - id: skills
    content: 实现 Skill 系统：SkillRegistry、PageSchemaSkill（页面 JSON 格式注入）
    status: pending
  - id: plan-compact
    content: 实现 Plan 模式和上下文压缩
    status: pending
  - id: utils
    content: 实现工具函数：json-path、diff、tokens 估算
    status: pending
  - id: ui-panel
    content: 实现 UI 面板：AgentChatPanel、消息列表、工具调用卡片、输入框
    status: pending
  - id: hook
    content: 实现 useAgentChat hook：管理 AgentLoop 生命周期和 React 状态
    status: pending
  - id: plugin-register
    content: 插件注册：defineEditorPlugin + auxiliaryPanel 贡献 + preview-plugin-registry 注册
    status: pending
  - id: panel-switcher
    content: 辅助面板切换：AuxiliaryPanelContribution 增加 icon、AppShell 增加 Tab 栏
    status: pending
  - id: test
    content: 补充核心模块单元测试：tool-parser、json-path、Conversation、ToolRegistry
    status: pending
isProject: false
---

# AI Chat Agent 插件全新构建计划

## 架构总览

从 `demos/lowcode-agent` 吸收的核心设计：
- **Agent Core 与 UI 完全解耦**：AgentLoop 是 `AsyncGenerator<AgentEvent>`，UI 只消费事件
- **可插拔工具系统**：`ToolRegistry` + `buildTool()` + Zod 验证
- **Skill 扩展点**：通过 Skill 注入领域知识（JSON 格式规范）到 system prompt
- **Plan 模式**：大型需求先规划后批量执行
- **上下文压缩**：长对话自动摘要，防止上下文溢出
- **文本标签式工具调用**：`<tool name="xxx">JSON</tool>` 格式，兼容 qwen 等不支持 function calling 的模型

与 demo 的关键差异：
- **浏览器环境**：无 Node.js fs，工具通过 `PluginFileSystemService` 或内存虚拟文件系统操作
- **复用现有 LLM 通道**：适配 `FetchAIClient.chatStream` 而非直连 OpenAI
- **React UI**：用 React 组件消费 AsyncGenerator 事件流

```mermaid
graph TD
    subgraph plugin ["ai-chat-agent Plugin"]
        UI["AgentChatPanel (React)"]
        AgentLoop["AgentLoop (AsyncGenerator)"]
        Conversation["Conversation (历史管理)"]
        ToolReg["ToolRegistry"]
        SkillReg["SkillRegistry"]
        ToolParser["ToolParser (<tool> 标签解析)"]
        Prompt["SystemPrompt Builder"]
        Compact["Context Compactor"]
        PlanMode["PlanState"]
    end
    
    subgraph tools ["内置工具"]
        ListFiles["list_files"]
        ReadJSON["read_json"]
        WriteJSON["write_json"]
        ModifyJSON["modify_json"]
        DeleteFile["delete_file"]
        BatchWrite["write_files"]
    end
    
    subgraph skills ["内置 Skill"]
        PageSkill["PageSchemaSkill"]
    end
    
    subgraph reuse ["复用现有基础设施"]
        ChatStream["FetchAIClient.chatStream"]
        Models["useModels (模型列表)"]
        PluginAPI["editor-plugin-api"]
        FileSystem["PluginFileSystemService"]
    end
    
    UI -->|"用户输入"| AgentLoop
    AgentLoop -->|"yield AgentEvent"| UI
    AgentLoop --> Conversation
    AgentLoop --> ToolReg
    AgentLoop --> ToolParser
    AgentLoop --> Prompt
    AgentLoop --> Compact
    AgentLoop --> PlanMode
    ToolReg --> tools
    SkillReg --> skills
    skills -->|"systemPrompt 片段"| Prompt
    AgentLoop -->|"LLM 请求"| ChatStream
    tools -->|"文件操作"| FileSystem
```

## 新包结构

路径：`packages/editor-plugins/ai-chat-agent/`

```
ai-chat-agent/
  package.json
  tsconfig.json
  tsconfig.build.json
  vitest.config.ts
  src/
    index.ts                    # 包导出
    plugin.tsx                  # defineEditorPlugin，贡献 auxiliaryPanel
    
    agent/                      # 纯 Agent 逻辑（无 UI 依赖）
      core.ts                   # AgentLoop + Conversation + AgentEvent 类型
      prompt.ts                 # System prompt 构建
      tool-parser.ts            # <tool> 标签提取
      compact.ts                # 上下文压缩
      plan.ts                   # PlanState + plan_create 逻辑
      llm-adapter.ts            # 适配 FetchAIClient.chatStream 为 AgentLoop 需要的接口
    
    tools/
      types.ts                  # Tool 接口 + buildTool() + ToolContext
      registry.ts               # ToolRegistry
      list-files.ts
      read-json.ts
      write-json.ts
      modify-json.ts
      delete-file.ts
      batch-write.ts
    
    skills/
      types.ts                  # Skill 接口
      registry.ts               # SkillRegistry
      page-schema-skill.ts      # 页面 JSON 格式知识
    
    ui/
      AgentChatPanel.tsx         # 主面板组件
      AgentMessageList.tsx       # 消息列表（渲染 AgentEvent 流）
      AgentChatInput.tsx         # 输入框
      ModelSelector.tsx          # 模型选择（复用 useModels 逻辑）
      ToolCallCard.tsx           # 工具调用/结果展示卡片
      PlanCard.tsx               # 计划摘要展示
      FilePreview.tsx            # 生成文件预览
    
    hooks/
      useAgentChat.ts            # 核心 hook：管理 AgentLoop 生命周期、消息状态
      useModels.ts               # 复用 ai-chat 的模型获取逻辑
    
    store/
      virtual-fs.ts              # 内存虚拟文件系统（当 PluginFileSystemService 不可用时）
    
    utils/
      tokens.ts                  # Token 估算
      json-path.ts               # JSON Path get/set/delete
      diff.ts                    # JSON diff
```

## 详细实现方案

### 1. Agent Core ([`src/agent/core.ts`])

从 lowcode-agent 移植并改进：

- **AgentEvent 类型**（与 demo 一致但增加 `file_created` 事件）：
  - `thinking` / `assistant_text` / `tool_call` / `tool_result` / `plan_summary` / `ask_user` / `error` / `turn_end` / `file_created`
- **Conversation 类**：消息管理、token 估算、自动压缩
- **AgentLoop 类**：
  - 接收 `conversation` + `toolRegistry` + `skills` + `llmAdapter`
  - `sendMessage(input)` 返回 `AsyncGenerator<AgentEvent>`
  - 内部循环：调 LLM -> 解析 `<tool>` 标签 -> 执行工具 -> 继续循环
  - 改进点：增加不完整标签检测、继续意图检测（来自 demo）
  - 最大迭代 30 次保护

### 2. LLM 适配器 ([`src/agent/llm-adapter.ts`])

将现有 `FetchAIClient.chatStream` 适配为 AgentLoop 需要的接口：

```typescript
interface LlmAdapter {
  streamChat(messages: ChatMessage[], options: { model: string; thinking: boolean }): AsyncIterable<{ text?: string; reasoning?: string }>;
}
```

底层调用 `FetchAIClient.chatStream`（从 `@shenbi/editor-plugin-ai-chat` 的 `sse-client` 复用，或直接引入 `@shenbi/ai-contracts` 的 `ChatRequest` 类型自建一个轻量 fetch 客户端）。考虑到解耦，**自建一个轻量适配器**更合适，直接 fetch `/api/ai/chat` 端点。

### 3. 工具系统 ([`src/tools/`])

与 demo 一致的 `buildTool()` 模式，但 `ToolContext` 适配浏览器环境：

```typescript
interface ToolContext {
  fileSystem: VirtualFileSystem;  // 统一抽象
  pluginContext?: PluginContext;   // 可选的编辑器插件上下文
}
```

**`VirtualFileSystem` 接口**：
- `listFiles(directory?)` / `readFile(path)` / `writeFile(path, content)` / `deleteFile(path)` / `moveFile(from, to)`
- 两个实现：
  1. `InMemoryFS`：纯内存，MVP 默认
  2. `PluginFS`：委托给 `PluginFileSystemService`（当宿主提供时）

**内置工具**（6 个）：
- `list_files` - 只读，列出文件
- `read_json` - 只读，读取文件内容
- `write_json` - 写入，创建/覆盖单个文件
- `write_files` - 写入，批量创建（plan 批准后用）
- `modify_json` - 写入，JSON Path 精确修改（复用 demo 的 json-path 工具）
- `delete_file` - 写入，删除文件

### 4. Skill 系统 ([`src/skills/`])

```typescript
interface Skill {
  name: string;
  description: string;
  tools?: Tool[];           // 可注入额外工具
  systemPrompt?: string;    // 注入到 system prompt
}
```

**初始 Skill：`PageSchemaSkill`**
- 注入页面 JSON 的格式规范到 system prompt：字段说明、组件结构、布局约定
- 未来可扩展 `ApiSkill`（接口 JSON）、`DataModelSkill`（数据模型 JSON）

### 5. Plan 模式 ([`src/agent/plan.ts`])

复用 demo 的 Plan 机制：
- `plan_create` 虚拟工具：LLM 提交包含 items 列表的计划
- 用户一次性审批（通过 UI 的确认回调）
- 批准后 `PlanState.isBatchMode()` = true，跳过逐个文件的写确认
- 注入 `buildBatchExecutionPrompt` 让 LLM 用 `write_files` 一次性创建

### 6. UI 层 ([`src/ui/`])

**`AgentChatPanel`** 主面板，自上而下：
- **顶栏**：标题 + 清空按钮
- **模型选择**：单个下拉（复用 `useModels` 获取模型列表）
- **思考开关**：toggle
- **消息区**（滚动）：渲染 `AgentEvent` 流
  - `thinking` -> 折叠的思考过程
  - `assistant_text` -> Markdown 文本
  - `tool_call` + `tool_result` -> 工具调用卡片（图标 + 名称 + 参数摘要 + 结果状态）
  - `plan_summary` -> 计划表格卡片 + 确认/拒绝按钮
  - `file_created` -> 文件预览卡片（可展开查看 JSON）
  - `error` -> 红色错误提示
- **底栏**：文本输入 + 发送按钮

**`useAgentChat` hook**：
- 管理 `AgentLoop` 实例生命周期
- 维护消息列表状态
- 消费 `AsyncGenerator` 更新 React state
- 提供 `sendMessage` / `cancelRun` / `clearHistory`

### 7. 辅助面板切换机制

当前 AppShell 已支持 `activeAuxiliaryPanelId` 在多个 `auxiliaryPanels` 间切换，但缺少 UI 切换入口。需要在 AppShell 的辅助面板渲染区域增加一个小型 Tab 头：

修改 [`packages/editor-ui/src/ui/AppShell.tsx`](packages/editor-ui/src/ui/AppShell.tsx)，在 `showAssistantPanel && activeAuxiliaryPanel` 分支内（第 2291 行），当 `auxiliaryPanels.length > 1` 时，在面板内容上方渲染一行图标 Tab 栏：

```tsx
{auxiliaryPanels.length > 1 && (
  <div className="flex items-center gap-1 px-2 py-1 border-b border-border-ide bg-bg-panel shrink-0">
    {auxiliaryPanels.map(panel => (
      <button
        key={panel.id}
        onClick={() => setActiveAuxiliaryPanelId(panel.id)}
        className={/* active/inactive styles */}
        title={panel.label}
      >
        {panel.icon ?? panel.label}
      </button>
    ))}
  </div>
)}
```

同时在 `AuxiliaryPanelContribution` 接口中增加可选的 `icon` 字段（`React.ComponentType`）。

### 8. 插件注册 ([`src/plugin.tsx`])

```typescript
export function createAIChatAgentPlugin(options?) {
  return defineEditorPlugin({
    id: 'shenbi.plugin.ai-chat-agent',
    name: 'AI Chat Agent',
    contributes: {
      auxiliaryPanels: [{
        id: 'ai-chat-agent',
        label: 'AI Agent',
        icon: BotIcon,  // lucide-react Bot 图标（彩色）
        order: 41,      // 排在 ai-chat (order=40) 之后
        render: (context) => <AgentChatPanelHost context={context} />,
      }],
    },
  });
}
```

在 [`apps/preview/src/preview-plugin-registry.tsx`](apps/preview/src/preview-plugin-registry.tsx) 中注册：

```typescript
{
  id: 'shenbi.plugin.ai-chat-agent',
  order: 41,
  when: () => true,
  create: () => createAIChatAgentPlugin(),
},
```

### 9. 对 demo 设计问题的改进

| 问题 | demo 现状 | 改进 |
|------|-----------|------|
| 工具调用格式 | 仅支持 `<tool>` 文本标签，需正则解析 | 保留文本标签（兼容性好），但增加 JSON 解析的容错（尾部逗号、注释等） |
| 上下文压缩 | 需要额外 LLM 调用生成摘要 | 增加纯本地摘要兜底（demo 有但比较弱），以及基于 sliding-window 的快速裁剪 |
| Plan 模式与普通模式耦合 | plan_create 硬编码在 AgentLoop 的 tool 分支 | 将 plan_create、ask_user 抽象为"虚拟工具"，统一通过 ToolRegistry 注册和分发 |
| 工具调用无并发 | 工具串行执行 | 只读工具可并行执行（list_files + read_json） |
| 文件操作与环境耦合 | 直接用 Node.js fs | 通过 VirtualFileSystem 抽象，支持内存 / 插件文件系统切换 |
| 日志 | 写本地文件 | 使用 console + 可选的 `PluginPersistenceService` |

## 依赖关系

新包依赖（`package.json`）：
- `@shenbi/editor-plugin-api` - 插件协议
- `@shenbi/ai-contracts` - ChatRequest/ChatResponse 类型
- `@shenbi/i18n` - 国际化
- `zod` - 工具输入验证
- `lucide-react` - 图标
- `react` / `react-dom` - peer

不依赖 `@shenbi/editor-plugin-ai-chat`（完全独立）。

## 需要修改的现有文件

1. **[`packages/editor-plugins/api/src/contributions.ts`](packages/editor-plugins/api/src/contributions.ts)**：`AuxiliaryPanelContribution` 增加可选 `icon` 字段
2. **[`packages/editor-ui/src/ui/AppShell.tsx`](packages/editor-ui/src/ui/AppShell.tsx)**：辅助面板区域增加多 panel 切换 Tab 栏
3. **[`apps/preview/src/preview-plugin-registry.tsx`](apps/preview/src/preview-plugin-registry.tsx)**：注册新插件
4. **[`pnpm-workspace.yaml`](pnpm-workspace.yaml)**：确认 `packages/editor-plugins/*` 已覆盖（应该已有）
