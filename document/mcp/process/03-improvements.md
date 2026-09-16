# 03 · 可提升点与改进建议

> 按"影响 × 紧迫度"分级。每条标注涉及文件/行号，便于后续逐项立项讨论。
>
> **状态复核（2026-09-16，按当前代码）**：
> - **P1-#5 运行时 schema 校验 → 已实施**：`toolInputValidation.ts`（Ajv 按 `LOCODE_ARTIFACT_TOOLS` 的 inputSchema 强制校验，server CallTool 首行调用，错误为含 sha256 指纹的结构化 diagnostic）。
> - **P2-#10 stage 进程内易失 → 已实施**：`StageRepository` 抽象 + `FileStageRepository` 磁盘持久化 + bridge 侧 `indexedDbStageRepository.ts`（menu/file_operation stage 已自称 "durable stage"）。
> - **P2-#7 隐藏分页上限 → 已修复**：`fetchAllRows` 循环取满 totalRows，上限提至 50 万行且**超限抛错** `'Incomplete application artifact inventory'`（不再静默截断）；menuService 中重复的 fetchAllRows 已删除。
> - **P0-#1 菜单级联提交 → 实现已重写**：`commitMenuPlan` 现为 delete→create→update 三个平铺循环、走通用 `/app/module` 端点，原文所述"清理角色权限→回收资源→回收隐藏 API→删除模块"深度级联**已不存在**；仍非事务但风险面大减，原文风险描述失效。
> - **P0-#2 权限作用域过粗 → 未实施（作用域层面）**：`permissions.ts` 仍把非文件工具归 'tool' 作用域；但逐工具权限确认已大幅加强（runtimeTools 8+ 个 commit/run/save 类工具弹窗确认 + `db__update_metadata_columns`/dictionary 写入双闸门）。
> - **P2-#8 手写 WebSocket → 部分改善**：已补入站帧解析（`readClientFrame`）、close 帧处理、状态限流窗口；仍为手写 RFC6455。
> - **P1-#3 artifactService 拆分 → 未做，债务加重**：2191 → 7638 行。
> - 其余条目（P1-#4 错误吞咽、P2-#9 生命周期清理、P3 测试/命名债）未逐项复核。

## 优先级总览

| 级别 | 主题 | 核心问题 |
|---|---|---|
| P0 | 菜单级联提交的事务安全 | 破坏性、非事务、无回滚 |
| P0 | 权限作用域过粗 | 破坏性工具与只读工具同闸门 |
| P1 | `artifactService.ts` 拆分 | 单文件 2191 行，混合 4 种职责 |
| P1 | 错误吞咽 → 静默截断 | `.catch(()=>[])` 把后端故障伪装成空 |
| P1 | 运行时 schema 未强制校验 | 声明的 inputSchema 与 handler 手工解析可能漂移 |
| P2 | 跨文件重复代码 | 分页/列提取/id 生成/工具函数多份实现 |
| P2 | 隐藏分页上限 | `pageNo<=20` 静默 1 万行天花板 |
| P2 | 手写 WebSocket | mcpStatusHub 自实现协议，维护风险高 |
| P2 | 生命周期清理 | 心跳 interval 不清理、无断开终态上报 |
| P3 | 测试覆盖缺口 | server handler / 文件树 copy-move / client 信封 |
| P3 | 硬编码与命名债 | 中文模块名魔法串、Codex 命名遗留、token 明文 |

---

## P0 —— 正确性/安全风险

### 1. 菜单级联提交不安全（最高风险）
`menuService.ts:117` `commitMenuPlan` 是一个**破坏性、多阶段、非事务**的级联：清理角色权限 → 回收资源 → 回收隐藏 API → 删除模块 → 创建 → 更新。中途失败会让后端处于半迁移状态且无回滚。

`applyMenuOperations`（`menuService.ts:488`，167 行）把 create/sort/delete/update/move 的校验、变更、预览构建揉在一次遍历里，圈复杂度高、无法独立测试。

**建议**：
- 返回逐步进度记录，部分失败时精确报告"已迁移到哪一步"；
- 提供 dry-run/确认回显；
- 用 `LocodeBackendError.status`/`code` 做错误分类，替换 `isMissingResourceError`（`menuService.ts:984`）对 `nullpointer`/`不存在` 等的**字符串匹配启发式**。

### 2. 权限作用域过粗
`locode-bridge/permissions.ts` 把所有 `mcp__*` 工具归入通用 `tool` 作用域，于是"允许 tool"会**静默放行破坏性的 `publish_table`**（发布物理表）。虽然每个工具仍会触发 `permissionChannel.request`，但 `allowAllPermissions`（`runtimeHost.ts:135`）可绕过。

**建议**：为 publish/sync/commit 等破坏性操作单设作用域（如 `publish`/`migrate`），与只读工具区隔。

---

## P1 —— 架构与健壮性

### 3. 拆分 `artifactService.ts`（最高价值重构）
2191 行同时承担：公共门面、暂存引擎、artifact 写入/发布、**整套共享文件树 VFS 引擎**（manifest 读取/规范化/写回、目录合成、子树拷贝、剪枝、墓碑、显示路径，约 1382–2191 行）、MCP 心跳/状态上报（1022–1128）。

**建议**：
- 抽出 `sharedFileTree.ts`（~800 行文件树自由函数）；
- 抽出 `mcpStatus.ts`（心跳/状态）；
- 门面收缩为纯编排。

### 4. 收窄错误吞咽
context/resource 加载里大量 `.catch(()=>[]/undefined)`（`databaseService.ts:27`、`flowRuntimeService.ts:45,47`、`artifactService.ts:280,968,1006`）把真实后端故障伪装成"空结果"，导致 LLM 基于**静默截断的上下文**生成。

**建议**：区分"404/未找到 → 空"与"500/网络 → 上抛"，让 agent 不在残缺上下文上工作。

### 5. 用声明的 schema 驱动运行时校验
`executeLocodeArtifactTool` 返回 `Promise<unknown>` 并手工重新解析参数，**未对 `request.params.arguments` 按 `inputSchema` 校验**（SDK 不校验，handler 各自临时校验）。schema 与 handler 强制逻辑可能不一致（如 `list_instances` schema 为 `additionalProperties:true` 但 handler 直接透传）。core 侧两个 MCP 工具也是把 `unknown` 直接 cast。

**建议**：在 `CallTool` handler 引入轻量 JSON Schema 校验（如 ajv），或由 schema 生成 `readArtifacts`/`readMenuOperations`/`readFileOperations` 的解析逻辑。

---

## P2 —— 工程质量

### 6. 跨文件重复代码
- `fetchAllRows` 逐字重复（`artifactService.ts:602` 与 `menuService.ts:405`），含相同 `pageNo<=20` 上限；
- `extractTotalRows` 重复（`artifactService.ts:1505` / `menuService.ts:931`）；
- `getApplicationInfo` 两份实现 → 每次菜单操作两次 `/app/info` 往返；
- 列表提取两套不同键集：`extractList`（`utils.ts:44`）vs `extractBackendList`（`menuService.ts:913`）—— 潜在 bug 源；
- 三个 id 生成器：`createShortId` / `createId` / `createFallbackId`；
- `locode-bridge` 内 `asRecord`/`normalizeString`/`toolResult`/`createRequestId` 在 3+ 文件各自实现且细节不一致。

**建议**：把后端 helper 收到 `LocodeBackendClient` 或共享 `backendList.ts`；统一列提取键集；把已取的 `application`/`modules` 传入 `LocodeMenuService` 避免重复拉取；建立共享 `mcp-utils`。

### 7. 隐藏分页上限
`fetchAllRows` 的 `pageNo<=20` × `pageSize:500` = 静默 1 万行天花板，两处都有；资源/表列举硬编码 `pageSize:500`（`databaseService.ts:126,135,141,152`）。大应用上可能静默丢 artifact/草稿。

**建议**：循环取尽，或返回 `truncated:true` 标志。

### 8. 手写 WebSocket
`mcpStatusHub.ts` 自实现 RFC6455 握手与帧编码（`encodeTextFrame`、close 帧检测），无入站帧掩码处理、无 ping/pong、无背压；64 位长度分支只写低 4 字节。是该子系统最高维护成本/风险点。

**建议**：换成成熟 WS 库（如 `ws`），或明确限定 JSON 单向推送的窄用例并补防御。

### 9. 生命周期清理
30s 心跳 `setInterval` 从不清理，仅靠 `unref`；无 transport `onclose`；断开时不 POST `connected:false`，shell 徽标要等 TTL 过期才熄灭。

**建议**：保存 interval 句柄并在 transport close 时清理；加 `onclose`/SIGTERM 路径上报终态 `connected:false`。

### 10. Stage 进程内易失
暂存仅存在于 spawning 进程的 `Map`，客户端 stage 后重连（新进程）会丢失，得到 "Unknown or expired stage"。

**建议**：显式文档化；或把 stage 持久化到已用于心跳的 `tableDesign.locodeIde` blob。

---

## P3 —— 收尾项

### 11. 测试覆盖缺口
- `createLocodeMcpServer` 的 CallTool/ListTools handler（含 `isError` 路径）无测试；
- 文件树 copy/move 提交、`copySharedNodeSubtree`、`pruneEmptyDirectories`、墓碑处理基本无测试（仅测了 rename）；
- `client.ts` 信封错误分支（非零 code / `originMessage` / 非 JSON body）；
- `runtimeTools.ts` 权限拒绝路径；
- `locode-bridge` 的 DB/菜单工具与 workspace adapter 在该目录无测试。

### 12. 硬编码与命名债
- 中文内部模块魔法串：`内部文件模块（勿删）`/`内部流程模块（勿删）`/`内部资源模块（勿删）`（`artifactService.ts:646,1366`）既用于创建又用于显示路径过滤，任一处改名即破坏路径逻辑 → 应抽为共享常量（最好与后端契约共享）；
- 菜单常量 `MENU_PERMISSION_API_SUFFIX='show'`、`MAX_OPT_API_ID_LENGTH=32`（与后端 id 约束紧耦合）；
- 默认 `baseUrl=http://127.0.0.1`、默认客户端名 `Codex`、`statusScope='legacy'` 回退；
- `codex-mcp-setup.ts` 半改名遗留（文件名 `codex-`，导出 `Codex*`/`Locode*` 双别名），产品已是多客户端，命名易误导；
- token 明文落入 shell 历史/配置文件（产品有意，但值得在改进讨论中评估更安全的下发方式，如短期一次性 token）。

### 13. 两套 "MCP" 概念易混淆
真实 MCP stdio server（`locode-mcp`，外部 CLI 消费）vs 内部 runtime 的 skill-facade `McpAdapter`（web-api `/api/agent/mcp/resources`）。建议在文档/命名上明确区分，避免后续误把 facade 当成到 `locode-mcp` 的桥接。

---

## 建议的讨论切入顺序

1. 先定 **P0**（菜单提交事务安全 + 权限作用域）—— 直接关系数据安全；
2. 再定 **P1-#3 拆分** 作为重构基线，后续 #4/#5 在拆分后落地更顺；
3. **P2** 作为持续清理项并入日常；
4. **P3** 随手补齐。
