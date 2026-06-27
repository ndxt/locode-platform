# 12 · 执行计划

> 配合 [10-生成能力提升方案](./10-generation-capability-proposal.md) 与 [11-知识架构现状](./11-knowledge-architecture.md)。
>
> 原则：**只读/校验接口优先，不动运行时执行路径；后端做真相源，MCP 与技能库做消费；每阶段可独立交付、独立验证收益。**

## 阶段总览

| 阶段 | 主题 | 产出 | 依赖 |
|---|---|---|---|
| P0 | 摸底与对账基线 | 算子/节点/字段真相清单 + 漂移报告 | 无 |
| P1 | 后端元数据查询接口 | 算子/节点/表/函数/权限/变量的可查询 schema | P0 |
| P2 | 后端定义级校验接口 | 编排/流程/权限表达式的提交前校验 | P1 |
| P3 | MCP 工具消费元数据+校验 | 新增 meta/validate 工具，升级 artifact.validate | P1、P2 |
| P4 | 技能库对账与瘦身 | references 从后端生成，CI 对账，Hard Rules 下沉 | P1、P3 |
| P5 | 表达式/权限生成专项 | 函数目录、权限表达式校验闭环、上下文变量 | P1、P2、P3 |

---

## P0 · 摸底与对账基线（1 个里程碑，低风险）

**目标**：先把"四份真相"对齐，量化漂移，避免在错的基线上盖楼。

- [ ] 导出 Java 端 `BizOptFlowImpl.allOperations` 全部 `nodeType` 键（运行期打印或静态扫描 register bean）。
- [ ] 对比前端 `packages/schema/contracts/gateway` 的 `GatewayComponentType` 与 fixtures，输出"Java 有/前端无"、"前端有/Java 无"、"参数名不一致"三张差异表。
- [ ] 对每个算子，从 `*Operation.runOpt()` 抽取实际读取的 `callParams` 字段（名称/必填/默认/枚举），与前端 TS 契约的 `props` 对账。
- [ ] 工作流：列出 `NodeInfo` 各 `nodeType` 实际用到的字段，与 `roleFormula.md`/技能库对账。
- [ ] 产出 `document/mcp/reports/drift-report.md`。

**验证**：差异表可复核；作为 P1 的 schema 设计输入。

---

## P1 · 后端元数据查询接口（核心，决定上限）

**目标**：让"算子/节点/字段/函数/权限/变量"成为可查询的机器可读真相。全部只读，对外按租户/应用鉴权。

### P1.1 DDE 算子目录
- [ ] 新增 `GET /dde/meta/operations`：返回每个算子 `{ nodeType, category, label, description, params[], ports[] }`。
  - `params[]`：`{ name, type, required, enumValues?, default?, valueTypes? }`（`valueTypes` 指允许的 `__type__`）。
- [ ] 实现策略（二选一，推荐前者）：
  - **A（推荐）**：给 `BizOperation` 增加自描述能力（如 `OperationSpec describe()`），register bean 收集后序列化。让 Java 成为真相源。
  - **B（过渡）**：构建期把前端 TS 契约导出为 JSON 资源，后端直接服务该 JSON；同时 CI 对账 Java 实现。
- [ ] `GET /dde/meta/valueTypes`：把 `__type__` 信封语法（template/variable/.../leftValue）结构化输出。

### P1.2 表结构契约
- [ ] `GET /res/meta/tableDesignSchema`：`fieldType` 枚举、命名规则、约束规则、`defaultValue` 语义、relation/`syncToMetadata` 规则（把 `tableDesignJson.md` 结构化）。

### P1.3 工作流节点 schema
- [ ] `GET /flow/meta/nodeSchemas`：每种 `nodeType`（C/D/E/F/R/S）的必需/可选字段、router 子类型规则、多实例/会签字段约束、分配字段约束。
- [ ] 增强 `/flow/define/roles`：放开被注释的 `RO` 系统角色与 `BJ` 办件角色枚举（`FlowDefineImpl.java:412,430`）。

### P1.4 表达式/函数/权限/变量目录（跨领域）
- [ ] `GET /dde/meta/functions`：从 `EmbedFunc` + `DataSetOptUtil.extendFuncs` **反射导出**函数目录（名称/参数/返回/说明），替代手写 `funcDesc.md`。
- [ ] `GET /flow/meta/roleExpressionSpec`：权限表达式语法结构化（原子算子表、组合算子、`D()` 内机构子表达式、`R(rank±N)`、约束规则）。
- [ ] `GET /flow/meta/contextVariables`：上下文变量字典（`N/U/P/F/L/C/cursor`...），取代 5 个硬编码示例。

**验证**：每个接口有契约测试；与 P0 差异表交叉核对；接口返回能完整重建一个 fixture 的参数结构。

---

## P2 · 后端定义级校验接口（生成闭环的关键）

**目标**：AI 生成的定义在 stage/commit 前能被后端"按真相"校验，且不执行副作用。

### P2.1 编排校验（兑现 `BizOptFlow.java:17` TODO）
- [ ] `POST /dde/draft/validate`：入参为 OptFlow 图 JSON，返回 `{ errors[], warnings[] }`。
  - 结构检查：唯一 `start`、`results` 可达、`branch` 每条边有条件或 `else`、`cycle`/`finishCycle` 配对、`P` 边引用存在的节点、`callModule.optApiId` 可解析。
  - 参数检查：逐节点按 P1.1 的算子 schema 校验 `callParams`（必填/类型/枚举）。
  - 复用 `DataOptStep.mapData` 解析，**不调用 `*Operation.runOpt()`**。

### P2.2 流程定义校验
- [ ] `POST /flow/define/validate`：整图可达性、每分支转移有条件、每 `C` 节点有可解析分配、`subFlowCode` 存在、多实例/会签字段齐全、转移条件 `VariableFormula` 语法合法。

### P2.3 权限表达式校验
- [ ] `GET /flow/define/checkRoleFormula?formula=&type=user|unit`：暴露已存在的 `SysUserFilterEngine.validateRolesExp` / `SysUnitFilterEngine.validateUnitsExp`（与只做通用语法的 `checkFormula` 区分）。

**验证**：用 fixtures 与已知错误样例做正反测试；确保校验只读、无副作用（与 `/dde/debug` 区分，debug 会执行）。

---

## P3 · MCP 工具消费元数据 + 校验

**目标**：把 P1/P2 接口接入 AI 回路。在 `locode-mcp`（外部 CLI）与 `locode-bridge`（应用内）同步新增。

- [ ] 新增只读元数据工具：
  - `mcp__locode_meta__list_operations` / `mcp__locode_meta__get_node_schema`
  - `mcp__locode_meta__list_functions` / `mcp__locode_meta__role_expression_spec` / `mcp__locode_meta__context_variables`
  - `mcp__locode_meta__table_design_schema`
- [ ] 升级 `mcp__locode_artifact__validate`：从"前端 schema 校验"改为**调用后端 `POST /dde/draft/validate`**，让 validate 反映执行真相。
- [ ] 新增 `mcp__locode_flow_def__validate`（流程定义）与 `mcp__locode_role__check_formula`（权限表达式）。
- [ ] 工具定义同步进 `toolDefinitions.ts`（被 stdio server 与 runtime 适配器共用）。

**验证**：在一个示例应用上跑"生成→validate→stage→commit→run"全链路，确认 validate 能拦截 P2 覆盖的错误类别。

> 注意：`locode-mcp` / `core` 位于 `vendor/claude-lib/` 下，疑似 vendored 上游库。新增工具前先确认该目录的维护/同步策略（见 [03-improvements.md](./03-improvements.md) 末尾），避免与上游冲突。

---

## P4 · 技能库对账与瘦身

**目标**：让 references 与后端真相自动对齐，把"用文字打补丁"的 Hard Rules 下沉为接口契约/校验。

- [ ] 给 `generate-api-node-refs.mjs` 增加"从 `GET /dde/meta/operations` 生成"的路径（或构建期对账 Java 与前端 TS）。
- [ ] CI 增加对账门禁：Java 算子集 == 前端契约集 == 技能库 nodes 文档集，漂移即失败。
- [ ] 评估 SKILL.md 中可下沉的 Hard Rules（如 api skill 的端口 id 表、`output` vs `result`、`__type__` 约束），改为依赖 P2 校验返回的结构化错误，缩短提示词。
- [ ] `funcDesc.md` / `functionUsage.md` 改由 `GET /dde/meta/functions` 生成。

**验证**：故意改一个 Java 算子参数，CI 对账应失败；技能库 references 重新生成后与后端一致。

---

## P5 · 表达式与权限生成专项

**目标**：针对"表达式生成、流程任务分配（权限表达式/权限引擎）"这两个最易错环节做闭环增强。

- [ ] 表达式：基于 `GET /dde/meta/functions` + `POST /dde/debug/testFormula`（已存在的单表达式沙箱），让 AI 生成表达式后能即时验证求值。
- [ ] 权限分配：基于 `roleExpressionSpec` + `contextVariables` + `checkRoleFormula` + `/res/roleFormula/calcUsers|calcUnits`（已存在的 live 预览），形成"生成→语法校验→样例数据预览解析人群"的闭环。
- [ ] 在 `roleFormula.md` 与 flow 技能库中补充：从接口拿语法/变量，而非硬背；增加常见分配模式 recipe（创建人优先、节点机构+岗位、上级领导等）。
- [ ] 工作流 `viewNextNodeOperator`（已存在）接入 MCP，作为"生成的分配在真实流程实例上会落到谁"的验证手段。

**验证**：权限表达式生成准确率专项评测；表达式生成跑 `testFormula` 通过率专项评测。

---

## 风险与边界

- **vendored 代码**：`vendor/claude-lib/**` 改动需先定维护策略。
- **鉴权**：所有 meta 接口虽只读，仍须按租户/应用隔离，避免泄露算子/字段/角色清单给越权用户。
- **校验 ≠ 执行**：P2 校验必须无副作用，明确与 `/dde/debug`（会执行草稿）区分。
- **范围控制**：未实现的 `ApproveFlowEngine`/`RuleFlowEngine` 重构不纳入本方案，本方案针对当前 `F_FLOW_*` 引擎与 DDE 引擎。

## 建议起步顺序

先做 **P0 + P1.1（算子目录）+ P2.1（编排校验）+ P3 中对应的两个工具**，打通"编排领域"的完整闭环作为样板（编排是最复杂、收益最大的领域），验证收益后再向表结构、工作流横向复制。
