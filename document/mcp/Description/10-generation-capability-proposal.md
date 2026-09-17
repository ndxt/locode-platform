# MCP 生成能力提升方案

> **状态（2026-09-16 核实）：未实施**——三条主线（后端元数据查询接口 / 定义级校验接口 / MCP meta 工具族）在后端均无对应物
> （`/dde/meta/operations`、`/dde/draft/validate`、`/flow/define/validate`、`mcp__locode_meta__*` 等全部不存在，
> `checkFlowDef` 仍为 private、`validateRolesExp/validateUnitsExp` 仍未暴露 REST）。已落地的**相邻**事实：
> ①后端 `/dde/meta/mcp-tools*` 承接了"机器可读真相源"的工具描述维度（DDE API 侧，见
> `document/dde/Description/doc-mcp/`）；②技能规范分发改由 `@locode2/skills` npm 包承担。文中"64 个算子"等
> 基线数字需重新清点（接口名已变为 `BizOptFlowExecutor extends BizOptFlow`）。本文作为设计参考保留。

> 目标：让 AI agent 更好地生成 **API 编排服务（Gateway/OptFlow）**、**数据库表结构（ER/元数据）**、**工作流流程图**，以及其中的细节——JSON 格式转换、表达式生成、流程任务分配（权限表达式与权限引擎）等。
>
> 本方案基于对后端 Java 代码、`document/ai-prompt` 规范、`locode-www/skills` 技能库、`locode-www/packages/schema/contracts/gateway` 契约、以及 MCP 服务（`locode-mcp` + `locode-bridge`）的联合分析。
>
> 分析时间：2026-06-27

## 文档索引

- [README.md](../README.md) —— MCP 现状分析（基线）
- [01-architecture.md](./01-architecture.md) / [02-components.md](./02-components.md) / [03-improvements.md](../process/03-improvements.md) —— MCP 现状的架构、组成、工程改进
- **[10-generation-capability-proposal.md](./10-generation-capability-proposal.md)** —— 本方案：生成能力提升的总体设计（本文件）
- **[11-knowledge-architecture.md](./11-knowledge-architecture.md)** —— AI 知识供给的三层架构现状与差距
- **[12-execution-plan.md](../process/12-execution-plan.md)** —— 分阶段执行计划与任务清单

---

## 一、核心判断

当前 MCP 是"基于现有接口和现有文档"搭起来的，能跑通生成流程，但**生成质量受限于一个根本性的结构问题**：

> **AI 生成所依赖的"规范"与后端"真相"是脱节的、手工维护的、且无法在生成时被机器校验。**

具体表现为三层知识供给各有短板：

| 知识层 | 现状 | 关键问题 |
|---|---|---|
| **静态技能库** `locode-www/skills/` | 每个领域（db/api/flow/page/menu）有 SKILL.md + references + 校验脚本 | 节点契约由前端 TS（`packages/schema/contracts/gateway`）**构建时生成**，与 Java 后端实现**无自动对账**；表达式函数、权限语法靠手写 markdown |
| **静态规范** `document/ai-prompt/prompt/` | 表达式、JSONTransformer、表设计、权限公式等规范 | 质量较高且声明"以后端测试为准"，但仍是**人工同步**，后端改了不会自动反映 |
| **动态 MCP 工具** `locode-mcp` + `locode-bridge` | 提供 live context、validate、stage、commit、gateway run | **缺三类关键能力**：① 节点/算子的机器可读 schema 查询；② 生成前的"定义级"校验（编排图/流程图/权限表达式）；③ 表达式/函数/权限/上下文变量的目录查询 |

后端侧的根因（来自代码分析）：

- **编排（DDE/OptFlow）**：约 80 个算子类型注册在 `BizOptFlowImpl.allOperations`（私有 `HashMap`，运行时才有），**没有任何接口列出算子类型或其参数 schema**；`callParams` 的参数契约硬编码在每个 `*Operation.runOpt()` 里；**没有"发布前校验编排定义"的接口**（`BizOptFlow.java:17` 留着 TODO `//添加业务逻辑定义格式检查接口？`）。
- **表结构**：`tableDesignJson` 里**不含字段（columns）**，字段在 `F_TABLE_STRUCT` 表中按需取；`fieldType` 枚举、命名规则、约束规则只在 markdown 里；publish 前没有元数据级校验接口。
- **工作流**：节点类型/路由类型/角色类型有字典接口（`/flow/define/nodeTypes` 等），但**只返回 `{code: 标签}`**，没有"每种节点需要哪些字段/哪些必填"的 schema；权限表达式语法（`D()/GW()/XZ()/U()/S()...`）只存在于 Java 递归下降编译器 + markdown + Swagger 描述里，**没有结构化的语法/函数/上下文变量目录接口**；`validateRolesExp`/`validateUnitsExp` 在代码里存在但**未暴露为 REST**；**没有"整图校验流程定义"的接口**。

## 二、提升的总体思路

把"让 AI 猜得更准"升级为"**让后端成为机器可读的真相源，并在生成回路里强制校验**"。三条主线：

### 主线 A —— 后端补齐"元数据查询"接口（让规范可查询、可对账）

为三个领域各补一组**只读元数据接口**，把今天散落在 Java 常量/Javadoc/前端 TS 里的"算子/节点/字段/表达式/权限"契约统一序列化出来：

1. **算子类型目录**（DDE）：`GET /dde/meta/operations` 返回 ~80 个算子的 `nodeType`、分类、显示名、`callParams` 参数 schema（名称/类型/必填/枚举/默认）、输入输出端口。来源可以是把 Java 端 `BizOperation` 升级为可自描述（推荐），或把前端 TS 契约在构建期导出为后端可服务的 JSON。
2. **流程节点配置 schema**（Workflow）：`GET /flow/meta/nodeSchemas` 返回每种 `nodeType`（C/D/E/F/R/S）必需/可选字段、router 子类型规则、多实例/会签字段约束、任务分配字段（`roleType`/`roleCode`/`unitExp`/`powerExp`）的取值约束。
3. **表结构契约**（DB）：`GET /res/meta/tableDesignSchema` 返回 `fieldType` 枚举、命名规则、约束规则、`defaultValue` 语义、relation 规则等（把 `tableDesignJson.md` 的规则结构化）。
4. **表达式/函数/权限/上下文变量目录**（跨领域）：
   - `GET /dde/meta/functions` —— 表达式内置函数 + 扩展函数目录（从 `EmbedFunc`/`DataSetOptUtil.extendFuncs` 反射导出，取代手写 `funcDesc.md`）。
   - `GET /flow/meta/roleExpressionSpec` —— 权限表达式语法（原子 `D/DT/DL/.../U/UT`、组合算子 `||/&&/!/S()`、`D()` 内机构子表达式、`R(rank±N)` 等）的结构化描述。
   - `GET /flow/meta/contextVariables` —— 上下文变量字典（`N`/`U`/`P`/`F`/`L`/`C`/`cursor` 等），替代目前只有 5 个硬编码示例的 `listInsideUnitExp`。

### 主线 B —— 后端补齐"定义级校验"接口（让生成结果可在提交前验证）

1. **编排校验**：`POST /dde/draft/validate`（兑现 `BizOptFlow.java:17` 的 TODO）。复用 `DataOptStep` 解析图，做结构检查（唯一 start、branch 必须有条件/`else`、cycle 与 finishCycle 配对、`P` 边引用存在、`callModule.optApiId` 可解析）+ 逐节点 `callParams` 参数 schema 校验，**不实际执行**。
2. **流程定义校验**：`POST /flow/define/validate`。整图可达性、每个分支转移有条件、每个 `C` 节点有可解析的分配、子流程 `subFlowCode` 存在、多实例/会签字段齐全。
3. **权限表达式校验**：`GET /flow/define/checkRoleFormula?formula=`。暴露已存在但未开放的 `SysUserFilterEngine.validateRolesExp` / `validateUnitsExp`（区别于只做通用 `VariableFormula` 语法的 `checkFormula`）。

### 主线 C —— MCP + 技能库消费这些接口（让 AI 在回路里用上）

1. 在 `locode-mcp` 与 `locode-bridge` 中新增只读工具：
   - `mcp__locode_meta__list_operations` / `mcp__locode_meta__get_node_schema`
   - `mcp__locode_meta__list_functions` / `mcp__locode_meta__role_expression_spec` / `mcp__locode_meta__context_variables`
2. 把现有 `mcp__locode_artifact__validate`（目前是 schema 校验）升级为**调用后端定义级校验接口**，让 validate 反映后端真相而非前端 schema。
3. 新增 `mcp__locode_flow_def__validate`（流程定义）和 `mcp__locode_role__check_formula`（权限表达式）工具。
4. **技能库 references 改为从后端元数据接口生成**（或构建期对账）：`generate-api-node-refs.mjs` 当前从前端 TS 契约生成；改/补一条从 `GET /dde/meta/operations` 拉取的路径，并在 CI 里对账 Java 实现与前端契约，消除漂移。

## 三、为什么这样做（专业判断）

- **根除漂移**：编排算子今天有"Java 实现 / 前端 TS 契约 / markdown 文档 / fixtures"四份真相，无自动对账。让后端可查询 + CI 对账，是减少"AI 生成的参数后端不认"这类错误的根本手段。
- **生成-校验闭环**：AI 生成的最大价值损耗在"看起来对、跑起来错"。SKILL.md 里大段 `Hard Rules`（如 api skill 的端口 id 表、`script` 用 `output` 不是 `result`）正是缺乏机器校验时的"用文字打补丁"。把校验前移到提交前，能把这些规则从"提示词负担"变成"接口返回的错误"。
- **复用已有资产**：后端已具备 `DataOptStep` 图解析、`validateRolesExp`、`checkFormula`、`/dde/runDraft` 等基础，多数校验是"包装暴露"而非从零实现，工作量可控。
- **渐进、不破坏**：全部新增为只读/校验接口，不改运行时执行路径；MCP 工具增量添加，技能库向后兼容。

## 四、预期收益

- 编排/流程/表结构生成的"一次成型率"显著提升，减少 stage→commit→run 反复试错。
- 权限表达式、任务分配、表达式函数等"高细节、易错"环节，从"靠文档背诵"转为"靠接口查询 + 校验"。
- SKILL.md 中相当一部分 `Hard Rules` 可下沉为接口契约/校验，缩短提示词、降低 token、提升稳定性。
- 后端成为单一真相源，前端契约、技能库 references、MCP 工具三者自动对齐。

> 详细的知识架构现状见 [11-knowledge-architecture.md](./11-knowledge-architecture.md)，分阶段任务见 [12-execution-plan.md](../process/12-execution-plan.md)。
