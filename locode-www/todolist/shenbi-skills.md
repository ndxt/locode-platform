# Shenbi AI Agent 技术设计文档

> 本文档基于 `apps/ai-api` 和 `packages/ai-agents` 源码分析编写，如实反映当前实现现状，供后续优化改进和 AI 研发工具参考。
>
> 最后更新：2026-04-16

---

## 目录

1. [系统架构总览](#1-系统架构总览)
2. [核心执行流程](#2-核心执行流程)
3. [8 个核心 Tool/Skill 详解](#3-8-个核心-toolskill-详解)
4. [Prompt Engineering 策略](#4-prompt-engineering-策略)
5. [质量保障机制](#5-质量保障机制)
6. [多模型适配方案](#6-多模型适配方案)
7. [当前局限性分析](#7-当前局限性分析)
8. [未来扩展方向](#8-未来扩展方向)
9. [优化建议清单](#9-优化建议清单)

---

## 1. 系统架构总览

### 1.1 包依赖关系

```
apps/ai-api                    ← HTTP 服务层（Hono 框架）
├── @shenbi/ai-agents          ← 编排器 + 运行时流程
├── @shenbi/ai-contracts       ← API 契约（请求/响应/事件类型）
├── @shenbi/schema             ← PageSchema / SchemaNode / ComponentContract 类型
└── openai-compatible.ts       ← 多 LLM 提供商适配客户端
```

### 1.2 分层架构

```
┌─────────────────────────────────────────────────────────────────┐
│  HTTP 路由层 (Hono)                                              │
│  /api/ai/run | /run/stream | /chat | /run/finalize | /models    │
├─────────────────────────────────────────────────────────────────┤
│  AgentRuntime 接口层                                             │
│  run() | runStream() | chat() | chatStream() | finalize()       │
├─────────────────────────────────────────────────────────────────┤
│  Orchestrator 编排层                                             │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐            │
│  │ PageBuilder   │ │ Modify       │ │ Chat         │            │
│  │ Orchestrator  │ │ Orchestrator │ │ Orchestrator │            │
│  └──────────────┘ └──────────────┘ └──────────────┘            │
├─────────────────────────────────────────────────────────────────┤
│  意图分类 + 上下文构建层                                          │
│  classifyIntent (规则 + LLM) | buildRuntimeContext               │
├─────────────────────────────────────────────────────────────────┤
│  Tool 注册表（8 个核心工具）                                       │
│  classifyIntent | planPage | buildSkeletonSchema | generateBlock │
│  assembleSchema | planModify | executeComplexOp | modifySchema   │
├─────────────────────────────────────────────────────────────────┤
│  基础设施层                                                       │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐            │
│  │ LLM Client   │ │ Memory Store │ │ Component    │            │
│  │ (OpenAI兼容)  │ │ (对话历史)    │ │ Catalog      │            │
│  └──────────────┘ └──────────────┘ └──────────────┘            │
├─────────────────────────────────────────────────────────────────┤
│  Schema 规范化 + 调试追踪                                         │
│  normalizeSchema | assessBlockQuality | traceDump                │
└─────────────────────────────────────────────────────────────────┘
```

### 1.3 API 端点一览

| 端点 | 方法 | 功能 | 限流 |
|------|------|------|------|
| `/api/ai/run` | POST | 非流式执行（页面生成/修改/聊天） | ✅ |
| `/api/ai/run/stream` | POST | 流式执行（SSE 事件流） | ✅ |
| `/api/ai/run/finalize` | POST | 执行后内存补丁（更新 schema 摘要） | ✅ |
| `/api/ai/chat` | POST | 纯对话（不涉及 schema 操作） | ✅ |
| `/api/ai/classify-route` | POST | 独立意图分类 | ✅ |
| `/api/ai/models` | GET | 获取可用模型列表 | ❌ |
| `/api/ai/debug` | GET | 调试信息 | ❌ |
| `/api/ai/debug/agent-traces` | GET | 执行追踪记录 | ❌ |
| `/api/gitlab/*` | - | GitLab OAuth + 文件同步 | ❌ |

### 1.4 关键源文件索引

| 文件 | 行数 | 职责 |
|------|------|------|
| `apps/ai-api/src/runtime/agent-runtime.ts` | ~2190 | 核心运行时：工具注册、Prompt 构建、质量评估、Schema 组装 |
| `apps/ai-api/src/runtime/classify-intent.ts` | ~250 | 意图分类：LLM 调用 + JSON 解析 |
| `apps/ai-api/src/runtime/modify-schema.ts` | ~600 | Schema 修改：两阶段编排（规划 + 节点生成） |
| `apps/ai-api/src/runtime/component-catalog.ts` | ~1500 | 组件目录：60+ 组件定义、设计策略、页面骨架 |
| `apps/ai-api/src/runtime/normalize-schema.ts` | ~800 | Schema 规范化：契约验证、属性清洗、组件映射 |
| `apps/ai-api/src/adapters/openai-compatible.ts` | ~400 | LLM 客户端：多提供商适配、流式/非流式、Thinking 格式 |
| `packages/ai-agents/src/orchestrators/page-builder.ts` | ~200 | 页面生成编排器 |
| `packages/ai-agents/src/orchestrators/modify.ts` | ~150 | 页面修改编排器 |
| `packages/ai-agents/src/orchestrators/chat.ts` | ~40 | 聊天编排器 |
| `packages/ai-agents/src/types.ts` | ~200 | 核心类型定义 |

---

## 2. 核心执行流程

### 2.1 页面生成流程（schema.create）

```
用户输入 "生成一个员工管理页面"
         │
         ▼
┌─ 1. 意图分类 ──────────────────────────────────────────────┐
│  规则分类：无文档 + "生成" 关键词 → schema.create (0.95)     │
│  若置信度 < 0.85 → 调用 LLM 分类                            │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 2. 页面类型分类 ──────────────────────────────────────────┐
│  关键词评分："管理" → list 类型                               │
│  6 种类型：dashboard / list / form / detail / statistics / custom │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 3. planPage（页面规划）──────────────────────────────────┐
│  输入：用户 prompt + 组件目录摘要 + 页面骨架模板              │
│  输出：PagePlan {                                          │
│    pageTitle: "员工管理",                                   │
│    pageType: "list",                                       │
│    layout: [{ blocks: ["filter"] }, { blocks: ["table"] }], │
│    blocks: [                                                │
│      { id: "filter", description: "...", components: [...] },│
│      { id: "table", description: "...", components: [...] } │
│    ]                                                        │
│  }                                                          │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 4. buildSkeletonSchema（骨架构建）──────────────────────┐
│  根据 layout 创建 Container > Row > Col 骨架结构            │
│  每个 block 位置放置 Typography.Text 占位符                  │
│  dashboard/statistics 间距 24px，其他 16px                   │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 5. generateBlock × N（并发 Block 生成）─────────────────┐
│  信号量控制并发（默认 3，最大 8）                              │
│  每个 block 独立调用 LLM 生成 SchemaNode                     │
│  输入：block 描述 + 组件契约 + 设计策略                       │
│  输出：完整的 SchemaNode JSON                                │
│  ↓                                                          │
│  normalizeGeneratedNode（规范化）                             │
│  ↓                                                          │
│  assessBlockQuality（质量评估）                               │
│  ↓ 若有 retry 级别问题                                       │
│  重新生成 + 质量对比 → 取更优结果                              │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 6. assembleSchema（最终组装）───────────────────────────┐
│  将生成的 block 节点替换骨架中的占位符                         │
│  验证 layout 引用完整性                                      │
│  输出完整 PageSchema                                        │
└────────────────────────────────────────────────────────────┘
```

### 2.2 页面修改流程（schema.modify）

```
用户输入 "把表格的标题改成红色" + 选中节点 employee-table
         │
         ▼
┌─ 1. 意图分类 ──────────────────────────────────────────────┐
│  规则分类：有文档 + 选中节点 → schema.modify (0.9)           │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 2. Phase 1: planModify（修改规划）──────────────────────┐
│  上下文优先级：                                              │
│    ① 选中节点上下文（编辑器路径 → nodeId）                    │
│    ② 相邻兄弟节点                                           │
│    ③ 局部子树                                               │
│    ④ 上次成功操作                                           │
│    ⑤ 完整 schema 树（兜底）                                  │
│                                                             │
│  输出分类：                                                  │
│  - 简单操作（直接可执行）：patchProps / patchStyle / ...      │
│  - 复杂操作（需 Phase 2）：insertNode 骨架                    │
│    { description, components } → 需要 LLM 生成完整节点       │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 3. Phase 2: executeComplexOp × N（并发节点生成）────────┐
│  仅对 insertNode 骨架执行                                    │
│  为每个骨架调用 LLM 生成完整 SchemaNode                       │
│  失败时降级为 Typography.Text 占位符                          │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 4. 按原始顺序合并操作 ─────────────────────────────────┐
│  Phase 1 简单操作 + Phase 2 生成结果                         │
│  按 index 排序，保持用户预期的操作顺序                         │
│  每个操作附带 _metrics（token/时长统计）                       │
└────────────────────────────────────────────────────────────┘
```

**支持的 8 种修改操作：**

| 操作 | 说明 | 阶段 |
|------|------|------|
| `schema.patchProps` | 修改组件属性 | Phase 1（简单） |
| `schema.patchStyle` | 修改 CSS 样式（支持 AntD CSS 变量） | Phase 1（简单） |
| `schema.patchEvents` | 修改事件处理器 | Phase 1（简单） |
| `schema.patchLogic` | 修改业务逻辑 | Phase 1（简单） |
| `schema.patchColumns` | 修改表格列定义 | Phase 1（简单） |
| `schema.removeNode` | 删除节点 | Phase 1（简单） |
| `schema.replace` | 替换整个子树 | Phase 1（简单） |
| `schema.insertNode` | 插入新节点（需生成完整 schema） | Phase 1 骨架 → Phase 2 生成 |

### 2.3 聊天流程（chat）

```
用户输入 "Ant Design 的 Table 组件怎么用？"
         │
         ▼
┌─ 1. 意图分类 ──────────────────────────────────────────────┐
│  规则分类：无修改关键词 + 问句 → chat (0.4)                   │
│  若置信度 < 0.85 → LLM 确认为 chat                           │
└────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 2. Chat Orchestrator ────────────────────────────────────┐
│  直接调用 LLM streamChat                                     │
│  输入：prompt + 附件 + 上下文（schema 摘要、对话历史）         │
│  输出：流式文本 delta                                        │
│  无 schema 操作，不修改页面                                   │
└────────────────────────────────────────────────────────────┘
```

### 2.4 事件流协议

所有执行流程通过 `AgentEvent` 事件流与前端通信：

```typescript
// 通用事件
run:start          → { sessionId, conversationId }
intent             → { intent, confidence, scope }
message:start      → { role: 'assistant' }
message:delta      → { text: string }  // 流式文本
done               → { metadata: RunMetadata }
error              → { message, code? }

// 页面生成事件
plan               → PagePlan（页面规划结果）
schema:skeleton    → { schema: PageSchema }（骨架）
schema:block:start → { blockId, description }
schema:block       → { blockId, node, tokensUsed, durationMs }
schema:done        → { schema: PageSchema }（最终结果）

// 页面修改事件
modify:start       → { operationCount, explanation, operations[] }
modify:op:pending  → { index, label? }（复杂操作等待中）
modify:op          → { index, operation, metrics? }
modify:done        → {}

// 工具调用事件
tool:start         → { tool, label? }
tool:result        → { tool, ok, summary? }
```

---

## 3. 8 个核心 Tool/Skill 详解

### 3.1 classifyIntent — 意图分类

**职责**：判断用户意图属于 `schema.create`、`schema.modify` 还是 `chat`

**两步分类策略**：
1. **规则分类**（零成本，毫秒级）：基于关键词 + 上下文信号
   - 无文档 → `schema.create`（0.8-0.95）
   - 选中节点 → `schema.modify`（0.9）
   - 修改关键词 → `schema.modify`（0.85）
   - 创建关键词 → `schema.create`（0.85）
2. **LLM 分类**（仅当规则置信度 < 0.85）：调用 LLM 处理模糊意图

**输出**：`{ intent, confidence: 0.0-1.0, scope: 'single-page' | 'multi-page' }`

**关键源码**：`classify-intent.ts`

### 3.2 planPage — 页面规划

**职责**：根据用户需求生成页面布局计划

**输入**：
- 用户 prompt
- 组件目录摘要（Level 1 分组概要）
- 页面骨架模板（基于分类的页面类型）
- 对话历史

**输出**：
```typescript
{
  pageTitle: string,           // 页面标题（简洁中文）
  pageType: PageType,          // 6 种页面类型之一
  layout: LayoutRow[],         // 行列布局定义
  blocks: Array<{
    id: string,                // 语义化 ID（如 employee-filter）
    description: string,       // Block 功能描述
    components: string[],      // 建议使用的组件
    priority: number,          // 优先级
    complexity: 'simple' | 'medium' | 'complex'
  }>
}
```

**布局规则**：
- 行格式：`{ blocks: [...] }` 或 `{ columns: [{ span, blocks }, ...] }`
- 列 span 总和必须为 24（Ant Design 栅格系统）
- 每个 block ID 全局唯一，语义化命名

**关键源码**：`agent-runtime.ts` → `createPlannerMessages()`

### 3.3 buildSkeletonSchema — 骨架构建

**职责**：根据 PagePlan 创建带占位符的骨架 PageSchema

**逻辑**：
- 根据 layout 创建 Container > Row > Col 嵌套结构
- 每个 block 位置放置 `Typography.Text` 占位符
- dashboard/statistics 页面间距 24px，其他 16px
- 分离 header block 到 `page-header-shell`

**输出**：完整的 PageSchema（block 位置为占位符）

**关键源码**：`agent-runtime.ts` → `buildSkeletonSchema()`

### 3.4 generateBlock — Block 生成（含质量重试）

**职责**：为单个 block 生成完整的 SchemaNode，包含质量评估和重试

**执行流程**：
1. 构建 block 级 Prompt（使用 block 描述而非完整用户 prompt）
2. 调用 LLM 生成 JSON
3. JSON 解析 + 多策略容错
4. `normalizeGeneratedNode()` 规范化
5. `assessBlockQuality()` 质量评估
6. 若有 `retry` 级别问题 → 带反馈重新生成 → 质量对比取优

**输入**：block 描述、建议组件、页面上下文、组件契约
**输出**：`{ node: SchemaNode, diagnostics?, retried? }`

**关键源码**：`agent-runtime.ts` → `createBlockMessages()`, `assessBlockQuality()`

### 3.5 assembleSchema — 最终组装

**职责**：将生成的 block 节点替换骨架中的占位符

**逻辑**：
- 遍历骨架 schema，找到占位符节点
- 用对应的生成节点替换
- 验证所有 layout 引用的 block 都已生成
- 输出完整可渲染的 PageSchema

**关键源码**：`agent-runtime.ts` → `assembleSchema()`

### 3.6 modifySchema — 完整修改（两阶段合一）

**职责**：封装 planModify + executeComplexOp 的完整修改流程

**输入**：用户 prompt + 当前 schema + 选中节点 + 对话历史
**输出**：`ModifyResult { explanation, operations: AgentOperation[] }`

**关键源码**：`modify-schema.ts` → `executeModifySchema()`

### 3.7 planModify — 修改规划（Phase 1）

**职责**：分析用户修改意图，生成操作计划

**输出**：
```typescript
{
  explanation: string,                    // 修改说明
  plannerMetrics: AgentOperationMetrics,  // Token 统计
  simpleOps: Array<{ index, operation }>, // 可直接执行的操作
  complexOps: Array<{ index, skeleton }>, // 需要 Phase 2 的骨架
  operationCount: number,
  operationSummaries: Array<{ op, label?, nodeId? }>
}
```

**关键源码**：`modify-schema.ts` → `planModify()`

### 3.8 executeComplexOp — 复杂操作执行（Phase 2）

**职责**：为 insertNode 骨架生成完整的 SchemaNode

**输入**：骨架 `{ description, components }` + 上下文
**输出**：`{ index, operation: AgentOperation }`
**降级**：生成失败时返回 `Typography.Text` 占位符

**关键源码**：`modify-schema.ts` → `executeComplexOp()`

---

## 4. Prompt Engineering 策略

### 4.1 分层 Prompt 架构

所有 LLM 调用采用统一的三层 Prompt 结构：

```
System Message（角色 + 规则 + 契约 + 示例）
  ↓
User Message（具体上下文 + 用户输入 + 对话历史）
  ↓
[可选] Feedback Message（质量问题反馈，仅重试时）
```

### 4.2 页面规划 Prompt（planPage）

**System Message 组成**（按顺序）：

1. **角色定义**：`"You are a low-code page planner"`
2. **支持组件列表**：从 component-catalog 获取的完整组件清单
3. **页面类型定义**：6 种页面类型及其特征
4. **组件分组契约**：Level 1 分组摘要（layout-shell, typography, actions 等）
5. **设计策略**（20 条规则）：
   - 构建精致的 B 端管理页面，层次清晰、对齐稳定
   - 每个区域一个主要内容焦点，避免混合 table/form/timeline
   - 使用 Row/Col/Space/Flex 控制节奏，避免深层嵌套 Container
   - 可预测的操作按钮位置：标题旁或筛选/表单末尾
   - 简洁中文文案：强标题、短描述、辅助性次要文本
6. **页面骨架推荐**：基于分类的页面类型提供布局模板
7. **自由布局模式**：4 种模式（主+侧、摘要+详情、上下文+数据、主从分割）
8. **硬性规则**：
   - pageTitle 必须简洁
   - layout 必须是行数组
   - 列 span 总和 = 24
   - block ID 语义化且唯一
   - 不使用 Row/Col/Space/Flex 作为规划输出
9. **布局偏好**：
   - 主从布局：7/17 或 8/16 分割
   - Dashboard：KPI 全宽 → 主内容 + 侧边信息
   - 筛选器：>3 个字段或含 RangePicker 时不挤在一行
   - KPI 行：最多 4 张卡片，结构一致
10. **有效/无效示例**：3 个详细 JSON 示例 + 1 个反例

**User Message 组成**：
- 用户 prompt
- Schema 摘要（现有页面状态）
- Schema 树（层级结构）
- 组件摘要
- 对话历史（最近 4 轮，每轮最多 240 字符）
- 选中节点 ID

### 4.3 Block 生成 Prompt（generateBlock）

**System Message 组成**：

1. **角色定义**：`"generate one low-code block as valid JSON"`
2. **支持组件列表**
3. **优先组件**：该 block 建议使用的组件（来自 planPage 输出）
4. **设计策略**
5. **组件 Schema 契约**：每个组件的精确 JSON 结构示例
6. **严格规则**（30+ 条）：
   - **STRICT CONTRACT COMPLIANCE** — 只使用契约中定义的 props
   - **STRICT ENUM VALUES** — 使用精确的枚举值
   - **STRICT FUNCTION PROPS** — 使用 `{type:"JSFunction", params:[...], body:"..."}`
   - 根节点必须是支持的组件
   - children 只能是 SchemaNode 或纯文本
   - KPI 区域：Row > Col > Statistic
   - 筛选区域：一行水平搜索栏，最多 3 个字段
   - Table 必须包含示例 dataSource 和 columns
   - Button 文本放在顶层 children（不是 props.children）
   - Alert 使用 props.message 和 props.description
   - 生成真实的中文 B 端业务文案
   - 避免高风险回调 props
7. **图表规则**（@ant-design/charts v2）：
   - 使用 G2-based API
   - tooltip 不使用 formatter/showMarkers/domStyles
   - label 不使用 type:"outer"|"inner"|"spider"
   - 不确定的属性直接省略

**User Message 关键设计**：
- 使用 **block 描述**而非完整用户 prompt → 防止内容被单个 block 吸收
- 包含页面标题、block 索引、位置摘要、建议组件
- 质量反馈（重试时附加具体问题描述）

### 4.4 修改规划 Prompt（planModify）

**特殊设计**：
- 强调"最小有效操作集"
- 每个操作必须包含 `label` 字段（中文描述，用于 UI 展示）
- AntD CSS 变量优先（如 `--ant-timeline-item-label-width`）
- insertNode 返回骨架（description + components），不生成完整节点
- 上下文解析优先级：选中节点 > 相邻兄弟 > 局部子树 > 上次操作 > 完整树

### 4.5 意图分类 Prompt（classifyIntent）

**System Message 结构**：
- 3 种意图定义 + 示例
- 2 种 scope 规则
- 决策规则：
  - 选中节点时默认 `schema.modify`（除非是纯问句）
  - 仅当用户明确要求新页面时才用 `schema.create`
  - 现有文档是 `schema.modify` 的前提条件

**User Message 内容**：
- prompt + 文档存在标志 + schema 摘要 + 选中节点 + schema 树 + 对话历史 + 附件

---

## 5. 质量保障机制

### 5.1 Schema 规范化（normalize-schema.ts）

AI 生成的 JSON 经过严格的规范化处理：

**组件名映射**：
| HTML 标签 | 映射组件 |
|-----------|---------|
| `div` | `Container` |
| `h1`-`h6` | `Typography.Title` |
| `p` | `Typography.Paragraph` |
| `span` | `Typography.Text` |
| `button` | `Button` |
| `FormItem` | `Form.Item` |

**属性验证**（基于 ComponentContract）：
- 类型检查：string / number / boolean / array / object / SchemaNode / JSFunction / JSExpression
- 枚举验证：检查属性值是否在允许的枚举范围内
- 嵌套对象验证：递归验证 object.shape 属性
- 数组项验证：验证每个数组项是否符合 prop.items 契约
- 函数属性：只允许 JSFunction 对象（不允许原始函数）

**组件特定规范化**：
| 组件 | 规则 |
|------|------|
| Form | 自动将字段类子节点包裹在 Form.Item 中 |
| Form.Item | 必须包含恰好一个输入类子节点，缺失时插入默认 Input |
| Timeline | 若所有 Timeline.Item 子节点仅含文本，转换为 props.items 数组 |
| Table | 提取 columns 到 node.columns，验证 dataIndex/key/title |
| Col | 同时存在 span 和 flex 时，删除 flex |
| Card | 将废弃的 `bordered` 转换为 `variant`（antd v5 迁移） |
| Statistic | 将 `valueStyle` 转换为 `styles.content`（antd v5 迁移） |
| Avatar | 截断 children 到最多 2 个字符 |

**诊断收集**：所有验证问题以诊断信息形式收集（不抛异常），包括：
- 删除的无效属性
- 类型不匹配的修正
- 自动包裹的组件
- 废弃属性的迁移

### 5.2 Block 质量评估（assessBlockQuality）

生成的每个 block 经过规则化质量检查：

| 规则 ID | 适用组件 | 检查内容 | 严重级别 |
|---------|---------|---------|---------|
| `alert-missing-copy` | Alert | 必须有 message 或 description | retry |
| `button-missing-text` | Button | 必须有可见文本 | retry/warn |
| `filter-inline-overflow` | Filter block | 内联布局不超过 3 个字段 | retry |
| `filter-actions-mixed-with-fields` | Filter block | 操作按钮在空 label 的 Form.Item 中 | retry |
| `filter-vertical-stacked-layout` | Filter block | 2-3 个字段不应堆叠布局 | retry |
| `kpi-too-many-cards` | KPI block | Row 中不超过 4 张卡片 | retry |
| `kpi-tag-only-card` | KPI block | Card 不能只有 Tag（无主值） | retry |
| `kpi-mixed-card-structures` | KPI block | Row 中卡片结构必须一致 | retry |
| `tab-pane-fragmented-layout` | Tabs block | 每个 pane 不超过 1 个 Alert 或 4 张 Card | retry |
| `master-list-button-card-layout` | Master list | 不使用 Button 作为多行卡片包装器 | retry |
| `side-list-overdense` | Side list | 列表项不过于密集 | retry |

**质量评分**：
- `retry` 严重级别 = 2 分
- `warn` 严重级别 = 1 分
- 分数越低质量越好

**重试逻辑**：
1. 发现 `retry` 级别问题 → 带质量反馈重新生成
2. 对比原始和重试结果的质量分数
3. 取分数更低（质量更好）的结果
4. 重试失败时回退到原始结果

### 5.3 JSON 容错解析

LLM 输出的 JSON 经过多策略容错处理：

```
原始输出
  ↓
1. 提取 fenced code block（```json ... ```）
  ↓
2. 去除箭头函数（替换为 null）
  ↓
3. 策略 1：findBalancedJsonObject — 查找平衡的 {...} 对象
  ↓
4. 策略 2：trimmed_trailing_noise — 去除尾部噪声（最多 24 字符）
  ↓
5. 策略 3：appended_missing_braces — 补充缺失的闭合括号（最多 8 个）
  ↓
6. 策略 4：trimmed_extra_closing_braces — 去除多余的闭合括号
  ↓
7. 所有策略失败 → 写入 invalid-json dump 文件 → 抛出 MODEL_INVALID_JSON
```

### 5.4 执行追踪（Trace）

每次执行生成完整的追踪记录：

```typescript
RunTraceRecord {
  request,                    // 原始请求
  suggestedPageType,          // 分类的页面类型
  memory: {                   // 内存快照
    finalAssistantMessage,
    conversationTail,
    lastRunMetadata,
    lastBlockIds
  },
  classifyIntent: {           // 意图分类追踪
    requestSummary, model, rawOutput, normalizedResult
  },
  planner: {                  // 规划追踪
    requestSummary, model, rawOutput, normalizedPlan
  },
  blocks: [{                  // 每个 block 的追踪
    blockId, description, suggestedComponents,
    requestSummary, model, rawOutput, normalizedNode,
    sanitizationDiagnostics, qualityDiagnostics,
    retryRequestSummary, retryRawOutput, retryNormalizedNode
  }],
  modify: {                   // 修改追踪
    requestSummary, model, rawOutput, normalizedResult,
    executeTraces: [{ operationIndex, rawOutput, generatedNode, ... }]
  },
  finalSchema,                // 最终 schema
  error                       // 错误信息
}
```

**调试文件输出**：
- `writeTraceDump()` — 完整执行追踪
- `writeMemoryDump()` — 内存状态快照
- `writeInvalidJsonDump()` — JSON 解析失败记录

### 5.5 错误码体系

| 错误码 | 含义 |
|--------|------|
| `MISSING_PROVIDER` | AI 提供商未配置 |
| `MISSING_PROVIDER_BASE_URL` | 提供商 base URL 缺失 |
| `MISSING_PROVIDER_API_KEY` | 提供商 API Key 缺失 |
| `MISSING_MODEL` | 模型未配置 |
| `MISSING_SCHEMA_CONTEXT` | 修改操作缺少 schema 上下文 |
| `EMPTY_PAGE_PLAN` | 规划器返回空 block 列表 |
| `UNSUPPORTED_PAGE_TYPE` | 无效的页面类型 |
| `UNSUPPORTED_BLOCK_COMPONENTS` | block 中无支持的组件 |
| `INVALID_LAYOUT_ROW` | 布局行验证失败 |
| `INVALID_LAYOUT_SPAN` | 列 span 总和不等于 24 |
| `UNKNOWN_LAYOUT_BLOCK` | 布局引用了未知的 block ID |
| `INVALID_INTENT_OUTPUT` | 意图分类输出无效 |
| `INVALID_MODIFY_RESULT` | 修改规划输出无效 |
| `INVALID_INSERT_NODE_RESULT` | 节点生成输出无效 |
| `MODEL_INVALID_JSON` | JSON 解析失败（所有容错策略均失败） |
| `OPENAI_COMPAT_EMPTY` | LLM 返回空内容 |
| `RUNTIME_TRACE_ERROR` | 运行时错误（附带追踪文件路径） |

---

## 6. 多模型适配方案

### 6.1 OpenAI 兼容客户端

通过 `OpenAICompatibleClient` 统一适配多个 LLM 提供商：

**支持的提供商**：

| 提供商 | 模型示例 | Thinking 格式 |
|--------|---------|--------------|
| OpenAI | gpt-4o, gpt-4o-mini | 无（Format A） |
| Anthropic | claude-3.5-sonnet, claude-4 | Anthropic 格式（Format B）：`{ thinking: { type: 'enabled' } }` |
| 智谱 AI | GLM-4.6, GLM-5 | Anthropic 格式（Format B） |
| 阿里云通义 | qwen-max, qwen-plus | Qwen 格式（Format C）：`{ enable_thinking: boolean }` |
| Google | gemini-pro | 无（Format A） |

### 6.2 Thinking 格式自动解析

```
模型名称
  ↓
匹配 enableThinkingModels（qwen*）→ Qwen 格式
  ↓
匹配 nonThinkingModels → 无 Thinking
  ↓
匹配 thinkingModels（claude*, glm*）→ Anthropic 格式
  ↓
默认 → 无 Thinking
```

### 6.3 模型引用格式

```
provider::model
例如：openai::gpt-4o, qwen::qwen-max
```

- 支持 `plannerModel` 和 `blockModel` 分别指定不同模型
- 规划阶段可用更强模型（如 gpt-4o），生成阶段可用更快模型（如 gpt-4o-mini）
- 通过环境变量 `AI_PLANNER_MODEL` 和 `AI_BLOCK_MODEL` 配置默认值

### 6.4 多提供商配置

```env
# 单提供商模式
AI_PROVIDER=openai-compatible
AI_OPENAI_COMPAT_BASE_URL=https://api.openai.com/v1
AI_OPENAI_COMPAT_API_KEY=sk-xxx
AI_PLANNER_MODEL=gpt-4o
AI_BLOCK_MODEL=gpt-4o-mini

# 多提供商模式（通过 AI_PROVIDERS JSON 配置）
AI_PROVIDERS=[
  { "provider": "openai", "baseUrl": "...", "apiKey": "...", "models": ["gpt-4o"] },
  { "provider": "qwen", "baseUrl": "...", "apiKey": "...", "models": ["qwen-max"] }
]
```

### 6.5 流式响应处理

- 非流式：`response_format: { type: 'json_object' }` 强制 JSON 输出
- 流式：SSE 解析，逐 chunk 累积文本和 reasoning
- Reasoning 字段兼容：`reasoning` / `reasoning_content` / `thinking`
- Token 使用量追踪：`prompt_tokens` + `completion_tokens` + `total_tokens`

### 6.6 客户端缓存

- 按 provider 缓存 `OpenAICompatibleClient` 实例
- 避免重复初始化开销
- 同一 provider 的多次请求复用同一客户端

---

## 7. 当前局限性分析

### 7.1 能力范围局限

| 能力 | 状态 | 说明 |
|------|------|------|
| 单页面生成 | ✅ 已实现 | 支持 6 种页面类型，60+ 组件 |
| 单页面修改 | ✅ 已实现 | 8 种修改操作，两阶段编排 |
| 纯对话 | ✅ 已实现 | 流式文本回复 |
| 多页面生成 | ⚠️ 仅预留 | `multi-page` scope 已定义，但无对应 orchestrator |
| 数据库表结构生成 | ⚠️ 编辑器侧已有 | 编辑器 AI Chat Agent 中 `model-specialist` 已可操作 `DatabaseERDocument`，但核心 `ai-api` 无此能力（详见 7.4） |
| API 业务流生成 | ❌ 未实现 | 类型系统中无 API/DDE 相关定义 |
| 工作流生成 | ❌ 未实现 | 类型系统中无工作流相关定义 |
| 数据源配置 | ⚠️ 部分 | PageSchema 支持 dataSources 定义，但 AI 未生成 |
| 事件逻辑生成 | ⚠️ 有限 | 支持 JSFunction，但复杂 ActionChain 未充分利用 |

### 7.2 技术局限

1. **JSON 输出不稳定**：依赖多策略容错解析，说明 LLM JSON 输出质量不够稳定，尤其在复杂嵌套结构时
2. **单轮生成上限**：每个 block 独立生成，block 间缺乏数据一致性（如表格列与筛选字段的对应关系）
3. **无真实数据绑定**：生成的 Table dataSource 和 Form 初始值都是硬编码示例数据
4. **组件契约维护成本**：60+ 组件的 mini-skeleton 和契约需要手动维护，与 Ant Design 版本升级同步
5. **质量评估规则有限**：当前仅覆盖 Alert、Button、Filter、KPI、Tabs、Master List 等场景
6. **内存存储简单**：当前内存存储为进程内，无持久化，服务重启后对话历史丢失
7. **无 A/B 测试框架**：无法系统性对比不同 Prompt 策略或模型的生成质量

### 7.3 设计约束

1. **Block 描述隔离**：block 生成使用描述而非完整 prompt，虽然防止了内容吸收，但也限制了 block 间的语义关联
2. **骨架先行**：先生成骨架再填充 block，限制了 block 对整体布局的动态调整能力
3. **规则分类优先**：规则分类置信度 ≥ 0.85 时跳过 LLM，可能在边界情况下误判
4. **单次重试**：质量不达标时仅重试一次，复杂场景可能需要多轮迭代

### 7.4 数据库表结构生成的现状与差距

**编辑器侧已有能力**（`packages/editor-plugins/`）：

编辑器内的 AI Chat Agent（`ai-chat-agent`）已具备数据库表结构操作能力，采用 planner-specialist 架构：

- **model-specialist 角色**：专职处理数据库模型任务，拥有独立的 `DatabaseCompositionSkill`
- **4 个数据库工具**：
  | 工具 | 功能 |
  |------|------|
  | `list_database_documents` | 列出所有数据库文档 |
  | `read_database_document` | 读取指定数据库文档 |
  | `replace_database_document` | 整库级替换 |
  | `modify_database_document` | JSON Path 级别修改 |
- **ER 图编辑器**（`database-er` 插件）：完整的可视化 ER 设计器，基于 React Flow，支持：
  - `DatabaseERDocument` 类型：表节点（`TableNode`）、列定义（`ColumnDef`）、关系边（`RelationEdge`）、分组（`DatabaseGroup`）
  - 多数据库类型：MySQL、Oracle、PostgreSQL、SQL Server
  - DDL 语句生成、本地/远程对比同步
  - 列属性：主键、外键、非空、自增、默认值、注释

**核心 ai-api 的差距**：

核心 Shenbi Agent（`apps/ai-api`）目前完全没有表结构生成能力：
1. **无 tableDesigner 意图**：`AgentIntent` 仅支持 `schema.create | schema.modify | chat`，无 `table.create` 或 `table.modify`
2. **无 TableDesigner Orchestrator**：编排层无数据库相关编排器
3. **无 DatabaseERDocument 工具**：Tool 注册表中无数据库文档操作工具
4. **无表结构规划能力**：不能从需求文档或页面 Schema 推导表结构
5. **无跨产物联动**：页面生成和表结构生成是完全独立的流程，无法自动对齐字段

**两套系统的关系**：

```
编辑器 AI Chat Agent（ai-chat-agent）     核心 Shenbi Agent（ai-api）
┌─────────────────────────────┐          ┌─────────────────────────────┐
│ planner → specialist 架构    │          │ intent → orchestrator 架构   │
│                             │          │                             │
│ ✅ page-specialist          │    vs    │ ✅ PageBuilder Orchestrator  │
│ ✅ api-specialist           │          │ ✅ Modify Orchestrator       │
│ ✅ model-specialist         │          │ ✅ Chat Orchestrator         │
│ ✅ cleanup-specialist       │          │ ❌ 无 table/api/workflow     │
│                             │          │                             │
│ 通用对话式，逐步工具调用      │          │ 结构化管线，高质量单页面生成   │
│ 可操作多种文档类型            │          │ 专注 PageSchema 生成/修改     │
└─────────────────────────────┘          └─────────────────────────────┘
```

编辑器侧的 AI Chat Agent 是通用的多文档操作代理，而核心 ai-api 是专注于高质量页面生成的结构化管线。未来 tableDesigner 需要在核心 ai-api 中实现结构化的表结构生成管线，而非仅依赖编辑器侧的通用对话式操作。

---

## 8. 未来扩展方向

### 8.1 多页面生成（multi-page）

**现状**：`AgentScope` 类型已定义 `'multi-page'`，意图分类支持 scope 输出，但无对应 orchestrator。

**扩展方案**：
```
1. 新增 ProjectPlanOrchestrator
   - 输入：项目级需求描述
   - 输出：ProjectPlan { pages: PagePlan[], navigation: NavConfig }
2. 复用现有 PageBuilder 逐页生成
3. 新增页面间导航和数据流配置
4. 新增全局状态管理（跨页面共享数据）
```

### 8.2 数据库表结构生成（tableDesigner）

**目标**：AI 根据需求文档或已生成的页面 Schema，自动生成 `DatabaseERDocument`（表结构、列定义、关系、分组），并作为 API 业务流（optflow）生成的输入。

**现有基础**：
- `DatabaseERDocument` 类型体系已完备（`database-er/src/types.ts`）
- `ColumnDef` 支持完整列属性：name, type, isPrimaryKey, isForeignKey, comment, notNull, autoIncrement, defaultValue
- `RelationEdge` 支持 4 种关系：1:1, 1:N, N:1, N:N
- 编辑器侧 `DatabaseCompositionSkill` 已有 Prompt 模板和规范化逻辑
- `normalizeDatabaseDocument()` 已有文档校验和修复能力

**核心 ai-api 扩展方案**：

```
┌─ 新增意图 ──────────────────────────────────────────────────┐
│  AgentIntent += 'table.create' | 'table.modify'             │
│  classifyIntent 增加表结构相关关键词识别                       │
└──────────────────────────────────────────────────────────────┘
         │
         ▼
┌─ 新增 TableDesigner Orchestrator ───────────────────────────┐
│                                                              │
│  输入来源（三种模式）：                                        │
│  ① 需求文档驱动：用户描述业务需求 → 推导表结构                  │
│  ② 页面驱动：从已生成的 PageSchema 反推表结构                   │
│     - Table.columns → 数据表字段                              │
│     - Form.Item 字段 → 数据表字段                             │
│     - 筛选条件 → 索引建议                                     │
│  ③ 混合驱动：需求 + 页面 Schema 综合推导                       │
│                                                              │
│  执行流程：                                                   │
│  1. planTableSchema — 表结构规划                              │
│     输出：TablePlan {                                         │
│       databaseType: DatabaseType,                             │
│       tables: Array<{                                         │
│         tableName, comment, columns: ColumnDef[],             │
│         primaryKey, indexes?                                  │
│       }>,                                                     │
│       relations: Array<{                                      │
│         from, to, type: RelationType, foreignKey              │
│       }>,                                                     │
│       groups: DatabaseGroup[]                                 │
│     }                                                         │
│  2. validateTablePlan — 表结构校验                             │
│     - 主键完整性、外键引用有效性                                │
│     - 字段类型合法性（按 databaseType）                         │
│     - 命名规范（大写下划线 or 小写下划线）                       │
│     - 关系一致性                                               │
│  3. buildDatabaseERDocument — 组装为 DatabaseERDocument        │
│     - 自动计算节点布局位置                                     │
│     - 生成 edges（关系线）                                     │
│     - 分配 groups                                             │
│  4. normalizeDatabaseDocument — 复用现有规范化逻辑              │
│                                                              │
└──────────────────────────────────────────────────────────────┘
```

**与其他生成能力的联动关系**：

```
需求文档 ──→ 多页面生成（multi-page）──→ PageSchema[]
    │                                        │
    │                                        ▼
    ├──────→ tableDesigner ←──── 页面字段反推
    │              │
    │              ▼
    │        DatabaseERDocument
    │              │
    │              ▼
    └──────→ API 业务流生成（optflow）
    │              │
    │              ▼
    └──────→ 工作流生成（workflow）
```

**关键设计决策**：
- 表结构生成应复用 `DatabaseERDocument` 类型，与现有 ER 编辑器无缝对接
- 从页面反推表结构时，需要解析 Table.columns（dataIndex → 字段名，title → 注释）和 Form.Item（name → 字段名，label → 注释，rules → 约束）
- 生成的表结构应包含审计字段（create_time, update_time, creator, updater）和逻辑删除字段（is_deleted）
- 支持增量修改：在已有 DatabaseERDocument 上新增表或字段，而非每次全量重建

### 8.3 API 业务流生成（optflow）

**目标**：AI 生成 Gateway 接口定义（`GatewayDocumentSchema`），编排 API 业务流节点

**现有基础**：
- 编辑器侧 `api-specialist` 已有 `GatewayCompositionSkill`，定义了 Gateway 文档结构和节点契约
- Gateway 文档类型：`{ id, name, type: "api-gateway", meta, nodes, edges }`
- 节点类型：start, end, query, update, sql-query, sql-write, sql-run, script, data-definition 等
- 编辑器侧已有 `list_gateway_node_contracts` / `read_gateway_node_contracts` 工具

**与 tableDesigner 的关系**：
- tableDesigner 生成的 `DatabaseERDocument` 提供表结构元数据
- optflow 根据表结构自动生成 CRUD Gateway：
  - 查询接口：`query` 节点 → SELECT 对应表
  - 新增接口：`update` 节点（updateType: "new"）→ INSERT 对应表
  - 修改接口：`update` 节点（updateType: "update"）→ UPDATE 对应表
  - 删除接口：`update` 节点（updateType: "delete"）→ DELETE 对应表
- 表的列定义决定接口的请求参数和返回字段

**扩展方案**：
```
1. 新增 OptFlowOrchestrator
2. 定义 OptFlowPlan 类型（Gateway 端点、节点编排、参数映射）
3. 输入：DatabaseERDocument（表结构）+ 业务需求描述
4. 输出：GatewayDocumentSchema[]（一请求一文件）
5. 生成的 Gateway 自动绑定到页面 dataSources / callGateway
```

### 8.4 工作流生成（workflow）

**目标**：AI 生成工作流定义（FlowInfo, NodeInfo）

**扩展方案**：
```
1. 新增 WorkflowOrchestrator
2. 定义 WorkflowPlan 类型（节点、连线、条件、角色）
3. 与后端 Workflow 模块对接
4. 可视化工作流编辑器集成
```

### 8.5 数据源智能绑定

**目标**：生成页面时自动配置 dataSources 和数据绑定

**扩展方案**：
```
1. 接收后端 API 元数据（端点、参数、返回结构）
2. planPage 阶段规划数据源
3. generateBlock 阶段生成带数据绑定的组件
4. Table columns 自动匹配 API 返回字段
5. Form fields 自动匹配 API 参数
```

### 8.6 ActionChain 智能生成

**目标**：为按钮、表单提交等事件生成完整的 ActionChain

**现有基础**：Schema 类型系统已定义 25+ 种 Action 类型（setState, fetch, navigate, message, validate 等）

**扩展方案**：
```
1. 在 block 生成 Prompt 中增加 ActionChain 契约
2. 常见模式模板化：
   - 表单提交：validate → fetch → message → navigate
   - 删除确认：confirm → fetch → message → setState
   - 搜索：setState → fetch
3. 与 dataSources 联动
```

---

## 9. 优化建议清单

### 9.1 短期优化（1-2 周）

| 优先级 | 建议 | 预期收益 |
|--------|------|---------|
| P0 | **扩展质量评估规则**：覆盖 Form、Detail、Chart 等更多场景 | 减少低质量输出 |
| P0 | **Block 间数据一致性**：筛选字段与表格列自动对齐 | 提升页面可用性 |
| P1 | **增加 Prompt 缓存**：相同组件契约部分缓存，减少 token 消耗 | 降低成本 30%+ |
| P1 | **优化 JSON 输出**：对支持的模型启用 structured output / JSON mode | 减少容错解析依赖 |
| P2 | **内存持久化**：将对话历史存储到 Redis 或数据库 | 服务重启不丢失上下文 |

### 9.2 中期优化（1-2 月）

| 优先级 | 建议 | 预期收益 |
|--------|------|---------|
| P0 | **tableDesigner 核心管线**：在 ai-api 中实现 TableDesigner Orchestrator，支持需求驱动和页面驱动两种模式生成 `DatabaseERDocument` | 补齐表结构生成能力，打通数据层 |
| P0 | **数据源绑定**：生成页面时自动配置 dataSources | 页面可直接运行 |
| P1 | **页面→表结构反推**：解析 PageSchema 中 Table.columns 和 Form.Item 自动推导表字段、类型、约束 | 页面和数据模型自动对齐 |
| P1 | **ActionChain 生成**：为交互事件生成完整操作链 | 页面具备业务逻辑 |
| P1 | **多轮迭代优化**：支持 2-3 轮质量迭代而非单次重试 | 复杂场景质量提升 |
| P1 | **组件契约自动生成**：从 Ant Design 源码自动提取契约 | 降低维护成本 |
| P2 | **A/B 测试框架**：系统性对比 Prompt 策略和模型效果 | 数据驱动优化 |
| P2 | **生成结果评分系统**：用户反馈 + 自动评分 | 持续改进质量 |

### 9.3 长期规划（3-6 月）

| 优先级 | 建议 | 预期收益 |
|--------|------|---------|
| P0 | **多页面生成**：实现 ProjectPlanOrchestrator | 支持完整应用生成 |
| P0 | **optflow 生成**：实现 OptFlowOrchestrator，以 DatabaseERDocument 为输入自动生成 CRUD Gateway | 前后端一体化生成 |
| P0 | **全链路联动**：需求 → 表结构 → API 业务流 → 页面，四层产物自动对齐 | 一句话生成完整业务模块 |
| P1 | **工作流生成**：与 Workflow 模块集成 | 业务流程自动化 |
| P1 | **tableDesigner 增量修改**：支持在已有 DatabaseERDocument 上增量添加表/字段/关系 | 迭代式数据建模 |
| P1 | **增量修改优化**：基于 diff 的精确修改而非全量替换 | 保留用户手动修改 |
| P2 | **表结构质量评估**：命名规范检查、范式分析、索引建议、冗余字段检测 | 提升数据模型质量 |
| P2 | **多模态输入**：支持截图/设计稿 → 页面生成 | 设计到代码的桥梁 |
| P2 | **自学习机制**：从用户修改中学习偏好 | 个性化生成质量提升 |

---

## 附录：组件目录概览

### 运行时组件分组（7 组，~40 个组件）

| 分组 | 组件 |
|------|------|
| layout-shell | Container, Space, Row, Col, Flex, Divider |
| typography | Typography.Title, Typography.Text, Typography.Paragraph |
| actions | Button |
| filters-form | Form, Form.Item, Input, Select, DatePicker, DatePicker.RangePicker |
| feedback-status | Alert, Tag, Progress, Badge, Badge.Ribbon, Empty, Result |
| data-display | Avatar, Card, Statistic, Table, Descriptions, Tabs, Timeline, Drawer |
| navigation | Breadcrumb, Pagination, Steps |
| charts | Chart.Line, Chart.Column, Chart.Bar, Chart.Area, Chart.Pie, Chart.Gauge |

### 知识库扩展组件（12 组，~60 个组件）

| 分组 | 组件 |
|------|------|
| advanced-form | AutoComplete, Cascader, Checkbox, ColorPicker, InputNumber, Mentions, Radio, Rate, Slider, Switch, TimePicker |
| extended-feedback | Popconfirm, Popover, Skeleton, Spin, Tooltip |
| identity | Avatar, Avatar.Group |
| disclosure | Collapse, Collapse.Panel |

### 页面骨架模板

| 页面类型 | 推荐区域 | 布局模式 |
|---------|---------|---------|
| dashboard | header → filter → kpi-row → (chart\|table) + side | KPI 全宽 → 主内容 16-18 + 侧边 6-8 |
| list | header → filter → table | 全宽堆叠 |
| form | header → form-body → actions | 全宽堆叠 |
| detail | header → detail-info → (table\|timeline) | 全宽堆叠 |
| statistics | header → kpi-row → chart → table | KPI 全宽 → 图表区域 |
| custom | 自由布局 | 4 种自由布局模式 |

### 自由布局模式

| 模式 | 说明 | 列分割 |
|------|------|--------|
| main-with-side-info | 主内容 + 侧边信息 | 16-18 / 6-8 |
| summary-then-detail | 顶部摘要卡片 + 底部详情 | 全宽 |
| split-context-and-data | 左侧文本/表单 + 右侧表格/数据 | 12/12 或 10/14 |
| master-detail-split | 左侧紧凑列表 + 右侧详情标签页 | 7-8 / 16-17 |
