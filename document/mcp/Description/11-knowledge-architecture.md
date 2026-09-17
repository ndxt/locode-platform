# 11 · AI 知识供给的三层架构现状与差距

> **状态（2026-09-16 复核）**：现状文档——三个领域的四大差距结论（无 schema 查询接口 / 无定义级校验接口 /
> 无表达式目录接口 / 四份真相无对账）至今全部成立。以下细节已过期并就地修订：①第 1 层路径已迁至
> `document/shenbi/Description/prompt/`（2026-09-14，原 `document/ai-prompt/prompt/`）；②第 2 层技能库现为
> 9 个 `locode-*` 技能包（locode / -api / -application-map / -db / -flow / -menu / -mobile / -ontology / -page），
> 经 `@locode2/skills` npm 包分发；③流程元数据查询已从 `FlowDefineImpl` 拆出至
> `FlowDefinitionMetadataServiceImpl`（`listInsideUnitExp` 仍为 5 个硬编码示例——该结论仍成立；RO/BJ 角色
> roleTypes 已含、roles 明细仍缺）；④"64 个算子"等基线数字需重新清点。

> 本文档梳理：AI agent 生成编排/表结构/流程时，"知识从哪来、在哪校验、与后端真相差多远"。这是 [10-生成能力提升方案](./10-generation-capability-proposal.md) 的事实依据。

## 全景：三层知识供给

```
┌──────────────────────────────────────────────────────────────────┐
│  第 1 层：静态规范文档  document/shenbi/Description/prompt/        │
│    expressionUsage / JSONTransformer / optNodeCallParams /         │
│    tableDesignJson / roleFormula / funcDesc / functionUsage ...    │
│    —— 人工编写，声明"以后端测试为准"，但人工同步                    │
└──────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────┐
│  第 2 层：技能库  locode-www/skills/{locode,locode-api,locode-db..} │
│    SKILL.md（工作流程 + Hard Rules）                               │
│    references/（schema、recipes、nodes/*.md、examples）            │
│    scripts/（validate-*.mjs 离线校验、generate-*-refs.mjs 生成）  │
│    —— nodes/*.md 由前端 TS 契约【构建期生成】                      │
└──────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────┐
│  第 3 层：动态 MCP 工具  locode-mcp + locode-bridge                 │
│    context.get / db.read_context / file.read|search /              │
│    artifact.diff|validate|stage|commit / gateway.run / flow.* ...  │
│    —— 运行时拉取 live 上下文 + 暂存/提交，连接 Java 后端           │
└──────────────────────────────────────────────────────────────────┘
                          ▲
                          │  四份"真相"无自动对账
   ┌──────────────────────┴───────────────────────────────┐
   │  Java 后端实现（真正的执行真相）                       │
   │   DDE: BizOptFlowImpl.allOperations（~80 算子，私有）  │
   │        OptNodeParamUtil（__type__ 参数解析）          │
   │   Workflow: FlowEngineImpl（分配/路由）+ 权限编译器    │
   │   Resource: TableStruct/MetaTable（表结构/元数据）    │
   └────────────────────────────────────────────────────────┘
```

## 三个生成领域的契约来源与校验现状

### 领域 1：API 编排（Gateway / OptFlow / DDE）

| 维度 | 现状 | 文件/位置 |
|---|---|---|
| 算子类型清单 | ~80 个注册在私有 `HashMap`，运行时才有，**无查询接口** | `BizOptFlowImpl.java:64` `allOperations` |
| 算子注册 | 4 个 register bean 分组注册（data/logic/file/system/workflow） | `engine/bizopt/*/A*Register.java` |
| 参数契约 | 硬编码在每个 `*Operation.runOpt()`（如 join 必填 `primaryKeyMap`） | `JoinDataOperation.java:49` |
| `callParams` 值编码 | `__type__` 信封语法只在 `OptNodeParamUtil.fetchValue()` | `OptNodeParamUtil.java:29` |
| 前端契约（机器可读） | `GatewayNodeContract`：props/ports/enum/default，**但仅前端构建期用** | `packages/schema/contracts/gateway/nodes/*.ts` |
| 技能库 nodes 文档 | 由前端 TS 契约**构建期生成** | `skills/locode-api/scripts/generate-api-node-refs.mjs` |
| fixtures | ~90 个 `nodeCallParams/*.json` 示例 | `packages/schema/contracts/gateway/fixtures/nodeCallParams/` |
| 校验 | ① 运行时逐节点抛错；② 未知类型仅执行时报 `dde.613`；③ 前端 Node 脚本 `validate-flow-json.mjs`；**④ 无后端定义级校验接口** | `BizOptFlow.java:17` 留 TODO |

**差距**：AI 想可靠生成一个合法 OptFlow，需要"算子清单 + 每算子参数 schema + `__type__` 语法 + 整图规则校验"，后端**全部不提供为可查询接口**，只能靠技能库（其真相又来自前端 TS，与 Java 无对账）。

### 领域 2：数据库表结构（ER / 元数据）

| 维度 | 现状 | 文件/位置 |
|---|---|---|
| 表设计 JSON | `tableDesignJson` 含 moduleInfo/tables/relations，**不含 columns** | `tableDesignJson.md`；字段在 `F_TABLE_STRUCT` |
| 字段模型 | `TableStruct` / `MetaColumn`，字段类型枚举 string/integer/.../enum | `resource/po/TableStruct.java`、`MetaColumn.java` |
| publish 管线 | 预览 SQL → 发布单表/模块/库；`syncToMetadata=true` 同步 MetaRelation | `TableDesignController.java`（`/res/table/publish/sql/{id}`、`/publish/{id}`、`/publishModule/{moduleId}`） |
| `fieldType`/命名/约束规则 | 仅 markdown | `tableDesignJson.md`、`skills/locode-db/references/*.md` |
| MCP 工具 | list_resources / read_context / read_table_data / create_draft_table / save_draft_table_columns / preview_publish_table_sql / publish_table | `locode-bridge/locodeDatabaseMcpTools.ts`、`locode-mcp` |
| 校验 | 离线 `validate-db-json.mjs` + 人工 checklist；**无后端元数据级生成校验接口** | `skills/locode-db/scripts/` |

**差距**：`fieldType` 枚举、命名规则、约束规则、`defaultValue` 语义无机器可读来源；publish 前缺少"元数据定义是否合法"的后端校验（现在只有 SQL 预览）。

### 领域 3：工作流（流程图 + 任务分配/权限）

| 维度 | 现状 | 文件/位置 |
|---|---|---|
| 流程模型 | `FlowInfo` + 规范化的 `NodeInfo`（节点）+ `FlowTransition`（边） | `workflow/po/{FlowInfo,NodeInfo,FlowTransition}.java` |
| 节点类型 | A 起始 / C 业务 / D 自动 / E 同步 / F 结束 / R 路由 / S 子流程 | `NodeInfo.java:38` |
| 路由/分支 | router 节点的转移条件用 `VariableFormula` 求值，`else` 兜底 | `FlowEngineImpl.java:1100` `selectTransitions` |
| 任务分配 | `roleType`+`roleCode`/`unitExp`/`powerExp`；运行时 `calcNodeOptUserAndUnit` 解析 | `FlowEngineImpl.java:440` |
| 权限表达式语法 | `D/DT/DL/DN/DW/rel/GW/XZ/RO/R/U/UT/UL/UW` + `\|\| && ! S()` + 机构子表达式 | `framework/userunitengine/InnerUserUnitFilterCompileEngine.java`、`SysUserFilterEngine.java`、`SysUnitFilterEngine.java` |
| 元数据接口 | `/flow/define/{nodeTypes,optTypes,roleTypes,roles,insideUnitExp}`，**仅返回 `{code:标签}`** | `FlowDefineImpl.java:360` |
| 上下文变量 | 仅 5 个硬编码示例（`D(P)/D(F)/D(C)/...`） | `FlowDefineImpl.java:445` |
| 校验 | `checkFormula`（仅通用语法）；`validateRolesExp`/`validateUnitsExp` **存在但未暴露 REST**；**无整图流程校验** | — |

**差距**：节点配置 schema、权限表达式结构化语法、上下文变量字典、整图校验、权限表达式专用校验——AI 全靠 `roleFormula.md` 等手写文档背诵。`RO`（系统角色）和 `BJ`（办件角色）在 `/flow/define/roles` 里还是**注释掉的**，无法枚举全部合法 `roleCode`。

> 注意：`document/ai-prompt/workflow/` 下的 `ApproveFlowEngine.md`/`RuleFlowEngine.md`/`AIWorkFlow.md` 描述的是**未实现的未来重构**（`opt_flow_*`/`rule_flow_*` 表、`OptFlowEngine` 等在代码中不存在），不要当作当前后端真相。当前是基于 `F_FLOW_*` 表的图/状态机引擎。

## 跨领域的共性差距（提升的着力点）

1. **无算子/节点/字段的机器可读 schema 查询接口** —— 三个领域都缺。
2. **无生成前的"定义级"校验接口** —— 编排、流程、权限表达式都缺；现有校验要么运行时、要么前端脚本、要么未暴露。
3. **表达式/函数/权限/上下文变量无结构化目录** —— 全是手写 markdown + Swagger 散文。
4. **四份真相无对账**（Java 实现 / 前端 TS 契约 / markdown / fixtures）—— 漂移风险持续累积。
5. **校验前置缺失导致提示词膨胀** —— SKILL.md 用大段 Hard Rules（端口 id 表、`output` vs `result` 等）人工弥补机器校验的缺位。

## 现有可复用资产（降低实施成本）

- 后端：`DataOptStep` 图解析、`OptNodeParamUtil` 参数解析、`validateRolesExp`/`validateUnitsExp`、`VariableFormula.checkFormula`、`/dde/runDraft` 草稿执行、`EmbedFunc` 函数注册表。
- 前端：`packages/schema/contracts/gateway` 完整的节点契约（props/ports/enum/default）、`generate-*-refs.mjs` 生成器、`validate-*.mjs` 校验脚本。
- MCP：`locode-mcp` 的 stage/commit/validate/diff 管线、`locode-bridge` 的工具注册模式。
