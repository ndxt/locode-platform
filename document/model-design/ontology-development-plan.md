# Locode 业务本体层详细开发计划

## 当前进度总览（2026-09-11，以本节覆盖下方历史状态）

连续开发进展：M3 新增持久化 stage/approve，M4 开发者专用已评审上下文连接通用转换生成；M5 新增独立 preview 权限和版本预检（不可执行）。后端 14/14、MCP 17/17，详见生成切片 §15–16。候选独立载体及显式生成选择已落地（生成切片 §17，H2 等3/3、MCP19/19）；历史候选迁移/清单、publish 强制评审迁移及完整运行时仍待完成。

GEN-C 新增通用 lifecycle/action→DDE 条件回写片段及离线证据入口（生成切片 §14），5 项 Node 回归通过；尚未接入 MCP 工具/编辑器或实际审批。下一依赖仍是候选审批规则的评审/实现绑定，不能用测试脚本固定规则替代本体契约。

本轮审批用例驱动的通用修正：state effect 必须匹配同一动作的目标状态，生命周期转换与动作目标对象不一致新增 ONT-SEM-107 error；13/13 定向回归通过。油料仅为测试用例，办理/回写仍未交付，详见生成切片 §13。

**M3 尚未整体完成；当前为 M3 收尾与 M4 生成切片并行，M6 交互界面尚未集成。** 衡量目标仍是提高 Agent 生成数据、页面、DDE API、工作流的需求符合度，复用平台组件和可视化能力。接口数量或单次保存成功不代表达成该目标。

| 任务 | 当前已实现及证据 | 尚需完成 |
| --- | --- | --- |
| M3-001 定义接口 | 草稿读取/乐观保存、修订、validate/drift/impact、发布/版本；新增只读 publication-preview，已有定向回归 | 删除、候选与确认依据分离、stage/approve 及其授权；预检不是业务批准，不能替代这些任务 |
| M3-002 Meta/上下文 | 唯一 Schema 及分项 Meta；summary/full/neighborhood；版本/来源 hash、权限裁剪、摘要及模块 scope 分页；full 补必填/枚举/精度/单位 | 数据库侧分页及容量优化；新上下文及预检代码部署后复验 |
| M3-003 MCP | schema/scope/summary/full/neighborhood/validate/drift 共 7 个只读工具，共用 handler；已有真实登录 HTTP/MCP 冒烟 | 分页补齐后的真实消费、固定业务问题的完整 Agent 检索路径与失败样本；工具实现通过不等于所有 Agent 验收完成 |
| M3-004 bridge | 当前应用/模块/活动文档注入，设计模式接入与边界回归 | 浏览器 Agent 与外部 MCP 同语义双端验收（ACC-ONTO-003） |
| M3-005 技能 | 本体技能及 Page/API/DB/Flow 引用、服务端 Schema、离线校验和数值约束回归已实现 | 真实 Agent 是否按需先消费模型并正确生成工件的联合验证；本体仍是可选建模环节 |

M4/GEN-C 已实现模型驱动的页面/表草稿、人工修改三方合并、保存与提交 DDE 投影。隔离两表及保存 API 已发布，UserA 真实保存和主从回读、越权拒绝及存储失败回滚有证据；提交草稿的条件更新通过真实 H2 并发测试，但未发布。审批结果回写、跨资源失败恢复、查询及页面联动未完成。有/无本体对照 GF 仍待执行；M1/M2 业务签认及集中验收清单继续保留。

阶段提交：`fa2027b78`（上下文/预检）、`41cce937c`（账号/角色）、`eb2a48c5f`（生成切片）、`dc468abb6`（统一 SQL 输出/条件提交），均已本地提交，未推送。最新 SQL 输出为 `{affectedRows, sql, parameters}`，异常保持现有处理；相关后端 9/9、Gateway 141/141、生成对照 1/1 通过。详见[生成切片 §8～10](./ontology-generation-first-slice.md)。新后端代码尚未部署，当前页面仍为 M0.1 展示，不能按页面外观推断后端能力完成情况。

本轮已补 M3 模块发现分页与契约回归：默认 50、上限 200，按存储 ID 排序，保留版本/来源 hash，返回 offset/limit/returned/total/hasMore/nextOffset。模块及定义授权仍在分页前完成，分页辅助函数只消费已授权列表；仅解析当前页定义。后端上下文/安全/分页 17/17、MCP/Runtime 17/17、MCP 类型检查通过。当前 DAO 仍读取范围内全部发布记录，跨请求不提供快照锁；发布或权限变化后需重新发现。尚未部署或进行真实 HTTP 分页复验。

GEN-C 已统一新建/恢复的单据与流程返回契约（requestId/flowInstId/flowCode/reviewState），补充创建后响应丢失的重试故障注入验证（后端 18/18、MCP 3/3，真实跨库待验，见生成切片 §12）。已补单据主键查询已有实例及严格复用分支，使用实际引擎/H2验证、流程服务替身；显式 rollbackOnError 已进入运行时 extProps。真实跨资源恢复仍未验收，默认错误结束部分提交问题已记录于生成切片 §11。测试脚本已迁入 document/model-design/scripts。接下来沿 GEN-C 完成单据/流程绑定、失败恢复及审批回写，随后进入 GEN-D 必要交互与人工修正。stage/approve 等原要求保留待办，按实际生成评审依赖收敛实现，不以推迟删除任务或宣布 M3 已完成。

> **当前最高优先级（2026-09-11 目标校准）**：按[增强方案 §1.0](./ontology-enhancement-proposal.md)和[生成价值切片 GEN-A～E](./ontology-generation-first-slice.md)推进，提高 Agent 生成数据、页面、DDE API、工作流的需求符合度，并复用平台组件和可视化能力。用户已确认“出库申请单＋明细＋单据审核＋查询”，审核不扣库存。GEN 顺序优先于下文旧 DEV 顺序：先补生成上下文、最小工件生成和可视化修正；通用运行网关、复杂发布/补偿按实际依赖后移。旧任务和安全要求保留，不因后移标完成。

> 测试资源更新（2026-09-11）：[本体专用环境](./test-ontplogy-case.md)已收录用户提供的 UserD/A/B/U/M/O、Toftxj8v 下 TestOnt01/TestOnt02、另一租户 Txuy9xgj 的 P5r46zx8 及油料仓库需求参考；实际 userCode/roleCode、moduleId 和权限仍待核对。通用服务/数据库配置继续由[平台测试环境](../platform/测试环境信息.md)维护，历史试点脚本不能直接作为新应用验收。

> DEV-01 离线输入进展（2026-09-11）：[验收基线包](./acceptance/README.md)已包含普通业务/已有数据建模模板、精确金额及跨日统计 fixture、账号资源清单和 36 条待执行记录；10 项离线校验回归通过。真实账号/资源仍待准备，不计联合验收通过。下一步推进 DEV-02 的候选与确认依据分离及草稿状态契约。

> 2026-09-11 执行方式更新：采用[本体层 M1～M6 联合验收方案与开发覆盖清单](./ontology-m1-m6-joint-acceptance.md)。先固定需求、主路径和分支用例，连续推进 M3～M6，开发期间保留自动化门禁，最后集中业务验收。具体工作顺序按该方案 DEV-01～09 执行；原任务编号、验收条件和历史记录保留，不能将隔离切片通过等同于全部里程碑完成。

> 2026-09-10 收尾实施更新：[验证结果与剩余门禁](./m1-m2-closeout-results.md)、[接口及迁移契约](./ontology-closeout-api-and-migration.md)。首轮提交 `1e65d51fd` 已推送；第二轮已完成审批工件事实映射及 H2/MySQL 定义服务闭环，业务语义与角色范围见 [确认单](./m0/approval-business-mapping.md)。真实 HTTP/MCP 会话联调已在后续轮次完成；真实业务执行与业务确认仍未完成，尚不宣布全部验收。

> 关联方案：[ontology-enhancement-proposal.md](./ontology-enhancement-proposal.md)
> 基线文档：[architecture.md](../platform/architecture.md)
> 参考资料：[Palantir-Foundry.md](./Palantir-Foundry.md)
> 当前状态：M1/M2 技术收尾已有验证，业务确认未完成；按本轮复审继续小范围验证
> 计划版本：v1.4（2026-09-10）
> 编制日期：2026-07-30
> 方案基线提交：9f72d742
> v1.3 修订（2026-09-08）：新增逆向建模方向（库表 → 本体，参照阿里云 PolarDB ONTOLOGY，见 §5.10 ONT-EXT-006/007）；本体草稿定义改存 `F_APPLICATION_DOCUMENT` 设计文档表（见 ONT-M1-004/005 修订说明）；明确前后端代码目录独立性要求（见 §2.2、§3.2）。

本文把业务本体层方案拆解为可执行的研发计划。计划中的路径、类名和接口名是建议的实现位置；如果实际代码结构与基线发生变化，应优先保持领域边界、权限边界和版本语义不变，再调整具体文件名。

## 0. v1.4 当前状态与下一轮执行基线

优先执行[复审任务 ONT-RV-001～006](./ontology-design-review-2026-09.md)，保留原任务编号作为能力清单。下文旧日期的进度为历史记录，不代表当前全部待办；新增预算需按选定切片重新估算。

- 已有变更提交：`268b2af70`。定义服务 H2/MySQL 验证、真实登录 HTTP/MCP 烟测已完成，详见[收尾结果](./m1-m2-closeout-results.md)。协议连通不代表业务执行完成。
- 当前草稿 227 个候选、451 条 warning、0 error；已增加 3 个真实 API 投影，未批量确认、未发布该草稿。业务对象身份、基数、角色及完整执行仍待确认。
- 下一步优先：选定 2–3 对象切片 → 候选/评审证据分离 → 普通业务与数据中台建模模板 → M3 有用上下文检索与契约回归 → 单切片 M4；M5 写动作等执行契约验证后开放。
- 本次只开发本体层功能；可以依据本体认识修订 SOP 方案，但不开发 SOP 过程模板执行能力、检查器、服务或 UI；M6 先提供本体必要评审功能。M5 只读查询可独立验证，高级画布、时间线、事件自动化后置。
- 启用本体的典型试点可参考：普通业务“需求→本体→表→页面/API/流程→测试验收”；数据中台“需求+已有表和数据→本体→分析页面/API/任务/血缘→测试验收”。这不是全部 SOP 场景；自由探索、原型驱动、迭代增强等过程可独立使用，本体阶段可省略，本体专属检查不适用且无需豁免。验收按选定需求覆盖与业务结果，不按导入数量或全部历史 warning 清零。
- 本体为可选语义增强，SOP 默认 advisory；只约束本体自身发布和显式启用的执行入口，不增加存量工件强制门禁。

新增任务的负责人、证据、退出条件见复审第 6 节；候选隔离、指标语义包、检查证据契约均为待实施设计，不在本次文档修订中宣称已落地。

### M1/M2 业务确认与 M3 的并行关系

当前已有来源工件、候选模型和[审批映射确认单](./m0/approval-business-mapping.md)，可以开始语义评审，无需等待 M3 全部完成。分三层推进：

1. **现在确认（业务负责人）**：试点范围、对象身份/关系基数及例外、动作含义、业务状态、定义可见角色与敏感字段范围。当前均不得用自动测试代替业务签认；数据基数的历史例外仍需授权聚合核查。
2. **随 M3 验证（业务+AI+QA）**：固定业务问题能否检索到正确对象/动作、说明是否准确、未知与越权问题是否正确处理。角色过滤后的有效内容及真实只读使用效果单独验收。
3. **运行能力就绪后验证（M5）**：实例读权限、保存/发起/提交的真实业务效果、状态推进、幂等与异常恢复。M3 的协议成功或定义级只读工具不能替代这些证据。

M3 可继续研发，M1/M2 技术验证与业务签认分别记录。未签认的候选不因此进入可信发布上下文；无需把全部 227 个导入候选逐一确认后才开始 M3。

### 本轮执行切片（2026-09-10 范围确认）

先完成 ONT-RV-004 / M3 的可独立验证部分：对象描述/同义词检索、相关动作发现、摘要业务含义保留，以及权限过滤后检索的回归。沿用既有发布定义与过滤器，不通过返回 inferred 元素补充空摘要；业务确认仍作为独立待办，不阻塞可用的基础研发。该切片不代表完整 M3 评测完成，固定业务问题集、真实业务签认及后续生成验证继续按计划推进。

### 本轮实施记录：M3 上下文检索首个切片

- 已实现：summary 匹配对象/动作业务描述，规范化关键词首尾空白；对象名称/同义词/描述命中时同时检索相关可发现动作，保留对象/动作 description。
- 边界不变：只读取已发布定义，先按权限和 inferred 状态过滤；共享条目上限及 32 KiB 响应预算仍有效。本轮未新增 SOP 能力、未修改业务库、未部署服务。
- 验证：`mvn -pl locode-platform-core test -DskipTests=false -Dtest=OntologyContextServiceTest,OntologySecurityTest -B`，2026-09-10，8 tests / 0 failures / 0 errors / 0 skipped。新增用例覆盖别名与描述、相关动作、未授权/未确认元素、未知问题及预算。
- 尚待完成：真实业务确认、固定业务问题集及无本体对照、候选载体与评审证据分离。本次关键词检索增强不是自然语言推理或完整 M3 验收。

## 1. 目标、范围和完成定义

### 1.1 总体目标

在不破坏现有表结构、DDE、页面和工作流运行路径的前提下，交付一个可版本化、可校验、可查询、可投影、可审计的 Locode 业务本体最小闭环：

~~~text
本体定义
  → 来源绑定
  → 语义校验
  → 工件生成计划
  → 页面/API/流程草稿
  → 差异与影响分析
  → 人工评审
  → 受控发布
  → 对象查询/动作预览
  → 运行审计与漂移反馈
~~~

### 1.2 本期范围

本期必须覆盖：

- Ontology、Object Type、Property、Link Type、Value Type；
- Function、Action Type、Lifecycle、Policy、Projection、Provenance；
- 本体草稿/发布版本；
- 表、列、关系、DDE API、流程、页面的来源绑定；
- 逆向建模向导：从存量库表生成本体草稿（快速建模 + LLM 建模），服务数据中台/数据治理场景；
- JSON Schema、引用、权限、实现契约和版本依赖校验；
- 语义上下文接口和 MCP 只读工具；
- 一个真实业务模块的导入、校验和生成草稿试点；
- 本体对象查询、动作预览和至少一个受控写动作；
- 前端最小 Ontology Studio；
- 自动化测试、审计、指标和回滚方案。

### 1.3 本期不包含

- 不重写 DDE 图执行器；
- 不重写工作流引擎；
- 不替换现有 PageSchema、Gateway 或页面运行引擎；
- 不实现通用 RDF/OWL 推理；
- 不引入独立图数据库；
- 不允许 Agent 直接执行任意 SQL、脚本或未登记 DDE 节点；
- 不将所有历史模块一次性迁移；
- 不将本体草稿直接发布到生产运行态。

### 1.4 完成定义

当且仅当以下条件全部满足，才认为 v1 本体能力完成：

1. 一个试点模块能够保存并发布一份本体定义；
2. 本体对象、属性、关系和动作均能追溯到现有来源工件；
3. 本体定义能通过结构、引用、权限和版本依赖校验；
4. 一个自然语言需求可以检索到正确的对象和动作摘要；
5. AI 生成的至少一个页面、一个 API 草稿和一个流程草稿能够通过跨工件校验；
6. 运行时能够读取一个对象并完成一个经过确认的受控动作；
7. 未授权用户不能通过页面、API 或 MCP 绕过本体策略；
8. 每次本体变更和动作执行都有版本、用户、调用方和结果审计；
9. 来源结构变化会被识别为 stale 或 broken，并生成影响诊断；
10. 可以关闭本体 feature flag；本体入口停止提供执行，独立原有工件路径保持原授权，不以自动回退绕过本体策略。

## 2. 实施原则

### 2.1 领域原则

- 本体是业务语义层，不是物理表的别名表；
- 工件仍由原领域维护，本体通过引用和投影连接它们；
- 本体层是可选增强层，不是研发前置依赖（2026-09-08 明确）：应用/模块可以不建本体，完全按现有方式研发和运行；本体发布后才开始提供生成增强、校验增强和受控动作能力；
- Action 是写入和副作用的唯一业务入口；
- Function 可以计算和查询，变更逻辑只能从 Action 门面进入；
- 发布版本不可变，历史版本必须可解释；
- AI 先生成草稿，再校验、评审和发布；
- 所有权限判断在服务端完成，提示词不具备授权能力。

### 2.2 工程原则

- 遵循现有 Java 的 PO/DAO/Manager/Controller 分层；
- 遵循现有 Controller 的认证、响应包装和租户边界；
- 复用现有 MetaObject、DDE、Workflow、Page 和 MCP 能力；
- **前后端代码目录独立**：后端本体代码全部放在 `net/locode/platform/ontology` 包内（po/dao/service/controller/binding/validation/runtime/reverse 子包），不分散进 resource、dde、workflow 等既有包；前端本体代码全部放在 `locode-www/packages/editor-plugins/ontology` 独立插件包内，跨包共享的契约类型集中在 `packages/schema`，对既有插件只做注册式接入、不复制本体逻辑；
- 新增契约先有 JSON Schema 和测试，再实现生成器；
- 新增功能默认只读或草稿，逐阶段开放写入；
- 任何跨工件引用都保存来源 ID、版本和内容哈希；
- 优先使用关系索引和缓存，不先引入图数据库。

### 2.3 试点原则

试点应选择同时具备以下特征的模块：

- 至少 2 张业务表和 1 条已同步关系；
- 至少 2 个已发布 DDE API，其中一个查询、一个写入；
- 至少 1 个已发布工作流，包含人工节点或审批节点；
- 至少 1 个页面列表/详情/表单；
- 已配置角色、数据范围或流程权限；
- 业务方可以持续参与对象、动作和状态确认。

建议优先选择“订单/申请/审批”类模块，而不是仅有字典表的简单模块。

## 3. 角色、资源和工作流组织

### 3.1 角色

| 角色 | 主要职责 | 必须参与的门禁 |
| --- | --- | --- |
| 产品/业务负责人 | 确认对象、关系、状态、动作和业务定义 | 语义评审、试点验收 |
| 后端负责人 | 本体存储、服务、绑定、运行时和权限 | API/数据库/运行时门禁 |
| 前端负责人 | Schema、Ontology Studio、差异和预览 | UI/编辑器门禁 |
| AI/MCP 负责人 | 上下文、工具、生成流程和技能引用 | Agent 契约门禁 |
| QA/安全负责人 | 测试矩阵、越权验证、发布回滚 | 测试/安全门禁 |
| 运维负责人 | 数据库迁移、监控、灰度和恢复 | 上线门禁 |

### 3.2 代码和文档范围

代码目录独立性要求（2026-09-08 明确）：

- 后端：本体层全部代码（PO/DAO/Manager/Controller/binding/validation/runtime/reverse）放在 `net/locode/platform/ontology` 独立包内；对既有包的改动只允许"被调用方提供扩展点"式的最小修改（如资源发布事件、权限表达式求值入口），不允许把本体逻辑写进 `resource`/`dde`/`workflow` 包，也不允许本体包直接改既有包的内部实现；
- 前端：本体层全部 UI 代码放在 `locode-www/packages/editor-plugins/ontology` 独立插件包；共享契约类型集中在 `packages/schema`；对 `editor-core`/`editor-ui`/`apps/*` 的改动仅限插件注册、命令绑定和文档桥接；
- 例外只有两类：数据库迁移脚本（`document/sql/`、`document/createTables.sql`）和 MCP 工具注册（vendor locode-mcp 中只做薄适配，工具实现调后端 API）。

后端重点范围：

~~~text
locode-platform-core/src/main/java/net/locode/platform/ontology/
locode-platform-core/src/main/resources/
locode-platform-core/src/test/
locode-background-apis/
~~~

前端重点范围：

~~~text
locode-www/packages/schema/
locode-www/packages/editor-core/
locode-www/packages/editor-ui/
locode-www/packages/editor-plugins/ontology/
locode-www/apps/locode-shell/
locode-www/apps/preview/
~~~

AI/MCP 重点范围：

~~~text
locode-www/vendor/claude-lib/packages/locode-mcp/
locode-www/vendor/claude-lib/packages/locode-bridge/
locode-www/skills/
document/mcp/
~~~

文档范围：

~~~text
document/model-design/
document/ai-prompt/prompt/
document/mcp/
~~~

### 3.3 任务状态约定

开发任务使用以下状态：

| 状态 | 含义 |
| --- | --- |
| `未开始` | 已规划，尚未实现 |
| `进行中` | 已有负责人和代码变更 |
| `待评审` | 实现完成，等待代码/设计评审 |
| `待验证` | 评审通过，等待自动化或试点验证 |
| `已完成` | 验收标准全部满足 |
| `阻塞` | 依赖外部决定、权限或环境，必须记录原因 |

## 4. 总体里程碑和依赖

以下是按 1 名后端、1 名前端、1 名 AI/MCP、兼职产品和 QA 的基准计划。并行开发时约 20~24 周；如果只有单人实施，应按依赖关系顺序执行，周期会显著增加。

| 里程碑 | 建议周期 | 主要产出 | 进入条件 | 退出门禁 |
| --- | --- | --- | --- | --- |
| M0 方案冻结 | 第 1 周 | 术语、试点、Schema 决策、权限边界 | 方案已评审 | 业务和技术签字 |
| M0.1 效果图设计 | 第 1-2 周 | 术语初稿（P0-001）、动作风险分级初稿（P0-003 部分）、交互原型、UI 决策记录 | 方案已评审 | 效果图评审通过，UI 决策回写方案 §13、M1 Schema 决策与 M6 任务 |
| M1 契约与持久化 | 第 2-4 周 | JSON Schema、设计文档存储接入、PO/DAO、数据库迁移、版本服务 | M0 完成 | 可保存/读取草稿 |
| M2 来源绑定与校验 | 第 5-8 周 | 表/API/流程/页面绑定、诊断、漂移检测、逆向建模向导 | M1 完成 | 试点本体通过只读校验；存量库表可逆向生成草稿 |
| M3 上下文与 MCP | 第 9-11 周 | summary/full/neighborhood、Agent 只读工具 | M2 完成 | AI 能正确检索试点对象 |
| M4 生成投影 | 第 12-16 周 | 页面/API/流程草稿生成、差异和影响 | M2、M3 完成 | 生成结果可验证和暂存 |
| M5 运行时动作 | 第 15-19 周 | 对象查询、preview、受控 execute、审计 | M2、权限设计完成 | 一条动作闭环通过安全测试 |
| M6 Ontology Studio | 第 12-19 周 | 前端对象/关系/动作/诊断编辑器 | M1、Schema 完成 | 业务人员可完成试点维护 |
| M7 灰度和推广 | 第 20-24 周 | 指标、文档、回滚、试点复盘 | M3-M6 完成 | 试点上线并可关闭回退 |

里程碑进度（2026-09-10，收尾评审更新）：

- M0：四份决策文档初稿完成（[m0/](./m0/)），待业务签字三项（试点选定、自动执行写动作白名单、术语与令牌参数确认）；
- M0.1：效果图与 React 原生插件完成（`@shenbi/editor-plugin-ontology`，IDE 导航最上方），UI 决策已回写方案 §13 与 M1 Schema；
- M1：定义层契约与草稿/快照持久化主体已实现，REST 入口 `/app/ontology/draft/*` 已落地；**进入收尾，尚未通过最终验收**。需补齐身份范围、Schema 一致性、分组修订、原子发布与事务测试。历史记录中的 p10/p11 MySQL 执行结果保留，新修订仍须重新验证。
- M2：来源绑定、校验、漂移、上下文与影响分析主体已实现；**进入收尾，尚未通过最终验收**。需补齐权限隔离、发布门禁、发布时来源核验及上下文预算。
- 收尾执行入口：[M1/M2 收尾工作计划](./m1-m2-closeout-plan.md)（CL-01～CL-08，含优先级、依赖、验收用例与 M3 准入门禁）。M3 契约设计可并行，真实 Agent 联调待门禁通过。
- 测试现状纠正：core 已有 `spring-boot-starter-test` 和 JUnit 测试，父 POM 默认跳过测试。2026-09-10 定向测试因 Surefire 3.5.6 插件或其依赖解析失败，未执行到目标用例；历史“暂无测试框架”描述不再代表当前状态。

依赖关系：

~~~mermaid
flowchart LR
  M0[M0 方案冻结] --> M1[M1 契约与持久化]
  M0 --> M01[M0.1 效果图设计]
  M01 --> M6
  M1 --> M2[M2 来源绑定与校验]
  M2 --> M3[M3 上下文与 MCP]
  M2 --> M4[M4 生成投影]
  M3 --> M4
  M2 --> M5[M5 运行时动作]
  M1 --> M6[M6 Ontology Studio]
  M2 --> M6
  M4 --> M7[M7 灰度推广]
  M5 --> M7
  M6 --> M7
~~~

## 5. 工作分解结构

以下任务按可交付成果组织。任务描述中的“负责人”是角色，不是指定个人。

## 5.1 P0：方案冻结和试点准备

### ONT-P0-001 术语与边界决策

- 负责人：产品负责人、后端负责人
- 依赖：无
- 预计：2 人日
- 工作内容：
  - 确定 Ontology、Domain、Object、Property、Link、ValueType、Function、Action、Lifecycle、Policy、Projection、Provenance 的中文和英文名称；
  - 明确 Object Type 与 Object Instance、Function 与 Action 的边界；
  - 明确本体定义和来源工件的主从关系；
  - 明确本期不引入 RDF/OWL、图数据库和任意脚本执行。
- 交付物：
  - 术语表；
  - 领域边界 ADR；
  - 更新本体方案中的术语。
- 验收：
  - 产品、后端、前端和 AI 负责人对每个核心术语能给出相同解释。

### ONT-P0-002 试点模块盘点

- 负责人：产品负责人、后端负责人、QA
- 依赖：ONT-P0-001
- 预计：4 人日
- 工作内容：
  - 记录试点应用、模块、租户；
  - 盘点 MetaTable、MetaColumn、MetaRelation；
  - 盘点 OptApiInfo、参数/返回 schema 和 DDE 节点；
  - 盘点 FlowInfo、NodeInfo、FlowTransition、角色和状态字段；
  - 盘点 PageDraft/PageDefine/PageSchema；
  - 记录已知权限、数据范围和敏感字段；
  - 对拟绑定为权威来源的关键属性做数据质量抽样，记录抽样准确率。
- 交付物：
  - 试点资产清单；
  - 资产 ID 与版本清单；
  - 试点对象候选表；
  - 关键属性数据质量抽样记录。
- 验收：
  - 所有试点对象、动作和流程均有来源 ID；
  - 缺失来源或权限信息被显式记录为风险；
  - 低准确率属性被显式标记为风险，不直接登记为权威源。

### ONT-P0-003 权限和高风险动作决策

- 负责人：安全负责人、后端负责人、业务负责人
- 依赖：ONT-P0-002
- 预计：2 人日
- 工作内容：
  - 定义 schema 可见、实例可读、动作可预览、动作可执行四类权限；
  - 定义 read、proposal、reversible-write、approval、irreversible-write 风险等级；
  - 确定试点唯一允许自动执行的写动作；
  - 确定审批/确认令牌的生成和过期规则。
- 交付物：
  - 权限矩阵；
  - 动作风险白名单；
  - 越权测试用例初稿。
- 验收：
  - 没有“只要能看页面就能执行 API”的隐式授权；
  - 高风险动作默认关闭。

### ONT-P0-004 基线指标和质量门禁

- 负责人：QA、运维
- 依赖：ONT-P0-002
- 预计：2 人日
- 工作内容：
  - 记录当前 API/页面/流程生成成功率；
  - 记录人工修正次数、运行错误、权限失败和发布耗时；
  - 定义本体覆盖率、绑定率、校验一次通过率、漂移率和动作审计完整率。
- 交付物：
  - 指标定义；
  - 测试数据集；
  - 发布门禁表。
- 验收：
  - 后续试点结果可以与基线比较。

### ONT-P0-101 Ontology Studio 效果图设计（M0.1，2026-09-08 增补）

- 负责人：前端负责人、产品负责人
- 依赖：无硬前置（前置已并入本任务，见下）
- 预计：3 人日
- 工作内容：
  - 并入的前置产出（初稿即可，正式签字仍属 M0 门禁）：ONT-P0-001 术语初稿（视图命名与状态徽章的词源）、ONT-P0-003 的动作风险分级初稿（动作列表色彩规范与确认交互的词源）；两项初稿已于 2026-09-08 完成（见 m0/）；
  - 设计 IDE 左侧导航栏入口：Ontology Studio 图标位于导航最上方（网站地图之上，order 小于 sitemap 的 20），图标建议 lucide `Waypoints`（节点连线，贴合对象/关系语义）；
  - 制作可交互效果图原型（最终形态为 IDE 内嵌插件 `@shenbi/editor-plugin-ontology`，React 原生实现；首轮独立 HTML 讨论稿已随插件落地废弃删除，历史见 git），覆盖方案 §13 全部 10 个视图与逆向建模向导；
  - 通过效果图评审细化：视图组织（左侧面板分组）、面板布局（画布 + 详情 + 诊断三段式）、状态徽章视觉规范（inferred/已确认/stale/broken）、动作风险等级色彩规范（与 m0/permission-matrix-and-action-risk.md §2 一致）；
  - 评审结论回写方案 §13、M1 Schema 决策（面板字段反向细化 Schema）和 M6 任务（ONT-M6-001 至 ONT-M6-008）。
- UI 决策记录（2026-09-08，评审中）：
  - 需求文档联动（2026-09-09 修订，ADR-8）：**Studio 不内嵌需求文档阅读面板**——需求文档与表结构是 Agent 的建模输入（上下文服务/MCP 工具），人工阅读走 IDE 现有的需求文档维护页与表结构设计页；溯源信息（requirementRef 段落引用、来源绑定）在详情面板"绑定与溯源"只读展示，点击跳转 IDE 对应页面；正向建模入口（从需求段落生成候选）由全局 Agent 面板经 ontology.* 工具触发，不设 Studio 按钮；
  - 双通道编辑：本体编辑 = 人工编辑 + Agent 编辑，Agent 通道为一等能力；Agent 只写草稿、必附语义差异（diff）与依据、人工确认后生效，不具备授权能力；**Agent 入口复用 IDE 全局 Agent 面板（editor-plugin-agent / ai-chat），Studio 不内嵌独立聊天按钮/面板**——本体插件向全局 Agent 暴露 ontology.* 命令与上下文（M3 的 MCP 工具走同一草稿通道）；
  - 逆向建模表结构可视：向导第一步的表清单直接展示 f_meta_table/f_meta_column 结构（列名/类型/注释/主键，可展开），勾选即选定建模范围，不需要离开向导去查表结构；
  - 分组（Group）：对象过多时按业务子域分组（如 OA 的"报销""考勤与考评"）；分组是一级语义概念——本体 JSON 顶层 `groups` 清单，对象/关系/动作单归属 `group` 字段，进 M1 Schema；LLM 建模按表前缀/业务背景建议候选分组（inferred）；侧栏树按组折叠、画布按组过滤、搜索按组限定；组折叠状态与画布坐标是视图状态，不进语义 diff；
  - 技术栈对齐：Studio 前端与其他编辑器插件同栈——React 19 + TypeScript + editor-plugin-api 协议 + @xyflow/react 画布 + lucide-react 图标 + 插件内作用域样式（ont- 前缀），不用 iframe 内嵌独立 HTML（首轮 HTML 讨论稿已废弃删除）；
  - IDE 内嵌：原型以 `@shenbi/editor-plugin-ontology` 插件植入真实 IDE（导航最上方，order=10 位于网站地图之上）；M6 替换为真实实现时入口注册保持不变。
- 交付物：
  - 交互原型 HTML；
  - UI 决策记录（回写本文档与方案 §13）。
- 验收：
  - 业务、前端、后端三方评审通过；
  - 效果图覆盖 §13 全部视图与逆向建模向导三步流程。

## 5.2 M1：JSON 契约和后端持久化

### ONT-M1-001 定义 JSON Schema

- 负责人：后端负责人、前端负责人
- 依赖：ONT-P0-001
- 预计：5 人日
- 工作内容：
  - 建立 locode.business-ontology/v1 Schema；
  - 定义顶层 scope、version、groups、objects、valueTypes、links、functions、lifecycles、actions、policies、projections、provenance；
  - 定义稳定 ID 和引用格式；
  - 定义枚举、类型、必填和扩展字段策略；
  - 定义兼容性规则：新增可选字段向后兼容，删除/改类型必须升级 schemaVersion。
- 交付物：
  - `document/model-design/ontology-schema-v1.json`；
  - 3 份最小、典型和错误 fixture；
  - Schema 变更规则。
- 验收：
  - Java、TypeScript 和校验脚本都能读取同一 Schema；
  - fixture 能覆盖对象、关系、动作、生命周期、策略和 projection；
  - fixture 覆盖时效关系、原始/派生与可追溯属性标注、复合动作 atomicity 预留字段。
- 进度（2026-09-08，待评审）：[ontology-schema-v1.json](./ontology-schema-v1.json) 已完成，融合 M0.1 决策（groups 顶层清单与 group 字段、风险分级枚举、provenance 含 requirementRef 需求溯源与 inferred/verified/stale/broken 状态、原子性预留字段、时效关系标注）；三份 fixture 落 [fixtures/](./fixtures/)（最小/典型/错误），ajv（draft 2020-12）验证通过——典型 fixture 覆盖对象/关系/动作/生命周期/策略/projection/时效关系/派生属性/atomicity，错误 fixture 检出 13 项结构违规。

### ONT-M1-002 定义表达式和函数引用契约

- 负责人：后端负责人、AI/MCP 负责人
- 依赖：ONT-M1-001
- 预计：4 人日
- 工作内容：
  - 明确本体表达式是否复用现有 VariableFormula/权限表达式；
  - 定义对象属性、actor、关系、参数、上下文变量的可引用范围；
  - 定义 Function 引用、Action 前置条件和效果表达式；
  - 禁止原始 SQL、任意 JavaScript、未登记脚本和凭据进入本体 JSON；
  - 定义表达式的纯读/可变更标记。
- 交付物：
  - 表达式语法说明；
  - 函数目录接口草案；
  - 表达式非法样例。
- 验收：
  - 未登记函数、未知变量、任意脚本和跨租户变量均能被拒绝。
- 进度（2026-09-08，待评审）：[m1/ontology-expression-contract.md](./m1/ontology-expression-contract.md) 已完成——决策复用 centit VariableFormula（与 MetaObject/CheckRule/DDE 同引擎），本体表达式为受限子集 + 静态校验；变量域白名单（target/actor/params/context）、函数白名单（本体 Function + 内置 registry）、纯读/可变更标记、6 类禁止内容与 8 个非法样例（对应验收负例）、函数目录接口草案（MCP ontology.listFunctions 同源）。

### ONT-M1-003 定义诊断和错误码

- 负责人：后端负责人、前端负责人
- 依赖：ONT-M1-001
- 预计：2 人日
- 工作内容：
  - 统一 severity、code、path、message、source、suggestions；
  - 设计语义、来源、权限、版本、实现和安全错误码；
  - 允许一个诊断关联多个来源和修复动作；
  - 明确 error 阻断发布、warning 可带确认发布、info 仅提示。
- 交付物：
  - 诊断 DTO；
  - 错误码表；
  - 前端诊断渲染约定。
- 验收：
  - 后端、MCP 和前端对同一错误显示相同 code/path。
- 进度（2026-09-08，待评审）：[m1/ontology-diagnostics-codes.md](./m1/ontology-diagnostics-codes.md) 已完成——诊断 DTO（severity/code/path/message/source/related/suggestions 含 autofix）、9 个错误码族与 v1 首批 22 个错误码（与效果图诊断栏已用编码一致）、8 个登记的自动修复动作、前端渲染约定（对齐 M0.1 诊断栏与 m0 发布门禁）。

### ONT-M1-004 本体持久化实体

- 负责人：后端负责人
- 依赖：ONT-M1-001
- 预计：5 人日
- 建议包：`net.locode.platform.ontology.po`
- 存储口径：[ontology-storage-design.md](./ontology-storage-design.md)（草稿/快照/索引/版本仓库/审计的总存储方案）
- 进度（2026-09-09，待验证）：PO（OntologyDefine/OntologyObjectIndex/OntologyActionIndex/OntologyDependency，复合主键多 @Id 与 FlowOrganizeDefine 同模式）、4 个 DAO（显式 bean 名，含来源反查与索引重建删除）、`OntologyDraftStore`（封装 ApplicationDocumentManager，默认文档 + 组文档合并读取；`listDocumentJsons` 为对文档表管理器的最小扩展）、`ApplicationDocument.DOC_TYPE_ONTOLOGY` 常量已加。platform-core 编译通过。
- 工作内容：
  - 新增 OntologyDefine；
  - 新增 OntologyObjectIndex；
  - 新增 OntologyActionIndex；
  - 新增 OntologyDependency；
  - 草稿不新建 PO/DAO：在 `ApplicationDocumentManager` 之上封装 `OntologyDraftStore`（放 `ontology` 包），DOC_TYPE=`ontology`、模块级默认文档 + 按组命名文档（DOC_NAME=groupId），读写与并发（lockDocument）复用文档表机制；合并读取（模块全部 ontology 文档 → 一个逻辑定义）也在此层完成；
  - 所有 PO 遵循现有 Serializable、Lombok、ValueGenerator 和租户字段规范；
  - 定义唯一键、租户索引和应用/模块索引。
- 交付物：
  - PO 类；
  - OntologyDraftStore 封装；
  - JPA 映射；
  - 字段说明和迁移脚本草案。
- 验收：
  - 可经设计文档 API 保存/读取 draft（documents 列表中按 docType=ontology 可见）；
  - 可按 ontologyId、topUnit、applicationId、moduleId 查询；
  - 版本和状态不能被重复插入或覆盖。

> 修订说明（2026-09-08）：原方案的 OntologyDraft / F_ONTOLOGY_DRAFT 取消，草稿定义改存 `F_APPLICATION_DOCUMENT`（DOC_TYPE=ontology），依据 [application-document-refactor-plan.md](../ai-prompt/reconsitution/application-document-refactor-plan.md) 预留的 DOC_TYPE 扩展点。草稿由此免费获得统一文档 API、lockDocument 并发通道、操作日志、导入导出和 Git 版本仓库（`modules/{mid}/documents/ontology.json`）能力；发布快照（不可变、版本序列、依赖 hash）仍建独立表。同日再修订：草稿按组拆分多文档（默认文档存顶层定义，组文档 DOC_NAME=groupId），校验/发布合并全部 ontology 文档（先例：publishModuleTables 合并 tableDesign 文档）。

### ONT-M1-005 数据库迁移

- 负责人：后端负责人、运维
- 依赖：ONT-M1-004
- 预计：4 人日
- DDL 口径：[ontology-storage-design.md](./ontology-storage-design.md) §3/§4，落 `document/sql/p10_create_f_ontology.sql`
- 进度（2026-09-10）：[p10_create_f_ontology.sql](../sql/p10_create_f_ontology.sql) 已就绪（4 张新表 + 回滚语句），`document/createTables.sql` 与 `locode-background-apis/src/test/resources/schema.sql` 已同步；**MySQL 专用测试库（192.168.137.63:30308/test）和开发库均已执行并验证通过**。开发库执行 [p11_alter_f_ontology_dependency_ids.sql](../sql/p11_alter_f_ontology_dependency_ids.sql) 后，`F_ONTOLOGY_DEPENDENCY.FROM_ID/TO_ID` 已扩展为 `varchar(192)`，用于承载统一数据库设计中的长来源标识；p10 已同步使用 192 长度。待办：H2 冒烟（随后端测试框架引入后补）。
- 工作内容：
  - 增加 F_ONTOLOGY_DEFINE；
  - 增加对象、动作和依赖索引表；
  - 增加唯一约束和查询索引；
  - 编写升级、回滚和空库初始化脚本；
  - 评估 JSON 字段在不同数据库类型上的兼容性；
  - 不修改现有表的生产数据（F_APPLICATION_DOCUMENT 已存在，仅需确认 DOC_TYPE 枚举约定，无 DDL 变更）。
- 交付物：
  - 正向迁移脚本；
  - 回滚脚本；
  - 数据库验收说明。
- 验收：
  - 在 H2 测试库和 MySQL 专用测试库（§9.0）执行成功；
  - 迁移失败不会破坏现有模块。

建议字段：

| 表 | 必要字段 |
| --- | --- |
| F_ONTOLOGY_DEFINE | ONTOLOGY_ID、VERSION、TOP_UNIT、APPLICATION_ID、MODULE_ID、PUBLISH_STATE、DEFINITION_JSON、DEPENDENCY_HASH、PUBLISHED_BY、PUBLISH_TIME、SOURCE_DRAFT_ID |
| F_ONTOLOGY_OBJECT_INDEX | ONTOLOGY_ID、VERSION、OBJECT_ID、LABEL、SOURCE_TYPE、SOURCE_ID、STATE、CONTENT_HASH |
| F_ONTOLOGY_ACTION_INDEX | ONTOLOGY_ID、VERSION、ACTION_ID、TARGET_OBJECT、KIND、RISK、IMPLEMENTATION_TYPE、DISCOVERABLE、EXECUTABLE |
| F_ONTOLOGY_DEPENDENCY | ONTOLOGY_ID、VERSION、FROM_TYPE、FROM_ID、TO_TYPE、TO_ID、DEPENDENCY_KIND、REQUIRED_VERSION、VERIFICATION_STATE |

> 草稿行的 schemaVersion、baseVersion、status、contentHash、diagnostics 作为 ontology 文档 definitionJson 的内部字段保存，不落独立列。

### ONT-M1-006 Manager 和版本服务

- 负责人：后端负责人
- 依赖：ONT-M1-004、ONT-M1-005
- 预计：6 人日
- 建议接口：
  - OntologyManager；
  - OntologyContextService；
  - OntologyValidationService；
  - OntologyBindingService；
  - OntologyRuntimeService。
- 工作内容：
  - 草稿创建、读取、修改和删除（经 OntologyDraftStore 走 ApplicationDocumentManager，DOC_TYPE=ontology）；
  - 基于 baseVersion 的乐观并发检查（写路径经 lockDocument 通道）；
  - 内容 hash 计算；
  - draft → validated → staged → approved → published 状态迁移；
  - 发布快照不可变；
  - 发布前写入依赖 hash；
  - 发布时合并模块全部 ontology 文档（默认 + 各组），快照进 F_ONTOLOGY_DEFINE 并重建索引；跨组 Link 与共享 valueType 引用在合并后校验；
  - 发布失败保持原版本不变。
- 验收：
  - 两个用户基于同一 baseVersion 修改时，后提交者得到冲突诊断；
  - 已发布版本不能通过普通更新接口修改。
- 进度（2026-09-09，待验证）：`OntologyManager`/`OntologyManagerImpl` 已实现——saveDraft（lockDocument 行锁 + baseVersion 乐观检查，冲突报 ONT-VER-301）、publishOntology（合并草稿 → F_ONTOLOGY_DEFINE 不可变快照（版本递增 + dependencyHash）→ 三张索引同事务重建 → 草稿状态置 published）、版本查询接口。platform-core 编译通过。说明：后端暂无测试框架（AGENTS.md），验收用例待引入 spring-boot-starter-test 后补；语义校验器（M2）接入后发布门禁才生效。

## 5.3 M2：来源绑定、候选导入和漂移检测

> 工作量提示：企业本体落地实践（FDE 系列报告第 16 篇）表明，中等复杂度项目中语义映射层（绑定、清洗、映射调试、漂移处理）的开发调试工作量通常占整体的五到六成，高于语义设计本身。M2 是本计划的“长极”里程碑：各适配器任务的人日估计应按此比例审视，进度风险优先向本里程碑暴露，ONT-EXT-001（LLM 辅助候选生成）的收益也主要体现在这里。

> M2 状态（2026-09-10，评审后）：M2-001 至 M2-107 主体实现已落地，但发布门禁、授权范围和验收证据尚需闭合，统一进入 [M1/M2 收尾](./m1-m2-closeout-plan.md)。下文“已完成”进度为历史实现记录，不等同于本轮验收通过。M2-106 的 `instance` 粒度及实例级权限过滤依赖 M5，保持延期；定义级上下文授权必须在 M3 联调前完成。已有生命周期、DDE 契约、跨工件引用、上下文和影响分析测试，执行结果由 CL-01/07 记录。

### ONT-M2-001 表和字段绑定适配器

- 负责人：后端负责人
- 依赖：M1 完成
- 预计：5 人日
- 建议类：
  - MetaTableOntologyBindingAdapter；
  - MetaColumnOntologyPropertyMapper；
  - MetaRelationOntologyLinkMapper。
- 工作内容：
  - 将 tableLabelName/tableComment 生成对象候选；
  - 将主键字段生成 key 候选；
  - 将 fieldLabelName/columnComment 生成属性候选；
  - 映射 fieldType、mandatory、defaultValue、sensitiveType、checkRuleId；
  - 从 MetaRelation 生成方向、关联列和基数候选；
  - 保存 inferred/user-confirmed/verified 状态。
- 验收：
  - 导入不会写入或修改现有 MetaTable；
  - 每个候选都有来源和置信度；
  - 缺主键、重复字段、关系列不存在时生成诊断。
- 进度（2026-09-10，已完成）：`MetaTableOntologyBindingAdapter` 已实现快速建模内核——从模块全部 tableDesign 文档取表/关系清单（与 publishModuleTables 同口径），按工作内容前四条生成候选对象/属性/关系（全部 rule-import + inferred + 置信度）；语义 slug 复用 `FieldType.mapToHumpName`，值类型优先用元数据已归一的 `fieldType`、缺失时用 `FieldType.mapToFieldType(columnType)` 归一（同步修复存量调用点 DataSchemaServiceImpl）；只读导入不改 MetaTable。兼容应用模块 ER 旧结构与数据库资源统一结构（`format=unified`）：从 `sources.draft/metadata/physical` 解析首选来源，元数据尚未发布时使用内嵌 physical 快照；同时解析 `graph.relations`、生成表/列来源版本 hash，并保留 `V_` 视图前缀避免同表名与视图语义 ID 冲突。`checkRuleId` 作为来源事实写入并提供 `check-rule` 依赖；单一字典引用（`referenceType=1`）从 `F_DATA_DICTIONARY` 生成 `valueTypes` 候选并建立 `enumRef`，复杂映射仍保留为来源事实交由 Agent/人工确认。试点 `tableDesign` 已导入 227 个对象、0 error、454 条 inferred 待确认提示，来源表和属性均带 hash。

### ONT-M2-002 DDE API 绑定适配器

- 负责人：后端负责人、AI/MCP 负责人
- 依赖：M1 完成
- 预计：5 人日
- **定位修订（2026-09-09）：不做语义猜测**——动作语义生成归 AI Agent（以本体为输入，EXT-001）；本适配器职责收敛为两类事实服务：① 存量实现清单（模块内已有 DDE API 的事实字段：optApiId/optName/optDesc/routeUrl/taskType/apiTag/发布时间），供逆向建模选择绑定、避免重复造轮子（工件复用率）；② 绑定对账（optApiId 存在性校验，支撑漂移检测与影响分析）。
- 建议类：
  - DdeOntologyBindingAdapter；
  - DdeActionContractMapper；
  - DdeOutputObjectMapper。
- 工作内容：
  - 输出模块 API 存量清单（事实字段，不含语义推断）；
  - 实现绑定存在性对账（isImplementationAvailable）；
  - 读取 extProps/schemaProps 的输入和返回契约（供 Agent 绑定与发布前对账使用，不做规则化语义识别）；
  - 将 API 参数映射到对象属性或 action parameter；
  - 将 API 返回结构映射到对象、列表或结果类型；
  - 只引用 OptApiInfo/OptApiDraft ID，不复制 dataOptDescJson。
- 验收：
  - 未发布 API 只能成为草稿实现，不能成为生产 action；
  - 参数类型不兼容时校验失败；
  - API 删除或禁用后动作变为 broken。
- 进度（2026-09-10，已完成）：`DdeOntologyBindingAdapter` 提供模块 API 存量清单和绑定对账；`isImplementationAvailable` 同时检查删除、禁用和未发布状态。新增 `DdeActionContractMapper`，将 `extProps.params/requestBody/responses` 归一化为参数和响应契约，供逆向建模与 Agent 复用；不读取或复制 `dataOptDescJson` 执行图。契约缺失保持宽松，明确声明的必填参数和类型不一致由 ONT-IMPL-401 阻断。

### ONT-M2-003 工作流生命周期适配器

- 负责人：后端负责人、工作流负责人
- 依赖：M1 完成
- 预计：5 人日
- 工作内容：
  - 从 FlowInfo 和 flowJsonDesc 识别状态/节点/转换；
  - 将 NodeInfo 的人工节点角色代码作为 transition.roles 事实带入；权限表达式不复制、不二次解释，仍以工作流定义为权威；
  - 将 FlowTransition 的条件映射到 lifecycle transition；
  - 将 FlowInstance/NodeInstance 的运行关联映射到对象实例；
  - 固定运行时引用的 flowVersion；
  - 不生成第二套工作流执行图。
- 验收：
  - 本体生命周期可以跳转到原流程设计；
  - FlowInfo 发布新版本时旧本体版本仍能解释旧实例；
  - 缺少流程版本或子流程时产生依赖错误。
- 进度（2026-09-10，已完成）：`WorkflowOntologyBindingAdapter` 生成生命周期骨架——取模块每个 flowCode 最新正式版本（flowVersion>0 且 NORMAL/PUBLISHED），nodeList → 状态集合、transList → transitions、firstNodeId → initial，NodeInfo.roleCode → transition.roles；目标对象、状态字段与 action 触发绑定留待 Agent/人工确认。适配器提供最新版本和固定版本查询、子流程缺失清单；漂移检测对动作实现和 lifecycle source 的固定 flowVersion 做 stale 对比，implementation 校验对固定版本及子流程做 broken/error 对账。权限表达式不在本体层二次解释，仍以工作流定义为权威事实。

### ONT-M2-004 页面投影适配器

- 负责人：前端负责人、后端页面负责人
- 依赖：M1 完成
- 预计：4 人日
- 工作内容：
  - 读取 PageDraft/PageDefine 的页面 ID、名称、数据结构和动作；
  - 识别列表、详情、编辑和流程待办投影候选；
  - 记录页面字段和本体属性的映射；
  - 记录页面动作按钮和本体 action 的映射；
  - 保存手工覆盖项。
- 验收：
  - 页面投影只读时不改变原页面；
  - 页面字段映射缺失时显示诊断而不是静默忽略。
- **定位修订（2026-09-09）**：与 M2-002 同口径——不做语义猜测；职责为页面存量清单 + 投影绑定对账。
- 进度（2026-09-10，已完成）：`PageOntologyBindingAdapter` 提供 `listPageInventory(moduleId)` + `isProjectionAvailable(pageId)`；字段/按钮语义映射仍属 M4 生成阶段，避免在 M2 依据字段名做猜测。

### ONT-M2-005 统一来源和依赖索引

- 负责人：后端负责人
- 依赖：ONT-M2-001 至 ONT-M2-004
- 预计：4 人日
- 工作内容：
  - 统一 sourceType/sourceId/sourceVersion/contentHash；
  - 建立 Object → Table/Column/Relation；
  - 建立 Action → API/Flow/Function；
  - 建立 Projection → Page/API/Flow；
  - 建立 Policy → RoleFormula/OptDataScope/RolePower；
  - 建立 元素 → requirement 章节（requirementRef：toType=requirement，toId=docId:sectionId，hash 口径见 [m1/requirement-traceability.md](./m1/requirement-traceability.md)，2026-09-09 增补）；
  - 提供正向和反向查询。
- 验收：
  - 给定任意来源工件能查询受影响的本体元素；
  - 给定 action 能查询其所有写入资源。
- 进度（2026-09-10，已完成）：依赖索引随发布重建（ONT-M1-006 publishOntology → 三张索引表），覆盖 object→table/column、property→column/valueType/function/check-rule、link→relation/object、action→dde-api/workflow/function/policy/object、lifecycle→object/action、projection→page/api/flow/action，以及元素→requirement 章节；requirement hash、checkRuleId、dictionaryCode 同时纳入 dependencyHash。ind_to/ind_from 双向查询 DAO 就绪。

### ONT-M2-006 漂移检测

- 负责人：后端负责人、运维
- 依赖：ONT-M2-005
- 预计：5 人日
- 工作内容：
  - 计算来源快照 hash；
  - 在读取、发布前和定时任务中执行验证；
  - 定义 verified、stale、broken、inferred；
  - 区分可自动修复和必须人工确认的变化；
  - 需求章节漂移：requirementRef hash 对比（归一化函数单点实现 `RequirementSectionHash`），产出 ONT-BIND-120/121 提示级诊断（ADR-9：不阻断）（2026-09-09 增补）；
  - 输出影响对象、页面、API、流程和 MCP 工具。
- 验收：
  - 删除列、改类型、删 API、改流程版本均能触发诊断；
  - 漂移不会自动改变 published ontology。
- 进度（2026-09-10，已完成）：`OntologyDriftDetector` 覆盖表/列删除 broken、列类型变更 stale、关系删除 broken、DDE API 发布版本漂移 stale、工作流固定版本漂移 stale、需求章节漂移。检测表结构时优先核对元数据，物理表尚未发布时使用 unified tableDesign 内嵌 physical 快照。Controller 提供 `POST /app/ontology/draft/drift/{applicationId}/{moduleId}`；只诊断不改本体（ADR-3/9）。试点 227 个对象、0 条漂移诊断并发布 `v2`。定时任务接入保留 M7。

## 5.4 M2：校验、上下文和影响分析

### ONT-M2-101 JSON 和引用校验器

- 负责人：后端负责人
- 依赖：ONT-M1-001、ONT-M1-003
- 预计：5 人日
- 工作内容：
  - JSON Schema 校验；
  - ID 唯一性；
  - 引用存在性；
  - 目标对象、参数和 property 类型；
  - enumRef、interfaceRef、policyRef 和 projectionRef；
  - 禁止未知扩展和危险字段。
- 验收：
  - 每个错误带 path 和稳定 code；
  - 错误定义不能进入 validated。
- 进度（2026-09-10，已完成）：`DefinitionSchemaValidator`（结构校验 ONT-SCH-101；禁止内容扫描 ONT-SEC-501）与 `ReferenceValidator`（悬空引用 ONT-REF-202 覆盖 link/transition.action/effect.property/effect.link/enumRef/functionRef/policyRef/group/key.properties/projection.object/lifecycle/projection.actions，引用 inferred 元素 ONT-REF-203）已实现，并接入统一校验门面。

### ONT-M2-102 语义图校验器

- 负责人：后端负责人
- 依赖：ONT-M2-101
- 预计：5 人日
- 工作内容：
  - 对象 key 必须存在且唯一；
  - link 的 from/to 必须存在；
  - link cardinality 与来源关系一致；
  - lifecycle 的 object/stateProperty 必须存在；
  - transition 必须可达且不能产生非法状态；
  - action.target、parameters、effects 和 lifecycle transition 一致；
  - interface 的 property/ability 不得冲突。
  - 未被任何 action 或 projection 引用的对象/关系产生 warning 级诊断（防止“纸上建模”）。
- 验收：
  - 构造的 cycle、孤立对象、悬空关系和状态死路均能被定位；
  - 无任何动作或投影引用的对象/关系产生 warning 诊断，但不阻断发布。
- 进度（2026-09-10，已完成）：`SemanticGraphValidator` 覆盖 id 重复/同义词、缺稳定业务键、纸上建模、inferred 未确认，以及生命周期死路/环（ONT-SEM-104/105，仅 info，不阻断发布）；`OntologyValidationService` 门面统一排序并接入校验端点和发布门禁。新增 `SemanticGraphValidatorTest`。

### ONT-M2-103 实现契约校验器

- 负责人：后端负责人、DDE/工作流负责人
- 依赖：ONT-M2-002、ONT-M2-003
- 预计：6 人日
- 工作内容：
  - DDE API 参数与 action parameter 对齐；
  - DDE 返回与 object/property 对齐；
  - workflow flowCode/version 存在；
  - workflow role 事实可追溯；power/unit 表达式只做存在性提示，解释权归工作流运行时；
  - page projection 引用存在；
  - function 实现类型在目录中；
  - 读 action 不得声明写 effects；
  - 写 action 必须声明风险、权限和审计。
- 验收：
  - API/流程契约错误在发布前发现，不等到运行时抛错。
- 进度（2026-09-10，已完成后端契约）：`ImplementationValidator` 对 DDE API、工作流、页面/API/投影、Function 实现做存在性对账；DDE 参数按归一化契约检查必填和类型（ONT-IMPL-401），工作流固定版本/子流程检查（ONT-IMPL-406/ONT-REF-201），query/read 动作禁止写 effects（ONT-IMPL-403），Function 实现类型和引用完整性（ONT-IMPL-405）。历史 ONT-IMPL-402 保留给流程状态字段深度对账，当前本体层以引用工作流权威定义为主，不在本体二次解释权限表达式。

### ONT-M2-104 权限和安全校验器

- 负责人：安全负责人、后端负责人
- 依赖：ONT-P0-003、ONT-M2-103
- 预计：5 人日
- 工作内容：
  - 验证 policyRef 存在；
  - 验证对象/属性/行/动作策略完整；
  - 验证 action 写入资源权限锚点；
  - 验证 sensitive property 未被默认暴露；
  - 验证 Agent 工具可发现和可执行标记；
  - 验证高风险动作的确认/审批策略；
  - 生成安全 warning 和 blocking error。
- 验收：
  - 高风险 action 没有 confirmation 或 audit 时不能发布；
  - 敏感字段无 property policy 时不能进入 Agent full context。
- 进度（2026-09-10，已完成）：`PolicyValidator` 覆盖高风险动作确认、策略锚点、审计（ONT-POL-031/034）、irreversible-write executable 硬阻断（ONT-POL-032）、写动作幂等键提示（ONT-POL-035）和 hide 属性投影暴露（ONT-POL-033）；接入统一校验与发布门禁。实例级权限执行仍在 M5。

### ONT-M2-105 跨工件校验

- 负责人：后端负责人
- 依赖：ONT-M2-101 至 ONT-M2-104
- 预计：6 人日
- 工作内容：
  - Object/Property ↔ Table/Column；
  - Link ↔ MetaRelation；
  - Action ↔ DDE/Workflow；
  - Lifecycle ↔ FlowInfo；
  - Projection ↔ PageDefine/OptApiInfo；
  - Policy ↔ 角色/数据范围/字段敏感性；
  - 计算依赖和发布顺序。
- 验收：
  - 试点本体能生成完整 dependency graph；
  - 删除一个来源工件时能给出完整影响列表。
- 进度（2026-09-10，已完成）：新增 `CrossArtifactValidator`，校验生命周期状态字段、states/initial/transition、动作 state/property/link effects 与对象/关系一致性；ReferenceValidator 补齐 projection→object/lifecycle/actions；发布索引覆盖来源工件、需求、check-rule 和投影动作。试点 dependency graph 由发布事务重建。

### ONT-M2-106 上下文服务

- 负责人：后端负责人、AI/MCP 负责人
- 依赖：ONT-M2-101、ONT-M2-105
- 预计：5 人日
- 工作内容：
  - summary；
  - full；
  - neighborhood；
  - instance（依赖 M5 运行时对象查询与实例权限，故实施阶段调整到 M5）；
  - 关键词、对象、动作、应用和模块过滤；
  - token/记录数量限制；
  - 权限过滤和敏感字段裁剪；
  - 按本体版本缓存。
- 验收：
  - 同一用户通过 API、MCP 和编辑器获取一致的上下文；
  - 不返回凭据、被拒绝对象的敏感信息或未发布实现。
- 进度（2026-09-10，已完成定义级上下文）：summary 支持 keyword/limit，full 剔除 hide/inferred，neighborhood 支持 depth=1/2 和 limit；响应带 ontologyId/version/generatedAt/truncated；按 ontologyId:version 缓存解析后的定义。Controller `/app/ontology/context/summary|full|neighborhood` 保留应用读权限。`instance` 粒度属于实例数据读取和行级权限，移至 M5 运行时服务实现；跨模块共享 valueType 合并保留 P4，MCP 同源暴露随 M3-003。

### ONT-M2-107 影响分析服务

- 负责人：后端负责人
- 依赖：ONT-M2-005、ONT-M2-105
- 预计：4 人日
- 工作内容：
  - 给定来源工件查询上游/下游；
  - 给定本体变更计算受影响 projection；
  - 给定 action 计算写入对象、流程、通知和外部系统；
  - 返回阻断项、警告项和建议发布顺序。
- 验收：
  - 变更订单状态字段可以列出页面状态徽标、审批流程和 API 返回的影响。
- 进度（2026-09-10，已完成）：`OntologyImpactService` 保留原正反查询，并新增 `/impact/analyze/source|element` 聚合端点——返回 impactCount、impacts、同版本 downstream、blocking/warnings、建议发布顺序；action 元素额外返回 effects 和 externalSystems。新增 `OntologyImpactServiceTest` 覆盖 column→property→projection/action→API 的下游追溯。

## 5.5 M3：后端 API 和 MCP/Agent

### ONT-M3-001 本体定义 Controller

- 负责人：后端负责人
- 依赖：M1、M2 校验基础
- 预计：5 人日
- 建议位置：`net.locode.platform.ontology.controller.OntologyDefineController`
- 工作内容：
  - 遵循现有 Controller、WrapUpResponseBody 和 CertificateFilter；
  - 提供 draft 创建、读取、修改、删除；
  - 提供 validate、impact、stage、approve、publish；
  - 所有接口接收 topUnit/applicationId/moduleId 范围；
  - 错误返回统一诊断列表。
- 建议接口：

~~~text
GET    /ontology/define/{ontologyId}
GET    /ontology/define/{ontologyId}/versions
POST   /ontology/draft
PUT    /ontology/draft/{ontologyId}
DELETE /ontology/draft/{ontologyId}
POST   /ontology/draft/{ontologyId}/validate
POST   /ontology/draft/{ontologyId}/impact
POST   /ontology/draft/{ontologyId}/stage
POST   /ontology/draft/{ontologyId}/approve
POST   /ontology/draft/{ontologyId}/publish
~~~

- 验收：
  - 开发者可以编辑草稿；
  - 只有授权角色可以 approve/publish；
  - 接口无法读取其他租户的本体。
- 进度（2026-09-09，部分提前完成）：为闭合 M1 退出门禁（可保存/读取草稿），草稿读写与发布子集已提前落地——`OntologyDefineController`（`/app/ontology`）：`GET/PUT /draft/{applicationId}/{moduleId}`（合并草稿读、baseVersion 乐观保存）、`POST /publish/{applicationId}/{moduleId}`、`GET /published/{ontologyId}`、`GET /versions/{ontologyId}`；权限沿用文档控制器口径（读=租户成员，写=开发者），操作日志 module=ontology。platform-core 与 background-apis 编译通过。说明：实际 URL 形态与上表建议不同（按应用/模块寻址而非 ontologyId 寻址，与文档表 API 一致）；validate/impact/stage/approve/删除 待 M2 校验器接入后补齐。

### ONT-M3-002 本体 Meta Controller

- 负责人：后端负责人、AI/MCP 负责人
- 依赖：ONT-M2-106
- 预计：3 人日
- 建议位置：`net.locode.platform.ontology.controller.OntologyMetaController`
- 建议接口：

~~~text
GET /ontology/meta/schema
GET /ontology/meta/object-types
GET /ontology/meta/actions
GET /ontology/meta/functions
GET /ontology/meta/policies
GET /ontology/context
GET /ontology/dependencies/{ontologyId}
~~~

- 验收：
  - summary/full/neighborhood 语义一致；
  - 结果包含本体版本和来源版本；
  - 支持 cursor 或分页，避免大租户一次返回全部内容。
- 进度（2026-09-11）：新增 `/app/ontology/meta/schema|object-types|actions|functions|policies`。完整 Schema 与服务端 `OntologyJsonSchema` 校验器读取同一份打包资源；分项接口返回根属性、目标定义及完整 `$defs`，引用可解析。单元测试验证防御性副本、四类分项和原 Schema 校验一致性。上下文 summary/full/neighborhood 的版本、预算和权限过滤沿用既有实现；Meta 契约本身不含租户业务数据。

### ONT-M3-003 MCP 本体只读工具

- 负责人：AI/MCP 负责人
- 依赖：ONT-M3-002
- 预计：5 人日
- 建议工具：

~~~text
ontology.search
ontology.get_model
ontology.get_object
ontology.list_actions
ontology.validate
ontology.get_impact
~~~

- 工作内容：
  - 将 MCP 输入 schema 与后端 DTO 对齐；
  - 默认 summary，命中后再取 full；
  - 工具响应带 ontologyVersion；
  - 过滤未授权对象、敏感属性和未发布 action；
  - 错误返回稳定 code，禁止把 Java 异常堆栈发送给模型。
- 验收：
  - 使用同一业务问题，Agent 能先搜索对象/动作，再请求详细契约；
  - 工具调用不产生生产副作用。
- 进度（2026-09-09，待验证）：locode-mcp 新增 5 个只读工具——`mcp__locode_ontology__summary/full/neighborhood`（已发布版本上下文，经后端 `/app/ontology/context/*`）、`mcp__locode_ontology__validate/drift`（草稿校验与漂移诊断）；工具定义/服务方法/处理器分发齐备，包类型检查通过；既有 17 个失败用例与 HEAD 一致（存量问题，与本次无关）。待办：响应带 ontologyVersion、越权过滤的端到端验证（需运行环境）。
- 进度（2026-09-11）：增加只读 `ontology_schema`，从 `/app/ontology/meta/schema` 返回服务端实际校验契约；与浏览器 Runtime 使用同一注册表和 handler。MCP/Runtime/脱敏回归 15 项通过，真实登录后工具列表含 6 个本体工具，`ontology_schema` 实际调用成功。上下文响应字段采用后端现有 `version`，不另造 `ontologyVersion`。
- 进度（2026-09-11，M3 上下文闭合）：新增 `/app/ontology/context/scope/{applicationId}/{moduleId}` 和只读 `ontology_scope`，返回模块内各本体的发布存储 ID、语义 ID、版本及来源依赖 hash。summary/full/neighborhood 统一返回 `ontologyId`、`version`、`sourceVersion`；即使触发 32 KiB 截断也保留这些元数据。Preview 将当前路由的 applicationId/moduleId 注入 Agent，活动文档快照进入会话元数据；外部 MCP 显式传 moduleId。真实脚本以 scope 返回的存储 ID 调 summary，并校验本体版本和来源版本一致。
- 验证（2026-09-11）：后端上下文/Meta/持久化共 8 项，7 项通过、1 个未配置 MySQL 分支跳过；MCP 本体和 Runtime 15 项通过；Preview 插件装配 18 项通过；MCP、bridge、Preview 类型检查通过。强制重打包后真实登录 HTTP/MCP 冒烟 `passed=true`，发现 7 个本体工具，scope 与 summary 均返回发布版本 2 及相同来源依赖 hash。草稿 451 条诊断保持不变，未发布或改写业务数据。
- 安全裁剪补充（2026-09-11）：可见对象属性、对象键、关系、动作实现和生命周期摘要保留 Schema 白名单内的来源绑定，供 full 上下文解释来源版本；被隐藏属性及不可见对象的来源仍随元素整体移除。安全与上下文回归 9 项通过。

### ONT-M3-004 locode-bridge 工具接入

- 负责人：AI/MCP 负责人、前端负责人
- 依赖：ONT-M3-003
- 预计：4 人日
- 工作内容：
  - 在浏览器 Agent Runtime 中注册本体只读工具；
  - 复用当前 PluginContext、权限确认和 workspace 上下文；
  - 支持当前 applicationId/moduleId/activeDocument；
  - 对 draft/validate/stage 操作明确标注副作用；
  - 加入插件边界测试。
- 验收：
  - preview 中的 Agent 与外部 MCP 返回同一语义结果；
  - context 不含其他应用的本体。
- 进度（2026-09-11）：Preview 宿主将当前 applicationId/moduleId 注入浏览器 Agent，模块发现工具默认使用当前 moduleId，活动文档写入会话元数据；浏览器 Runtime 与 stdio MCP 继续共用同一工具定义、handler 和后端上下文接口。作用域工具始终使用 `LocodeArtifactService` 已绑定的 applicationId，调用参数不能改写应用范围；后端再次执行模块访问校验。Preview 装配和 Runtime 只读副作用回归已补齐，真实浏览器对话式验收仍归 ACC-ONTO-003 集中执行。

### ONT-M3-005 技能库和知识引用

- 负责人：AI/MCP 负责人
- 依赖：ONT-M3-003
- 预计：4 人日
- 工作内容：
  - 新增 `skills/locode-ontology/SKILL.md`；
  - 新增对象、动作、上下文、校验和安全 references；
  - 在 API/DB/Flow/Page 技能中增加本体引用规则；
  - 让后端 schema 成为生成器的机器可读来源；
  - 增加离线校验脚本和示例。
- 验收：
  - AI 在生成 API、页面或流程前会先获取本体上下文；
  - 技能文档不重复维护已经由后端接口提供的参数规则。

## 5.6 M4：页面、API、流程投影和生成

### ONT-M4-001 生成计划和变更模型

- 负责人：AI/MCP 负责人、后端负责人
- 依赖：M2、M3
- 预计：4 人日
- 工作内容：
  - 定义 OntologyChangePlan；
  - 记录新增/修改/删除对象、属性、关系、动作和投影；
  - 记录生成来源、假设、置信度和用户确认；
  - 记录目标工件和 baseVersion；
  - 支持语义 diff 和物理 JSON diff。
- 验收：
  - 生成结果可以重复执行且不会覆盖用户手工修改；
  - 冲突能按字段和来源展示。

### ONT-M4-002 页面投影生成

- 负责人：前端负责人
- 依赖：ONT-M4-001、PageSchema 契约
- 预计：8 人日
- 工作内容：
  - 由 object 生成列表/详情字段建议；
  - 由 link 生成关系面板；
  - 由 action 生成按钮、表单和确认对话框；
  - 由 lifecycle 生成状态徽标和流程进度；
  - 由 policy 生成隐藏、只读、脱敏和不可执行；
  - 输出 PageSchema 草稿；
  - 保留 manualOverrides。
- 验收：
  - 试点对象可生成列表/详情/动作草稿；
  - 敏感属性不被自动放进页面；
  - 页面动作引用 actionId，不直接嵌入任意 URL。

### ONT-M4-003 DDE/API 投影生成

- 负责人：后端负责人、AI/MCP 负责人
- 依赖：ONT-M4-001、DDE 契约
- 预计：8 人日
- 工作内容：
  - 由 query action 生成请求/返回 schema；
  - 由 command action 生成参数映射和实现引用；
  - 从 object/link 生成查询上下文；
  - 从 effects 生成返回和事件摘要；
  - 写入 OptApiDraft 或 Gateway 草稿，而非 OptApiInfo 正式记录；
  - 执行 DDE 定义级校验。
- 验收：
  - 生成 API 草稿可被现有 Gateway 编辑器打开；
  - DDE validate 能定位 action 参数和节点错误；
  - 未发布 API 不进入本体 published projection。

### ONT-M4-004 工作流投影生成

- 负责人：工作流负责人、AI/MCP 负责人
- 依赖：ONT-M4-001、FlowInfo 契约
- 预计：8 人日
- 工作内容：
  - 由 lifecycle transition 生成流程节点/转换建议；
  - 由 action policy 生成角色、单位和权限表达式候选；
  - 由 action implementation 绑定已有 API；
  - 生成 FlowInfo 草稿或工作流编辑器文档；
  - 运行流程整图校验；
  - 不直接发布 flowVersion。
- 验收：
  - 生成流程能通过节点、转换、角色和权限表达式校验；
  - 业务人员能从 lifecycle 跳转到流程图。

### ONT-M4-005 跨工件发布计划

- 负责人：后端负责人、运维、QA
- 依赖：ONT-M4-002 至 ONT-M4-004
- 预计：5 人日
- 工作内容：
  - 计算表、API、流程、页面和本体的发布顺序；
  - 检查是否存在未发布依赖；
  - 允许只发布语义草稿，不允许部分生产动作；
  - 失败时输出待回滚的工件列表；
  - 记录 releasePlanId。
- 验收：
  - 发布前可预览所有副作用；
  - 任一依赖失败不会误标本体为 published。

### ONT-M4-006 AI 生成端到端试点

- 负责人：产品、AI/MCP、QA
- 依赖：ONT-M4-005
- 预计：5 人日
- 工作内容：
  - 准备自然语言需求；
  - Agent 获取 summary/full/neighborhood；
  - Agent 生成 object/action/projection 变更；
  - 调用 validate/impact；
  - 通过 stage 产生草稿；
  - 业务人员评审并记录修改。
- 验收：
  - 至少完成 3 个真实需求；
  - 记录每次生成的假设、诊断、人工修改和最终结果；
  - 与 P0 基线比较生成质量。

## 5.7 M5：运行时对象和受控动作

### ONT-M5-001 对象查询门面

- 负责人：后端负责人
- 依赖：ONT-M2-001、ONT-M2-106
- 预计：6 人日
- 建议类：OntologyRuntimeService、OntologyObjectQueryService
- 工作内容：
  - 按 objectType/objectKey 解析来源；
  - 单对象读取；
  - 属性白名单；
  - 一跳/两跳关系读取；
  - 分页、排序、缓存；
  - 使用 MetaObjectService、DDE query 或已登记 Function；
  - 应用/租户/数据服务权限检查。
- 验收：
  - 返回统一对象格式和 provenance；
  - 不允许调用任意 tableId；
  - 无对象实例权限时不泄露存在性。

### ONT-M5-002 Function 注册和执行

- 负责人：后端负责人
- 依赖：ONT-M1-002、ONT-M5-001
- 预计：5 人日
- 工作内容：
  - 定义 FunctionDescriptor；
  - 提供函数名、输入、输出、读写能力和来源；
  - 将安全的 DDE 查询/逻辑节点适配为 Function；
  - 通过白名单注册；
  - 隔离超时、异常和外部调用；
  - 禁止未登记脚本作为本体 Function；
  - Function 支持版本并行：新旧版本可同时注册，默认版本显式切换，历史版本保留用于审计与回溯；
  - AI/模型驱动的 Function 记录关键特征贡献度或决策依据摘要；
  - Function 声明实时/批量计算时效，批量重型函数不得作为 preview 或校验的同步依赖。
- 验收：
  - Function 能用于对象计算和页面展示；
  - Function 不能单独写入生产资源；
  - 超时/异常有统一诊断和审计；
  - 函数默认版本切换不影响仍引用旧版本的下游。

### ONT-M5-003 Action Preview

- 负责人：后端负责人、前端负责人
- 依赖：ONT-M2-103、ONT-M2-104、ONT-M5-001
- 预计：5 人日
- 工作内容：
  - 解析目标对象和 action；
  - 检查对象、属性、行、角色和数据范围权限；
  - 执行前置条件；
  - 计算属性/关系/流程/外部调用影响；
  - 返回确认要求、风险、幂等键建议和发布版本；
  - 保证无持久化副作用。
- 验收：
  - preview 不改变数据库、流程实例、消息或外部系统；
  - 前端可展示人类可理解的变更摘要。

### ONT-M5-004 Action Execute

- 负责人：后端负责人、安全负责人
- 依赖：ONT-M5-003
- 预计：8 人日
- 工作内容：
  - 定义 ActionExecutionRequest；
  - 检查本体 published version；
  - 检查确认令牌/审批令牌；
  - 检查幂等键和对象版本；
  - 进入 DDE、MetaObject 或 Workflow 实现；
  - 返回 action result、affected objects、next state、executionId；
  - 对外部调用使用已登记适配器。
- 验收：
  - 只有白名单 action 可执行；
  - 重复请求返回相同执行结果或明确冲突；
  - 失败不会错误返回成功状态。

### ONT-M5-005 事务、并发和补偿

- 负责人：后端负责人
- 依赖：ONT-M5-004
- 预计：6 人日
- 工作内容：
  - 复用 ResourceScope/TransactionScope；
  - 复用 MetaTable.checkVersionField/updateCheckTimestamp；
  - 定义 DDE/API/Workflow 的事务边界；
  - 对外部系统调用使用 outbox 或补偿记录；
  - 定义重试、超时和不可逆失败；
  - 保存依赖版本和执行上下文；
  - 为复合动作（多实现编排）预留 atomicity 契约：transaction 整体成败，或 partial-with-review 部分成功并进入人工复核队列；v1 只实现单实现动作。
- 验收：
  - 并发更新不会静默覆盖；
  - 外部调用失败可查询补偿状态；
  - 事务边界在文档和审计中可解释。

### ONT-M5-006 动作审计和业务事件

- 负责人：后端负责人、运维
- 依赖：ONT-M5-004
- 预计：5 人日
- 工作内容：
  - 定义 OntologyActionAudit；
  - 记录用户、Agent、模型、工具、ontologyVersion、artifactVersion；
  - 记录输入 hash、权限结果、前置条件、实现调用和结果；
  - 生成 ObjectEvent；
  - 提供按 action/object/executionId 查询；
  - 敏感参数脱敏。
- 验收：
  - 每个 execute 都有完整审计；
  - 审计记录不能被普通业务用户修改或删除；
  - 可从页面/MCP 结果跳转到执行记录。

### ONT-M5-007 运行时 API

- 负责人：后端负责人
- 依赖：ONT-M5-001、ONT-M5-003、ONT-M5-004
- 预计：3 人日
- 建议接口：

~~~text
GET  /ontology/runtime/objects/{objectType}/{objectKey}
POST /ontology/runtime/query
GET  /ontology/runtime/actions
POST /ontology/runtime/actions/{actionId}/preview
POST /ontology/runtime/actions/{actionId}/execute
GET  /ontology/runtime/executions/{executionId}
~~~

- 验收：
  - 所有运行时请求包含 user/topUnit/application/module 上下文；
  - 返回数据和工具契约稳定；
  - execute 接口不接受 rawSql/rawScript/任意NodeType。

## 5.8 M6：Ontology Studio 前端插件

### ONT-M6-001 插件脚手架和协议注册

- 负责人：前端负责人
- 依赖：ONT-M1-001
- 预计：4 人日
- 建议位置：`packages/editor-plugins/ontology`
- 工作内容：
  - 创建 package、README、manifest；
  - 注册 ontology 文件 renderer；
  - 注册侧边栏/活动栏入口；
  - 注册命令：open、validate、stage、publish、refresh；
  - 复用 editor-plugins/api 的 PluginContext；
  - 通过 host context 获取应用、模块、active document。
- 验收：
  - shell 和 preview 都能加载插件；
  - 未启用本体时不影响其他插件。

### ONT-M6-002 Schema 类型和文档转换

- 负责人：前端负责人
- 依赖：ONT-M1-001
- 预计：5 人日
- 建议位置：`packages/schema/types/ontology.ts`
- 工作内容：
  - 定义 TypeScript 类型；
  - 定义 JSON parse/serialize；
  - 定义默认值和版本迁移；
  - 定义 source reference、diagnostics、manualOverrides；
  - 用 fixture 与 JSON Schema 做契约测试。
- 验收：
  - TypeScript 类型与 JSON Schema 无漂移；
  - 未知 schemaVersion 可给出升级提示；
  - 往返序列化不丢失来源和诊断字段。

### ONT-M6-003 对象和关系画布

- 负责人：前端负责人
- 依赖：ONT-M6-001、ONT-M6-002
- 预计：8 人日
- 工作内容：
  - 对象节点、关系边和方向；
  - 缩放、搜索、按域过滤；
  - 点击节点显示来源和健康状态；
  - 从表/API/流程候选创建对象；
  - 关系冲突和基数错误可视化；
  - 变更进入 editor-core history。
- 验收：
  - 画布与 JSON 双向同步；
  - 拖动和布局不产生业务语义 diff；
  - 关系方向与后端校验一致。

### ONT-M6-004 对象属性和来源绑定面板

- 负责人：前端负责人
- 依赖：ONT-M6-003
- 预计：6 人日
- 工作内容：
  - 编辑 label、description、aliases、type、key/title/state；
  - 选择 MetaTable/Column/Relation/API 来源；
  - 展示 inferred/confirmed/verified/stale/broken；
  - 配置 enum、constraints、sensitive、property policy；
  - 展示来源 preview。
- 验收：
  - 业务人员不看数据库列名也能完成对象定义；
  - 修改来源映射后能立即看到诊断。

### ONT-M6-005 Action 和 Function 设计器

- 负责人：前端负责人、AI/MCP 负责人
- 依赖：ONT-M6-004、ONT-M2-103
- 预计：8 人日
- 工作内容：
  - action target、parameters、preconditions、effects；
  - implementation 选择；
  - risk、confirmation、idempotency、audit；
  - function 引用和读写能力；
  - 显示动作影响对象和权限。
- 验收：
  - 不完整或高风险配置在 UI 中阻断发布；
  - action 始终绑定稳定 actionId。

### ONT-M6-006 Lifecycle 和 Policy 视图

- 负责人：前端负责人、安全负责人
- 依赖：ONT-M6-005
- 预计：7 人日
- 工作内容：
  - 状态机画布；
  - transition/action/flowCode 关联；
  - 角色、单位、数据范围和属性权限；
  - read/preview/execute 三类权限；
  - 高风险确认策略。
- 验收：
  - 生命周期图与 FlowInfo 版本关系清晰；
  - 策略矩阵可说明“为什么能看/不能执行”。

### ONT-M6-007 诊断、diff 和影响面板

- 负责人：前端负责人
- 依赖：ONT-M2-103、ONT-M2-107
- 预计：5 人日
- 工作内容：
  - 按 severity/path/source 展示诊断；
  - 语义 JSON diff；
  - 来源物理 diff；
  - 影响对象、页面、API、流程和工具；
  - AI 假设、置信度和人工确认；
  - stage/review/publish 门禁。
- 验收：
  - 用户能从错误跳到修复位置；
  - 语义 diff 与来源 diff 可切换。

### ONT-M6-008 运行探索和动作预览

- 负责人：前端负责人、后端负责人
- 依赖：ONT-M5-003
- 预计：6 人日
- 工作内容：
  - object instance 详情；
  - 关系邻域；
  - 可用 action 列表；
  - preview 结果；
  - confirmation/approval；
  - execution result 和 audit link。
- 验收：
  - 用户只能看到服务端返回的可用动作；
  - preview 和 execute 的 UI 状态明确区分。

## 5.9 M7：测试、观测、灰度和推广

### ONT-M7-001 后端单元和集成测试

- 负责人：后端负责人、QA
- 依赖：M1-M5 对应实现
- 预计：8 人日
- 内容见第 9 节。

### ONT-M7-002 前端和插件测试

- 负责人：前端负责人、QA
- 依赖：M6 对应实现
- 预计：6 人日

### ONT-M7-003 MCP 契约和 Agent 回归

- 负责人：AI/MCP 负责人、QA
- 依赖：M3-M4
- 预计：5 人日

### ONT-M7-004 安全和越权测试

- 负责人：安全负责人、QA
- 依赖：M5
- 预计：6 人日

### ONT-M7-005 性能和容量测试

- 负责人：后端负责人、运维
- 依赖：M3、M5
- 预计：5 人日

### ONT-M7-006 观测和告警

- 负责人：运维、后端负责人
- 依赖：M3、M5
- 预计：4 人日

### ONT-M7-007 灰度开关和回滚

- 负责人：运维、后端负责人
- 依赖：所有核心功能完成
- 预计：4 人日

### ONT-M7-008 试点复盘和推广模板

- 负责人：产品负责人、QA
- 依赖：试点运行至少一个迭代周期
- 预计：4 人日

## 5.10 参考特性增补任务（2026-09；2026-09-08 追加 PolarDB 两项）

依据 [reference-features-analysis.md](./reference-features-analysis.md)（Semantica、allmeta Ontology、Foundry 2026、阿里云 PolarDB ONTOLOGY 及同类语义层工具特性分析）增补以下任务。这些任务依附既有里程碑，不改变 M0-M7 的依赖关系和阶段划分。

### ONT-EXT-001 LLM 辅助候选生成

- 负责人：AI/MCP 负责人、后端负责人
- 依赖：ONT-M2-001 至 ONT-M2-004（并入 M2 后期）
- 预计：4 人日
- 工作内容：
  - 在规则化候选导入之上，调用平台 LLM 基于表摘要、字段注释、API 描述和需求文档生成候选对象、属性、动作和状态语义；
  - 与规则导入结果做合并与去重（规则结果优先，LLM 只补语义缺口）；
  - 每个候选标注 inferred、附假设清单和置信度；
  - 设计时上下文可带 inferred 候选与证据；可信发布上下文排除未确认候选，置信度不能代替用户确认。
- 验收：
  - LLM 生成的候选与规则导入候选可区分来源；
  - 未确认候选不进入 published 本体；
  - 假设清单在 Studio 评审界面可见。
- 说明（2026-09-08）：本任务是逆向建模向导（ONT-EXT-006）LLM 模式的后端能力内核；向导的向导式交互（范围选择 → 预览精炼 → 确认入草稿）由 ONT-EXT-006 承载，宽表实体提取与候选 ActionType 生成开关也在此实现。

### ONT-EXT-002 定义级冲突检测

- 负责人：后端负责人
- 依赖：ONT-M2-102（并入 M2 校验器）
- 预计：3 人日
- 工作内容：
  - 检测同一业务对象的重复定义（含同义词命中）；
  - 检测跨模块对象命名与语义冲突；
  - 检测属性语义矛盾（同一属性在多处绑定冲突来源或类型不一致）；
  - 输出稳定诊断 code，与既有诊断格式一致。
- 验收：
  - 人为构造的重复对象、命名冲突、属性矛盾均能被定位；
  - 冲突不阻断草稿编辑，但阻断发布。

### ONT-EXT-003 决策记录

- 负责人：后端负责人、产品负责人
- 依赖：ONT-M1-006、ONT-M5-006
- 预计：2 人日
- 工作内容：
  - 在发布审计和评审流程中结构化记录决策：决策人、决策时间、理由、备选方案、依据（对象确认、审批意见、AI 假设采纳）；
  - 不建独立图节点，复用审计存储并增加字段；
  - Studio 评审界面展示历史决策链。
- 验收：
  - 关键发布与审批均可回溯决策理由；
  - 决策记录不可被普通业务用户修改。

### ONT-EXT-004 对象时间线

- 负责人：后端负责人、前端负责人
- 依赖：ONT-M5-001、ONT-M5-006（并入 M5 后期与 M6）
- 预计：4 人日
- 工作内容：
  - 新增 `GET /ontology/runtime/objects/{objectType}/{objectKey}/timeline` 聚合接口；
  - 按对象键合并本体审计、流程实例和操作日志，输出统一时间线结构（时间、操作者、动作、结果、来源）；
  - Studio 运行探索与详情页投影增加时间线面板；
  - 受实例读权限约束，无权限时段与条目不可见。
- 验收：
  - 试点对象可完整回放动作与状态变化历史；
  - 时间线条目可跳转到对应执行审计；
  - 不做 token 统计等 AI 层指标（后置）。

### ONT-EXT-005 事件驱动自动化评估

- 负责人：后端负责人、工作流负责人
- 依赖：M5 完成、P4 阶段
- 预计：2 人日（评估，不含实施）
- 工作内容：
  - 评估"对象状态/业务事件/时间计划条件 → 触发受控动作"的必要性与场景；
  - 明确复用定时任务代理与工作流引擎的实现路径，不新建执行引擎；
  - 产出决策备忘录，作为 v2 契约是否纳入 Automation 概念的依据。
- 验收：
  - 有明确的做/不做结论与理由；
  - 若做，给出动作风险、幂等与审计的边界定义。

### ONT-EXT-006 逆向建模向导（库表 → 本体）

- 负责人：后端负责人、前端负责人、AI/MCP 负责人
- 依赖：ONT-M2-001、ONT-EXT-001（并入 M2 后期）
- 预计：6 人日
- 工作内容：
  - 后端 `net.locode.platform.ontology.reverse` 子包：建模任务管理（范围、参数、结果快照）、快速建模（§15 规则 1-8 规则映射）、LLM 建模编排（业务背景、排除表、宽表实体提取、候选 ActionType 开关）、编译检查（类型名唯一、对象键存在、Link 引用有效）与可自动修复项标记；
  - 三步向导交互（参照 PolarDB ONTOLOGY，见方案 §15.1）：范围选择 → 候选预览与精炼（列表 + 图视图）→ 编译检查 → 确认入草稿；
  - 确认后写入模块级 ontology 设计文档（DOC_TYPE=ontology），候选标注 inferred、附假设清单与置信度；
  - 业务背景默认引用模块需求文档，允许补充自然语言说明；
  - 服务数据中台/数据治理场景：对无需求文档的存量模块，业务背景可完全手工输入。
- 验收：
  - 试点库表可经快速建模生成结构准确的候选（主键、关系、API 契约来自事实源）；
  - LLM 建模可补齐业务名称、同义词、动作含义，全部标注 inferred；
  - 宽表可被拆分为多个候选对象并由用户确认；
  - 编译检查能拦截无名冲突、缺对象键、悬空 Link 引用，可自动修复项一键修复；
  - 未确认候选不进入本体草稿。
- 进度（2026-09-09，进行中）：后端内核 `ReverseModelingManager.buildWizardPreview` 已实现——编排表结构候选（M2-001）+ 生命周期骨架（M2-003）+ API/页面存量清单（M2-002/004）+ 编译检查（复用 M2-101/102 校验器）+ 业务背景默认引用模块需求文档（ADR-8）；Controller 新增 `POST /app/ontology/reverse/preview/{applicationId}/{moduleId}`。候选全部 inferred、不写草稿（确认入草稿走 saveDraft）。待办：LLM 建模叠加（EXT-001）、前端向导接真实接口（M6）、按组拆分写入。

### ONT-EXT-007 结构变更检测与增量更新

- 负责人：后端负责人
- 依赖：ONT-M2-006（漂移检测）、ONT-EXT-006
- 预计：3 人日
- 工作内容：
  - 漂移检测增加逆向入口：库表结构变更后，按差异生成"增量更新本体草稿"建议（新增列→候选属性、删除列→属性失效标记、新表→候选对象、关系变更→Link 建议）；
  - 增量建议与既有草稿合并时保护用户手工修改（manualOverrides 优先）；
  - 变更批次可回顾：每次检测生成变更摘要，关联来源 hash。
- 验收：
  - 增列、删列、改类型、新表、关系变更均能生成对应增量建议；
  - 用户手工确认过的元素不被增量建议覆盖；
  - 漂移不会自动改变 published 本体（与 ONT-M2-006 一致）。

## 6. 具体技术设计任务

## 6.1 JSON 契约实施要求

### 顶层字段

必须包含：

~~~json
{
  "$schema": "locode.business-ontology/v1",
  "ontologyId": "stable-id",
  "displayName": "业务本体名称",
  "scope": {
    "topUnit": "tenant-id",
    "applicationId": "application-id",
    "moduleId": "module-id"
  },
  "version": {
    "number": 1,
    "state": "draft",
    "baseVersion": 0
  },
  "objects": [],
  "links": [],
  "actions": [],
  "provenance": {}
}
~~~

### ID 和引用规则

- ontologyId 在租户/应用/模块范围内稳定；
- objectId、propertyId、linkId、functionId、actionId、policyId、projectionId 在同一本体内唯一；
- 推荐使用语义 slug，不使用随机 UUID 作为唯一显示标识；
- sourceId 保留平台真实 ID；
- 引用不存在时为 error；
- 删除被引用元素必须经过影响分析；
- 改名默认只改 label，不改语义 ID；
- ID 迁移必须提供 alias 或 migration map。

### 版本规则

| 变更 | 版本要求 |
| --- | --- |
| 修改显示名、描述、同义词 | ontology patch，不改变语义版本 |
| 新增可选属性 | minor |
| 新增对象/关系/只读动作 | minor |
| 删除属性/关系/动作 | major 或显式迁移 |
| 修改主键、状态字段或关系方向 | major |
| 改变动作效果、权限或风险 | major，并要求重新审批 |
| 修改来源版本 | dependency version 变化 |

### 禁止字段和内容

本体定义不得包含：

- 数据库密码、访问令牌、Cookie、私钥；
- 未登记的 service URL 和外部凭据；
- 任意 SQL、任意脚本和任意 Java 类名；
- 未登记 DDE nodeType；
- 不带租户/应用边界的 data source ID；
- 模型 API key；
- 未经脱敏的生产实例数据。

## 6.2 后端领域结构

建议目录：

~~~text
net.locode.platform.ontology
├── po
│   ├── OntologyDefine.java
│   ├── OntologyObjectIndex.java
│   ├── OntologyActionIndex.java
│   └── OntologyDependency.java
├── dao
│   ├── OntologyDefineDao.java
│   ├── OntologyObjectIndexDao.java
│   ├── OntologyActionIndexDao.java
│   └── OntologyDependencyDao.java
├── dto
│   ├── OntologyDefinition.java
│   ├── OntologyContextQuery.java
│   ├── OntologyValidationResult.java
│   ├── OntologyDiagnostic.java
│   ├── OntologyImpactResult.java
│   ├── ActionPreviewRequest.java
│   └── ActionExecutionRequest.java
├── service
│   ├── OntologyManager.java
│   ├── OntologyContextService.java
│   ├── OntologyValidationService.java
│   ├── OntologyBindingService.java
│   ├── OntologyRuntimeService.java
│   └── OntologyPolicyService.java
├── service/impl
├── binding
│   ├── MetaTableOntologyBindingAdapter.java
│   ├── DdeOntologyBindingAdapter.java
│   ├── WorkflowOntologyBindingAdapter.java
│   └── PageOntologyBindingAdapter.java
├── reverse
│   ├── ReverseModelingManager.java        - 逆向建模任务管理（范围/参数/结果快照）
│   ├── QuickModelingService.java          - 快速建模：规则映射（方案 §15 规则 1-8）
│   ├── LlmModelingService.java            - LLM 建模编排（业务背景/排除表/宽表拆分/ActionType）
│   ├── OntologyCompileChecker.java        - 编译检查与可自动修复项标记
│   └── SchemaChangeMergeService.java      - 结构变更差异 → 增量更新草稿建议
├── validation
│   ├── DefinitionSchemaValidator.java
│   ├── ReferenceValidator.java
│   ├── SemanticGraphValidator.java
│   ├── ImplementationValidator.java
│   ├── PolicyValidator.java
│   └── DependencyValidator.java
├── runtime
│   ├── ObjectQueryFacade.java
│   ├── FunctionRegistry.java
│   ├── ActionExecutor.java
│   ├── ActionPreviewService.java
│   └── ActionAuditService.java
└── controller
    ├── OntologyDefineController.java
    ├── OntologyMetaController.java
    └── OntologyRuntimeController.java
~~~

实现时要遵循：

- 本体层代码全部收敛在 `net/locode/platform/ontology` 包内（2026-09-08 明确）：既有包的类只允许作为被调用的扩展点出现，本体逻辑不得写进 `resource`/`dde`/`workflow` 等包；
- 草稿读写经 `OntologyDraftStore`（service 包内）调 `ApplicationDocumentManager`，不直接操作 F_APPLICATION_DOCUMENT 的 DAO；
- PO 使用 `@Data`、`@Entity`、`@Schema` 和 `Serializable`；
- DAO 使用现有 BaseDaoImpl 和显式 bean 名；
- Manager 使用 `*Manager` 命名；
- Controller 使用 `@Controller`、`@WrapUpResponseBody`；
- 认证参数必须包含 topUnit/applicationId/moduleId；
- 权限检查不能只放在 Controller，Service 和 Runtime 也要再次检查；
- JSON 解析统一使用 Fastjson2，避免引入第二套 JSON 语义。

## 6.3 API 请求和响应契约

### Validate

请求：

~~~json
{
  "ontologyId": "sales-order",
  "baseVersion": 0,
  "definition": {},
  "options": {
    "checkSource": true,
    "checkPermissions": true,
    "checkImplementation": true,
    "strict": true
  }
}
~~~

响应：

~~~json
{
  "valid": false,
  "ontologyId": "sales-order",
  "baseVersion": 0,
  "dependencySnapshot": {
    "T_ORDER": "hash",
    "API_APPROVE_ORDER": "hash",
    "ORDER_APPROVAL@3": "hash"
  },
  "diagnostics": [
    {
      "severity": "error",
      "code": "ONTOLOGY.ACTION.IMPLEMENTATION_NOT_FOUND",
      "path": "/actions/order.approve/implementation/optApiId",
      "message": "绑定的 DDE API 不存在",
      "source": { "type": "OptApiInfo", "id": "API_APPROVE_ORDER" },
      "suggestions": ["选择已发布 API"]
    }
  ]
}
~~~

### Context

请求参数：

~~~text
topUnit
applicationId
moduleId
keyword
objectId
actionId
detail=summary|full|neighborhood|instance
depth=1|2
limit
cursor
~~~

响应约束：

- summary 不返回所有属性和实现细节；
- full 返回字段级 policy 和来源；
- neighborhood 返回指定深度内的对象/关系；
- instance 只有明确对象 key 且通过实例权限才返回；
- 所有结果带 ontologyId、version 和 generatedAt；
- limit 有服务端上限；
- 结果需要标注 truncated。

### Action Preview

请求：

~~~json
{
  "actionId": "order.approve",
  "ontologyId": "sales-order",
  "ontologyVersion": 3,
  "target": {
    "objectType": "order",
    "key": { "orderId": "O1001" }
  },
  "parameters": {
    "comment": "审批通过"
  }
}
~~~

响应必须说明：

- 可执行性；
- 所需权限；
- 前置条件结果；
- 将改变的属性和关系；
- 将触发的流程、消息和外部调用；
- 风险等级；
- 是否需要用户确认/业务审批；
- 建议幂等键；
- 预期 next state；
- 使用的本体和来源版本。

### Action Execute

execute 必须比 preview 多携带：

- previewId；
- confirmationToken 或 approvalToken；
- idempotencyKey；
- clientRequestId；
- ontologyVersion；
- 用户会话和租户上下文。

服务端必须重新检查权限和前置条件，不能信任 preview 时的结果。

## 6.4 权限实现矩阵

| 能力 | 需要检查 | 失败行为 |
| --- | --- | --- |
| 查看本体 schema | 租户、应用/模块可见权限 | 不返回本体 |
| 查看 object type | 本体资源查看权限 | 只返回无数据的诊断或拒绝 |
| 查看 object instance | object type、数据源/行策略、字段策略 | 不泄露实例存在性 |
| 查看 link | 源/目标对象、link policy、实例权限 | 返回空或拒绝，按安全策略统一 |
| 列出 action | action discover policy、对象可见性 | 不出现在工具列表 |
| action preview | object read、action preview、参数权限 | 返回 denied diagnostic |
| action execute | action execute、所有写资源权限、角色/数据范围、确认令牌 | 事务不执行 |
| 发布本体 | 应用开发者/管理员、依赖发布权限 | 本体保持草稿 |
| 发布高风险 action | 业务审批人、安全策略和 action 资源写权限 | 阻断发布 |

不要把 `canRead` 作为唯一布尔值。至少返回：

~~~json
{
  "canDiscover": true,
  "canReadSchema": true,
  "canReadInstance": false,
  "canPreview": false,
  "canExecute": false,
  "reasons": ["缺少区域数据范围"]
}
~~~

## 6.5 发布事务和回滚

本体发布采用两阶段：

### 阶段一：准备

- 读取 draft；
- 冻结内容 hash；
- 校验所有来源和依赖；
- 生成 release plan；
- 预览表/API/流程/页面发布顺序；
- 生成审批和风险摘要。

### 阶段二：提交

- 写入不可变 OntologyDefine；
- 按 release plan 发布依赖工件；
- 刷新本体对象/动作索引；
- 刷新 context cache；
- 写入发布审计；
- 若任一依赖失败，标记 release failed 并保留旧 published version。

回滚原则：

- 本体回滚只切回旧 published version；
- 不能用新版本解释旧流程实例；
- 已产生的外部副作用不能假设自动回滚；
- 外部失败通过补偿 action 或人工任务处理；
- rollback 产生独立审计记录。

## 7. 前端实现计划

## 7.1 Package 和插件边界

前端本体代码全部收敛在 `packages/editor-plugins/ontology` 独立插件包内（2026-09-08 明确）：跨包共享的契约类型集中在 `packages/schema`，对既有包的修改仅限注册式接入（插件注册、命令绑定、文档桥接），不把本体 UI 或状态逻辑写进其他插件或 apps。

新增：

~~~text
packages/editor-plugins/ontology/
├── src/plugin.tsx
├── src/types.ts
├── src/ontology-document.ts
├── src/api/
├── src/components/
│   ├── OntologyCanvas.tsx
│   ├── ReverseModelingWizard.tsx        - 逆向建模三步向导（范围选择→预览精炼→确认入草稿）
│   ├── ReverseModelingPreview.tsx       - 候选列表/图视图与编译检查面板
│   ├── OntologyObjectPanel.tsx
│   ├── OntologyPropertyPanel.tsx
│   ├── OntologyLinkPanel.tsx
│   ├── OntologyActionPanel.tsx
│   ├── OntologyLifecyclePanel.tsx
│   ├── OntologyPolicyPanel.tsx
│   ├── OntologyDiagnosticsPanel.tsx
│   ├── OntologyImpactPanel.tsx
│   └── OntologyRuntimeExplorer.tsx
├── src/state/
├── src/styles/
└── README.md
~~~

修改：

- `packages/schema`：增加 OntologyDefinition、诊断和 projection 类型；
- `packages/editor-ui`：注册 renderer、panel、command 和 document bridge；
- `apps/locode-shell`：接入 backend VFS 和文件打开；
- `apps/preview`：接入 preview workspace、权限和模拟 API；
- `packages/editor-plugins/api`：保留 API 插件为实现工件，不把本体逻辑复制进去。

## 7.2 前端状态和历史

本体编辑器必须支持：

- 本地 draft state；
- undo/redo；
- server validation diagnostics；
- baseVersion 和 conflict；
- semantic diff；
- source artifact references；
- manualOverrides；
- save/stage/publish 命令状态；
- feature flag。

对象画布位置、颜色和折叠状态属于编辑器视图状态，不应进入业务语义 diff，除非用户明确保存 layout。

## 7.3 页面生成预览

页面生成器不直接修改 PageDefine，流程应为：

~~~text
Ontology object/action
  → PageProjectionPlan
  → PageSchema draft
  → PageSchema validate
  → semantic/physical diff
  → user review
  → PageDraft save
~~~

必须保留：

- objectPropertyId → PageSchema field 的 mapping；
- actionId → button/action 的 mapping；
- manualOverrides；
- hidden/readonly/masked 的策略结果；
- 未支持的组件能力诊断。

## 7.4 前端测试任务

- Ontology JSON 往返序列化；
- schemaVersion 升级；
- 画布节点/边转换；
- source binding 编辑；
- diagnostics path 定位；
- semantic diff；
- action preview 表单；
- 权限状态展示；
- 插件 context 边界；
- shell/preview 两个宿主的加载。

## 8. MCP、Agent 和技能库实施计划

## 8.1 工具分层

### 只读工具

- ontology.search；
- ontology.get_model；
- ontology.get_object；
- ontology.list_actions；
- ontology.get_impact；
- ontology.validate。

### 草稿工具

- ontology.create_draft；
- ontology.stage_change；
- ontology.diff；
- ontology.request_review。

### 受控执行工具

- ontology.preview_action；
- ontology.execute_action。

受控执行工具默认不加载到普通只读 Agent。需要根据用户、应用、动作风险和确认状态动态提供。

## 8.2 Agent 调用协议

建议强制以下顺序：

~~~text
search
  → get_model
  → get_object（如需实例）
  → validate/impact
  → stage_change
  → human review
  → preview_action
  → confirmation
  → execute_action
~~~

工具说明必须包含：

- 业务用途；
- 目标对象；
- 所需输入；
- 只读/写入；
- 风险和确认；
- 返回 schema；
- 失败 code；
- 使用的 ontologyVersion。

## 8.3 MCP 测试和治理

- summary 不超过配置 token 上限；
- 同一用户外部 MCP 和浏览器 Runtime 返回一致；
- 未授权 action 不出现在 list_actions；
- draft/stage 不影响 published version；
- execute 必须经过 preview 和 confirmation；
- 工具调用日志关联到本体审计；
- 禁止工具参数传递 raw SQL、raw script、password 和 arbitrary node type。

## 9. 测试计划

## 9.0 测试环境（2026-09-08 增补）

本体层研发使用两类业务数据库作为测试环境，按测试场景分工：

| 环境 | 连接 | 用途 | 约束 |
| --- | --- | --- | --- |
| H2 文件数据库 | 本地文件库，零外部依赖 | 单元测试、DAO/服务集成测试、CI 默认环境、前端/契约测试的后端底座 | 不验证 MySQL 方言行为 |
| MySQL 专用测试库 | `jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC`（用户 root） | 验证 MySQL 方言敏感路径：迁移脚本、JSON 函数（JSON_EXTRACT/JSON_REMOVE/MD5 主键）、`SELECT ... FOR UPDATE` 行锁（lockDocument）、发布事务；逆向建模样例库（ONT-EXT-006 回归数据） | 专用 test 库、无有价值数据，可自由创建/删除测试表 |

使用约定：

1. MySQL 测试库的连接凭据只进开发/测试配置（如 `src/test/resources` 或本地 profile），不进生产配置与版本仓库公开文档之外的运行时配置；
2. 测试表统一使用 `ont_test_` 前缀，便于识别和清理；测试结束应删除，但误删他表不构成事故（库内无有价值数据）；
3. 涉及 SQL 方言的迁移脚本（ONT-M1-005）必须先在 H2 跑通、再在 MySQL 测试库验证后提交；
4. 逆向建模样例库（试点库表 DDL + 期望候选清单，见 m0/metrics-and-quality-gates.md §4）建在 MySQL 测试库，覆盖简单映射、宽表拆分、多表关系、排除表模式四类场景。

> 连通性验证：MySQL 测试库 192.168.137.63:30308 已于 2026-09-08 验证可达。

## 9.1 测试层级

| 层级 | 范围 | 目标 |
| --- | --- | --- |
| Schema 契约 | JSON Schema、TS 类型、Java DTO | 防止模型字段漂移 |
| 单元测试 | Validator、Mapper、Policy、Runtime | 验证局部规则 |
| DAO/服务集成 | 草稿、版本、索引、发布 | 验证持久化和事务 |
| 工件契约 | Meta/DDE/Workflow/Page | 验证跨领域引用 |
| MCP 契约 | tools/list、tools/call、错误和分页 | 验证 Agent 接口 |
| 前端组件 | Canvas、Panel、Diff、Preview | 验证交互 |
| E2E | shell/preview、生成、校验、stage | 验证用户链路 |
| 安全 | 租户、角色、行、字段、动作 | 防止越权 |
| 性能 | context、object query、preview | 确认容量和延迟 |
| 回归 | 原有表/API/流程/页面 | 确认兼容性 |

## 9.2 后端测试用例

建议类和场景：

~~~text
OntologyDefinitionSchemaTest
  - 最小定义通过
  - 缺 ontologyId 失败
  - 重复 objectId 失败
  - 非法 schemaVersion 失败
  - 危险字段失败

OntologyVersionManagerTest
  - draft 创建
  - baseVersion 冲突
  - published 不可覆盖
  - 版本列表和回滚

OntologyBindingServiceTest
  - MetaTable 候选对象
  - MetaRelation 候选 link
  - OptApiInfo 候选 action
  - FlowInfo 候选 lifecycle
  - PageDefine projection

OntologyValidationServiceTest
  - 悬空引用
  - key/property 类型
  - lifecycle 死路
  - action effect 不一致
  - source drift
  - dependency cycle

OntologyPolicyServiceTest
  - schema 可见但 instance 不可读
  - 字段脱敏
  - 行范围过滤
  - action preview 权限
  - action execute 写权限
  - 跨租户拒绝

OntologyRuntimeServiceTest
  - object query
  - neighborhood depth
  - function timeout
  - preview 无副作用
  - execute 幂等
  - 并发版本冲突
  - 审计完整
~~~

如果后端模块当前没有统一测试依赖，应先为对应模块补充 `spring-boot-starter-test` 或现有项目规定的测试依赖，再新增 JUnit/Mockito 测试；不能把 `mvn test` 通过当作本体能力已经验证。

## 9.3 前端测试用例

- ontology document parse/serialize；
- object/link graph conversion；
- action/lifecycle editor；
- semantic diff 不包含 layout 噪声；
- diagnostics path 映射；
- optimistic save conflict；
- preview/execute confirmation；
- permission state rendering；
- plugin context boundary；
- shell/preview host integration。

## 9.4 安全测试矩阵

至少组合以下维度：

| 维度 | 测试值 |
| --- | --- |
| 租户 | 当前租户、其他租户、不存在租户 |
| 应用 | 当前应用、同租户其他应用 |
| 角色 | 普通用户、开发者、管理员、审批人 |
| 数据范围 | 全量、区域、组织、本人、空范围 |
| 字段 | 普通、敏感、隐藏、只读 |
| 动作 | read、proposal、reversible-write、approval、irreversible-write |
| 入口 | 页面、HTTP API、外部 MCP、浏览器 Runtime |
| 状态 | draft、validated、published、stale、broken |

关键断言：

- 任何入口拒绝都不能泄露被拒绝实例存在性；
- action execute 会重新判断权限；
- preview 不产生副作用；
- 本体旧版本不会因新版本权限变化而被错误解释；
- 直接调用底层 DDE/API 仍按原有权限执行。

## 9.5 性能目标

第一阶段建议设为可调整的初始目标：

| 场景 | 目标 |
| --- | --- |
| summary context | P95 小于 500 ms |
| full context | P95 小于 1.5 s |
| 一跳 object query | P95 小于 800 ms |
| preview | P95 小于 2 s，不含外部写入 |
| dependency impact | 试点模块 P95 小于 2 s |
| 单本体对象索引 | 10,000 个对象定义以内查询无明显分页退化 |
| MCP summary | 默认不超过 8k tokens |

性能测试必须带租户、权限和缓存条件，不能只测无权限过滤的本地 mock。

## 10. 观测、运维和发布

## 10.1 日志和指标

必须记录结构化日志：

- ontologyId/version；
- tenant/application/module；
- operation；
- user/agent/tool；
- source versions；
- validation result；
- executionId；
- duration；
- result code。

建议指标：

~~~text
ontology_draft_create_total
ontology_validation_total{result}
ontology_validation_diagnostic_total{code}
ontology_source_drift_total{state}
ontology_context_request_total{detail}
ontology_context_latency_ms
ontology_action_preview_total{result}
ontology_action_execute_total{risk,result}
ontology_action_denied_total{reason}
ontology_action_duration_ms
ontology_action_audit_missing_total
ontology_generation_stage_total{artifact}
ontology_generation_conflict_total
~~~

## 10.2 Feature Flag

建议增加：

~~~text
ontology.enabled=false
ontology.context.enabled=false
ontology.generation.enabled=false
ontology.runtime.query.enabled=false
ontology.runtime.action.preview.enabled=false
ontology.runtime.action.execute.enabled=false
ontology.mcp.enabled=false
ontology.mcp.execute.enabled=false
~~~

支持全局、租户、应用、模块和用户白名单。动作 execute 默认只对试点模块和明确 actionId 开启。

## 10.3 灰度步骤

1. 关闭所有运行时写开关，只开启候选导入；
2. 对内部开发者开启 context 和 validate；
3. 对试点业务人员开启 Studio 和草稿生成；
4. 开启 page/API/flow stage，不开启生产发布；
5. 开启 object query；
6. 开启一个 reversible-write action；
7. 经过安全复核后才开启 approval action；
8. 复盘指标后决定是否扩大范围。

## 10.4 回滚

回滚触发条件：

- 越权事件；
- 本体 context 返回敏感数据；
- action 产生未预期副作用；
- 发布导致原有页面/API/流程不可用；
- P95 延迟超过目标两倍且无法在一个发布窗口内修复；
- audit 缺失。

回滚动作：

- 关闭 feature flag；
- 将 ontology published pointer 切回上一版本；
- 停止 MCP execute；
- 保留审计和失败执行记录；
- 恢复原有页面/API/流程入口；
- 创建 incident 和修复任务；
- 禁止直接删除本体数据以“清理现场”。

## 11. 文档和知识库任务

### ONT-DOC-001 本体 Schema 文档

- 写入 `document/model-design/ontology-schema-v1.md`；
- 描述字段、类型、引用、版本和示例；
- 与 JSON Schema 同步；
- 增加迁移规则。

### ONT-DOC-002 后端 API 文档

- 写入 `document/model-design/ontology-api-contract.md`；
- 描述请求、响应、错误码、认证和分页；
- 说明哪些接口只读、草稿或有副作用；
- 提供 curl 和 MCP 示例。

### ONT-DOC-003 试点建模指南

- 写入 `document/model-design/ontology-pilot-guide.md`；
- 描述从表、API、流程和页面创建候选；
- 提供对象确认、关系确认、动作确认和权限确认清单；
- 增加数据质量抽样诊断步骤与权威源仲裁规则说明；
- 记录常见误判。

### ONT-DOC-004 技能库同步

- 新增 locode-ontology skill；
- 更新 locode-db、locode-api、locode-flow、locode-page skill；
- 将机器可读契约作为规则来源；
- 删除与后端不一致的手工参数表。

### ONT-DOC-005 运维手册

- 写入 `document/model-design/ontology-operations-runbook.md`；
- 描述迁移、索引重建、漂移修复、缓存清理、回滚和审计查询；
- 加入事故处理和权限泄露处置；
- 加入移交验收三项实质检验：登记的业务/技术 owner 已实际处理过至少一次本体变更请求；变更评审流程可在无交付团队参与下独立运行一次符合向下兼容原则的 schema 调整；权威源数据异常有主动监控告警而非依赖人工巡检发现。

## 12. 评审和发布门禁

## 12.1 设计评审门禁

- [ ] 术语和边界已确认；
- [ ] 试点模块清单完整；
- [ ] JSON Schema 已评审；
- [ ] Action/Function 边界已确认；
- [ ] 权限矩阵已确认；
- [ ] 高风险动作白名单已确认；
- [ ] 版本和回滚规则已确认；
- [ ] 方案没有引入未经批准的图数据库或任意脚本运行时。

## 12.2 代码评审门禁

- [ ] 新增类遵循现有 package/命名/注入规范；
- [ ] 所有 Controller 有认证和租户检查；
- [ ] Service 有二次权限检查；
- [ ] JSON Schema、Java DTO、TS 类型和 fixture 对齐；
- [ ] 所有错误有稳定 code/path；
- [ ] published version 不可变；
- [ ] source hash 和 dependency snapshot 被保存；
- [ ] action execute 经过 preview/confirmation；
- [ ] audit 在成功、失败、拒绝、超时和重试场景都写入；
- [ ] 没有 raw SQL/raw script/credential 入口。

## 12.3 发布评审门禁

- [ ] 迁移脚本在空库和试点库通过；
- [ ] 回滚脚本已经演练；
- [ ] 原有回归测试通过；
- [ ] 安全矩阵通过；
- [ ] MCP 工具边界测试通过；
- [ ] 性能目标达到；
- [ ] 灰度 feature flag 可用；
- [ ] 监控、告警和审计查询可用；
- [ ] 业务负责人确认对象、状态和动作；
- [ ] 业务负责人确认生成页面/API/流程；
- [ ] 高风险动作有审批人和紧急关闭人。

## 13. 试点验收脚本

以下脚本作为第一个端到端验收场景。

### 场景 A：导入和确认

1. 选择试点模块；
2. 执行候选导入；
3. 查看对象、属性、关系、API、流程和页面来源；
4. 确认订单、客户和审批对象；
5. 修正一个字段显示名和一个关系方向；
6. 保存 draft；
7. 验证 audit 和 content hash。

预期：

- 所有修改只存在于 draft；
- 来源对象未被修改；
- 候选置信度变为 user-confirmed。

### 场景 B：校验和漂移

1. 将一个 action 绑定到不存在的 API；
2. 调用 validate；
3. 查看 path/code/suggestion；
4. 修复 API 绑定；
5. 修改来源表字段类型；
6. 再次 validate；
7. 查看 stale/broken 和影响列表。

预期：

- 诊断准确；
- published version 不被修改；
- 页面/API/流程影响可见。

### 场景 C：AI 生成草稿

1. 用户提出“为待审批订单生成列表、详情和审批流程”；
2. Agent 调用 ontology.search；
3. Agent 调用 ontology.get_model；
4. Agent 生成 object/action/projection 变更；
5. 调用 validate/impact；
6. stage 页面/API/flow draft；
7. 业务人员查看语义 diff 和物理 diff；
8. 业务人员修改一个字段并重新校验。

预期：

- Agent 不直接发布；
- 生成结果引用 actionId/objectId；
- 业务修改不被二次生成覆盖；
- 失败原因可解释。

### 场景 D：对象读取和动作预览

1. 用户打开订单对象；
2. 查看客户关系和风险等级；
3. 查看可用 action；
4. 调用 order.approve preview；
5. 模拟普通用户、区域外用户和审批人；
6. 验证不同权限结果。

预期：

- 只能看到允许的实例和属性；
- preview 无写入；
- 缺权限时不泄露订单存在性。

### 场景 E：受控执行和回滚

1. 用户确认 preview；
2. 执行一个 reversible-write action；
3. 重复发送同一幂等键；
4. 模拟并发版本冲突；
5. 模拟 DDE/API 失败；
6. 查询 executionId 和审计；
7. 关闭 feature flag。

预期：

- 重复请求不产生重复业务结果；
- 并发冲突可解释；
- 失败有补偿/待处理状态；
- 关闭开关后原有工件路径仍可运行。

## 14. 风险、阻塞和替代路径

| 风险/阻塞 | 判断标准 | 应对 |
| --- | --- | --- |
| 无法确定试点业务语义 | 业务负责人不能确认对象/动作 | 先交付只读候选和标注，不进入运行时 |
| 现有权限无法统一 | 同一 action 在不同入口规则不同 | 先只读和 preview，补齐 Policy Adapter 后再 execute |
| DDE 契约无法自描述 | 参数只能运行时发现 | 先实现后端 operation schema 查询，再做 action projection |
| 工作流状态不能映射 | 流程没有明确业务状态字段 | 先把 flow 作为 projection，不自动生成 lifecycle |
| 页面 Schema 变化频繁 | 生成结果容易失效 | 先做建议和 diff，不自动写正式页面 |
| 数据库 JSON 字段不兼容 | 迁移无法在目标库通过 | 保留 JSON 文本/平台通用类型，先做兼容适配 |
| 性能不达标 | context/object query 超时 | 限制邻域深度、建立索引、缓存 summary、延后复杂聚合 |
| AI 生成误判 | 人工修正率高 | 提高确认门槛，增加样例和 domain-specific hints |
| 资源不足 | 无专职前端/QA | 缩小到只读本体、validate 和 MCP context |

### 最小可交付替代路径

如果完整计划无法一次实施，必须按以下优先级缩减：

1. JSON Schema + ontology 草稿文档存储/OntologyDefine；
2. 表/API/流程只读绑定；
3. validate + context；
4. MCP 只读；
5. 页面/API/流程草稿生成；
6. Studio 最小对象列表和诊断；
7. object query；
8. 单个 reversible-write action；
9. 其他高风险动作延期。

任何情况下都不应跳过版本、权限、诊断和审计直接开启 Agent 写入。

## 15. 每周执行模板

每周至少输出：

~~~text
本周完成：
- 任务 ID、代码/文档、测试结果

本周发现：
- 新增约束、来源漂移、权限问题、性能问题

本周决策：
- 业务语义、接口、版本或安全决策

下周计划：
- 任务 ID、负责人、依赖

阻塞项：
- 阻塞原因、所需决策、最晚解决时间

质量指标：
- 校验一次通过率
- 诊断数量
- 生成人工修改率
- context P95
- action preview/execute 成功率
- 审计完整率
~~~

## 16. 首个 Sprint 建议

第一个 Sprint 不做生产写入，目标是把契约、试点和只读草稿基础搭起来：

### 后端

- [ ] ONT-P0-001 术语决策；
- [ ] ONT-P0-002 试点盘点；
- [ ] ONT-M1-001 JSON Schema 初版；
- [ ] ONT-M1-003 诊断 DTO 和错误码；
- [ ] ONT-M1-004 Draft/Define PO；
- [ ] ONT-M1-005 迁移脚本初版；
- [ ] ONT-M1-006 草稿 CRUD；
- [ ] ONT-M2-001 表/列候选导入。

### 前端

- [ ] ONT-M6-001 插件脚手架；
- [ ] ONT-M6-002 Schema 类型；
- [ ] 本体文件打开和只读 JSON 预览；
- [ ] 诊断列表最小组件。

### AI/MCP

- [ ] ONT-M3-003 ontology.search mock/contract；
- [ ] ontology.get_model summary；
- [ ] ontology.validate；
- [ ] 技能库 Schema 引用初版。

### QA/运维

- [ ] 试点 fixture；
- [ ] 数据库迁移空库演练；
- [ ] 跨租户读取拒绝测试；
- [ ] JSON Schema 契约测试；
- [ ] baseline 指标记录。

Sprint 完成门禁：

- 可以创建一个 draft；
- 可以导入至少一个表对象和字段；
- 可以返回 summary；
- 可以定位一个校验错误；
- 本体功能关闭时原有系统无行为变化。

## 17. 计划维护规则

- 每完成一个任务，更新任务状态、提交号和验收证据；
- Schema 变更必须同步更新 JSON Schema、Java DTO、TS 类型、fixture 和 MCP；
- API 变更必须同步更新 OpenAPI、MCP 工具描述和测试；
- 权限或风险规则变更必须更新安全矩阵和发布门禁；
- 任何新增动作都必须补充 preview、execute、幂等和审计测试；
- 任何来源映射变化都必须补充 drift fixture；
- 计划文档只记录实施决策和任务，不复制全部产品设计；
- 方案变更时，在本计划的变更记录中记录原因。

### 变更记录

| 日期 | 版本 | 变更 | 原因 |
| --- | --- | --- | --- |
| 2026-07-30 | v1.0 | 初版开发计划 | 基于业务本体建设方案和官方 Ontology 概念核对 |
| 2026-09-01 | v1.1 | 增补 ONT-EXT-001~005 参考特性任务：LLM 辅助候选生成、定义级冲突检测、决策记录、对象时间线、事件驱动自动化评估 | Semantica、allmeta Ontology、Foundry 2026 及同类语义层工具特性分析（reference-features-analysis.md） |
| 2026-09-04 | v1.2 | 对照 FDE 落地实践增补：M2 语义映射层工作量提示、试点数据质量抽样（ONT-P0-002）、孤立定义 warning（ONT-M2-102）、Function 版本/可解释性/时效治理（ONT-M5-002）、复合动作 atomicity 预留（ONT-M5-005）、fixture 覆盖新契约字段（ONT-M1-001）、移交验收三项实质检验（ONT-DOC-005） | 《前沿部署工程16：本体论理论深度阐述》（FDE 企业落地系列报告）对照分析 |

## 18. 交付结果清单

最终交付应至少包含：

~~~text
文档：
  ontology-enhancement-proposal.md
  ontology-development-plan.md
  ontology-schema-v1.md
  ontology-api-contract.md
  ontology-pilot-guide.md
  ontology-operations-runbook.md

后端：
  ontology PO/DAO/Manager/Controller
  Schema/引用/语义/权限/依赖校验器
  来源绑定和漂移检测
  context/impact/runtime API
  action preview/execute/audit
  数据库迁移和回滚

前端：
  schema/types/ontology
  editor-plugins/ontology
  Ontology Studio
  页面/API/流程投影预览
  diagnostics/diff/impact/runtime explorer

AI/MCP：
  ontology tools
  bridge tools
  skills/references
  summary/full/neighborhood contracts

质量：
  单元/集成/契约/E2E/安全/性能测试
  fixture 和回归数据
  监控、指标、告警和审计查询
  灰度、回滚和试点复盘
~~~

本计划的核心实施顺序是：

> **先冻结契约，再保存版本；先建立来源和校验，再生成工件；先只读和预览，再开放受控动作；先试点和审计，再规模化推广。**

## 2026-09-10 后续实施进度：M3 工具契约与业务确认

- 方案文档提交 `e4f3b144d` 已推送至 origin/feature/ontology（含先前收尾提交 `268b2af70`）；本节及后续代码尚未提交。
- M1/M2：用户已确认两个对象候选范围及投资业务员的最小定义发现范围，见[确认单第 6 节](./m0/approval-business-mapping.md)。关系基数/历史例外和状态映射仍未确认。真实来源工件复核通过；Oracle 业务资源连接失败，数据汇总保持 unknown，不作零异常结论。
- M3-003：summary 新增 keyword/limit、neighborhood 新增 depth/limit，从发现 Schema、handler 到 HTTP 查询参数一致传递。限制分别为 limit 1–200、depth 1–2；未指定保持后端默认，非法类型/范围在网络调用前拒绝。
- M3-004：浏览器 Runtime 已复用同一工具注册表及 handler，本轮补充同源契约测试；浏览器 Runtime 与外部 wire-name 调用结果一致，声明只读且不触发写确认/工作区刷新。尚非真实浏览器 E2E 完成。
- 验证：5 项本体工具契约 + 7 项 Runtime 回归 + 2 项输出脱敏，共 14 项通过；构建 core/node 的类型产物后 MCP 包 tsc --noEmit 通过。Java 上下文/权限 8 项通过；真实来源测试 1 项通过。业务汇总采集报告明确记录 Oracle 连接失败，不计业务验收通过。
- 下一步：按已确认范围制作业务检索问题集并验证，补足模型选择/版本证据和 M3 剩余 API/技能任务；Oracle 与业务设计具备条件后再复核关系及状态，本轮停止重试。M3 未整体宣布完成，M4/M5 按能力依赖推进。

### 试点基线调整（2026-09-10，用户明确项目仍在开发中）

商务厅项目现有工作流未经业务确认，Oracle 当前不可连接。该项目改作开发中参考案例，保留已确认的对象候选范围及最小定义发现范围；不把工件的正式版本/存在性视为业务批准，不用现有流程推定生命周期、状态转换和动作正确性。

当前 M3 以不依赖真实流程执行的定义检索、授权过滤、工具契约和隔离案例为研发验收内容；可继续开发。业务基数、流程设计与真实执行作为后续独立确认，不因环境不可用伪造结果，也不阻塞全部研发。本轮不继续尝试 Oracle。隔离审批检索问题集只能证明软件行为，不能作为商务厅真实业务验收或收益对照实验。

### 补充验证样例：阶段5流程业务集成

按用户建议，使用[阶段5验证方案](./m1-m2-stage5-validation-plan.md)补充 M1/M2 技术验证。该目录提供 DDE 编排、三表语义和真实 MySQL 测试，适合作为独立可复现样例；并非完整 FlowInfo 审批定义。先复跑 demo 基线，再接入本体 Schema/保存发布/来源绑定/漂移/权限测试，不能把底层 demo 通过直接视作本体验收完成。商务厅只保留开发中案例及已确认范围，停止 Oracle 重试。

M3 新增的审批定义检索回归包含 8 个固定关键词场景（对象/查询发现、写动作不开放、未知问题、未授权角色），Java 9 项上下文/安全测试通过。这是隔离软件回归，不是自然语言收益对照或真实业务验收。

阶段5基线复跑：8 项中 4 项通过、4 项 MySQL 通信/连接超时错误、0 项断言失败；未宣布全通过。待环境稳定后复跑，详见验证方案第 5 节。该环境问题不阻塞 M3 离线工具契约开发。


### 阶段5验证落地（2026-09-11）

已增加 `stage5-integration-pilot.json` 与 `OntologyStage5IntegrationTest`，将三表对象及三个写动作接入真实本体保存、发布、依赖索引、来源漂移与权限上下文服务。fixture 保持 inferred，仅隔离测试模拟评审；DDE 工件与角色读取为 stub，未构造正式业务生命周期。

最终离线回归 10 项通过、1 项 MySQL 分支跳过；M3 MCP/Runtime/脱敏 14 项通过。联网组合 10 项中 2 项通过、8 项连接错误，MySQL 完整验收仍未完成。修复操作日志测试对遗留表自增序列的初始化，并新增 `Run-OntologyTests.ps1 -Stage5` 可复现入口。细项、证据与边界见阶段5验证方案第 6 节。M1/M2 技术映射验证取得进展，不据此标记业务闭环或整个 M3 完成；M3 技能库及真实登录消费验证继续保留待办。


阶段5联网状态更新（2026-09-11 06:28）：用户通知网络恢复后重跑 `-Stage5`，10/10 全部通过（DDE 8 项、本体 H2/MySQL 2 项），无失败、错误或跳过，耗时 3 分 24 秒。日志 `locode-platform-core/target/ontology-stage5-network-retry.log`。阶段5 MySQL 技术验证已通过；真实登录 HTTP/MCP、业务执行闭环及 M3 技能库待办保持不变。


2026-09-11 过程记录：用户曾将真实登录 HTTP/MCP 与业务闭环暂缓，并确认采用隔离“申请→审批→完成”测试场景。当天网络恢复后已完成该场景及 HTTP/MCP 复验，最终结果以下方“真实 HTTP/MCP 与隔离审批复验结果”为准；本段只保留决策来源，不再表示当前状态。


### M3 技能接入进展（2026-09-11）

ONT-M3-005 已新增 `locode-www/skills/locode-ontology/SKILL.md` 及对象/动作、上下文生成、校验安全三份引用文档。API/DB/Page/Flow 技能加入可选本体消费规则，技能包 manifest 新增独立 ontology 路由；原有工件路由不强制加载本体。规则使用真实工具名 summary/full/neighborhood/validate/drift 与响应字段 version，区分定义发现和业务执行授权，不复制工具参数限值。

技能包构建及一致性检查通过（11 个技能），安装/资源读取/ZIP 与 npm 一致性/Vite 消费/工作流回归 12 项通过。该结果验证分发契约，不代表真实 Agent 业务使用已联合验收。M3-005 的任意本体文件离线 Schema 校验与机器可读 Schema 分发仍待实现，当前引用后端使用的唯一规范文件，不维护第二份手写 Schema。

M3-005 更新（2026-09-11）：新增无第三方运行时依赖的 `validate-ontology-json.mjs`，从仓库规范文件或 `ontology_schema` 保存的临时文件加载 Schema，支持当前规范实际使用的约束关键字；真实审批试点本体通过，未知字段负例被拒绝。技能包行为/分发回归增至 13 项。离线脚本只覆盖 JSON Schema，跨工件、策略和来源检查继续由后端 `ontology_validate` 完成。`skill-creator` 官方 quick_validate 在本机因缺 PyYAML 未执行成功，仓库自身的 frontmatter/打包、资源读取和行为测试已通过；该工具环境项不影响产物运行。


### 真实 HTTP/MCP 与隔离审批复验结果（2026-09-11 07:56）

用户恢复本项验收后已完成以下实测：

- 真实登录 HTTP 200/code=0，匿名草稿和隔离实例读取均 HTTP 401。草稿读取、版本、诊断、已发布快照可访问；MCP 初始化、工具列表、ontology_validate 与 ontology_summary 实际调用成功，报告 passed=true。现有审批试点草稿仍有 451 条诊断，已发布版本仍为 2；本次没有批量确认或发布该草稿。
- 隔离应用 ot4eab7f / 模块 6VbL4PzFQLm6tgO-6wzQwA，流程 ontf4eab7f856179 v1，实例 onti4eab7f856179：真实创建→申请待办→申请提交→审批待办→agree→实例 C。最终活动节点=0、待办=0，requestStatus=approved，_approveResult_approve=agree，审批节点 tag=agree，流程日志 3 条，隔离报告 passed=true。
- 流程已禁用以防新增实例，定义/已完成实例与日志保留供复查；未删除审计证据，未访问 Oracle。业务数据仅为该流程内的测试申请变量。
- 修复 FlowLogQueryServiceImpl.listFlowActionLogs 把 workflow 当租户传入的问题：使用实例所属租户，将 workflow 作为 moduleId 过滤，分页显式设为 1/200。流程日志接口说明最近 200 条，更多数据使用系统日志分页接口。针对租户/模块及分页参数的回归测试 1 项通过，真实流程接口已读回 3 条。
- 重打包时发现后台增量 jar 可能保留旧 core，已改用 forceCreation、停止占用 jar 的进程后打包，并核对嵌入依赖与最新 core 字节一致。后台保持运行，PID 见 target/ontology-runtime/backend.pid。

证据：`locode-platform-core/target/ontology-http-mcp-smoke.json`、`ontology-http-mcp-retry.log`、`ontology-isolated-approval.json`、`ontology-flow-log-query-test.log`；启动及复跑命令见测试环境信息文档。

验收边界：本轮通过的是本体定义 HTTP/MCP 消费与独立真实审批引擎闭环。单一真实测试账号分步扮演申请/审批，非双账号权限隔离验收；申请变量不是独立业务表，未进行浏览器页面或业务 API/表联动，也未通过本体动作执行审批。因此不能将完整产品业务闭环、商务厅业务确认或整个 M3 一并标记完成。后续联合验收仍保留双账号、页面、独立业务数据及本体—工件贯通项。

### 最终集中验收待办

执行与覆盖矩阵统一见[联合验收方案第 4～8 节](./ontology-m1-m6-joint-acceptance.md)：审批主路径、已有数据统计辅路径及权限/并发/失败等分支映射以下 ACC 项。当前状态不因方案编制而改变；Oracle、451 条诊断处置、业务签认和三个真实需求作为 EXT-01～04 单列。

以下事项不阻塞 M3 的定义检索、工具契约和技能开发，统一放到专门验收阶段执行：

- `ACC-ONTO-001`：使用申请人、审批人两个独立账号验证待办隔离、非办理人提交拒绝和审批职责分离。
- `ACC-ONTO-002`：增加独立测试业务表、保存/查询 API 和页面，验证业务记录、`flowOptId`、流程终态及审计记录一致；完成后清理或归档隔离应用 `ot4eab7f`。
- `ACC-ONTO-003`：在浏览器 Preview 中完成页面发起、待办进入、审批和结果查看；核对浏览器 Runtime 与外部 MCP 返回同一 `ontologyId/version` 和可见字段。
- `ACC-ONTO-004`：待 M5 动作执行网关完成后，验证“定义发现不等于执行授权”、确认提示、幂等、审计和拒绝路径；当前 MCP 仍保持只读。
- `ACC-ONTO-005`：逐项审阅审批试点剩余 451 条语义诊断，不批量把 inferred 改为 verified；商务厅 Oracle 恢复且流程经过业务确认后，再核查 `DJ_ID` 基数和生命周期。
- `ACC-ONTO-006`：由业务负责人签认对象边界、动作语义、角色范围和验收结果。阶段5与隔离流程的技术测试不能替代该签认。

集中验收应保存账号角色、请求标识、版本、终态、拒绝证据和清理结果，但不得在仓库中写入密码、会话 token 或业务敏感明细。

### M3 设计模式工具入口补齐（2026-09-11）

- 修复 Agent 设计模式白名单遗漏本体工具的问题：schema、scope、summary、full、neighborhood、validate、drift 七项工具现在可用于设计模式；沿用只读副作用声明和后端权限检查。
- `ontology_scope` 仅在调用方未提供 moduleId 时使用宿主模块。显式传入空字符串、空白、null、数字、布尔或对象时立即拒绝，不发起请求，不静默改换检索范围。
- 回归：MCP 本体/Runtime 16 项、设计模式工具装配 1 项、applicationId 发现契约 1 项通过；MCP 与 bridge 的本地 TypeScript 检查通过。设计模式保留既有工件暂存能力，本次没有增加本体发布或业务执行工具。
- 本次属于 M3-004 入口修复，不代表真实浏览器 Agent 验收完成。草稿管理与评审发布衔接、固定业务问题集及无本体对照仍按原计划继续；业务验收事项统一保留在 ACC-ONTO 清单。

### M3 摘要分页开发记录（2026-09-11）

`summary` 新增可选 offset（默认 0），HTTP、MCP 和浏览器 Runtime 共用同一契约。响应提供 total、returned、hasMore、nextOffset，基于权限过滤后的对象优先、动作随后顺序续读；不提供隐藏元素计数。达到传输预算时按实际返回条数推进，超长单条保留 id/target 并标记 detailsOmitted，避免跳项或无法前进。跨页须保持相同关键词；发布版本或调用者权限发生变化时从第一页重读，当前不提供跨请求快照锁定。

后端上下文与权限 11 项、MCP/Runtime 16 项测试通过，MCP TypeScript 检查通过。本轮尚未重启后端或进行真实 HTTP 分页验收。scope 列表分页及全量解析的容量优化仍未完成，不能据此认定 M3 的全部容量要求已验收。

### DEV-02 首个实现与环境准备（2026-09-11）

- 主租户六账号真实登录已核对，使用 codefan 创建申请/审批两个应用角色并分配给 UserA/UserB；重新登录后主应用 scope 的 D/A/B 正例与 U/M/O 拒绝共 6 项通过。UserD 沿用现有 manager，UserM 仍无管理权，UserO 的本租户应用正向访问仍未验证。资源和角色 ID 见[本体专用环境第 15 节](./test-ontplogy-case.md)。
- 新增只读 publication-preview：复用现有发布校验、漂移及 warning 确认机制，输出内容 hash、分组修订与 blocked/confirmation-required/ready；不保存草稿、不声称语义批准。发布时重新验证，不使用预检结果替代授权或来源检查。
- 发布预检/收尾/上下文/安全 22 项回归通过。当前运行服务未部署新预检接口；候选载体、语义确认依据、stage/approve 状态迁移和真实评审界面继续待开发。接口及复现命令见专用环境第 16 节。

### GEN-B 上下文字段契约修复（2026-09-11）

full 上下文保留可见属性的 required/title/derived/constraints，附上该对象可见属性引用的 valueTypes。隐藏属性的枚举、无关枚举及 inferred 枚举定义不返回。新增 omittedContractSections 明确计算公式、动作参数/前置条件/效果、生命周期转换等仍未提供，Agent 不应据缺失字段推断无约束或完整执行规则。

定向后端回归共 23 项通过（上下文 8、安全 4、发布预检 4、收尾 7），无失败或跳过。未重启部署，真实生成工件和对照收益尚未验收。下一步按[生成价值切片](./ontology-generation-first-slice.md) GEN-C 盘点可复用工件、记录未确认规则并生成最小草稿，不继续优先扩展通用运行治理。

补充：已生成 acceptance/oil-outbound-candidate.ontology.json，两个对象及属性/关系保持 inferred，未知实现以待绑定意图记录，不虚构 API ID；canonical Schema 离线校验通过。新增超长枚举预算测试后上下文 9/9 通过，未部署。

### 2026-09-11 TestOnt01 平台持久化进度

已将原始油料仓库文档提炼为可追踪的需求基线，实际写入 TestOnt01 应用和通用模块；本体 oilOutboundReview v2、2 个页面、3 个接口和 1 个流程已保存草稿，并经真实登录 HTTP 回读核对。需求文件为 `acceptance/testont01-requirements.md`，入库证据为 `acceptance/testont01-project-sync-report.json`，标识及重跑方式见专用测试环境文档。

该进度解决了本地生成结果未进入平台的问题；不改变 M3/M4/M5 未完成项及 M6 待验收状态。继续围绕本体对 Agent 生成准确性、需求一致性及平台组件复用的价值推进，下一步仍需补齐审核办理与结果回写等通用生成能力，并用本测试切片验证。用户已授权测试项目及开发库写入，无需因测试数据写入再次等待授权。

### 2026-09-11 候选发现与 M6 前置讨论约定

- M3 新增开发者候选清单：`GET /app/ontology/candidates/{applicationId}/{moduleId}?offset=0&limit=50`；按候选标识排序，limit 1～200，仅加载当前页内容，只返回候选 ID、类别、状态、修订、hash 和更新时间。候选内容/来源/历史仍通过单条读取；列表不自动采纳或参与生成。
- MCP 新增 `mcp__locode_ontology__candidates`，复用双端 handler 和模块/分页校验，应用范围由服务配置决定。候选评审同步更新 updatedBy/updatedAt。
- 验证：候选服务/真实 H2 持久化/文档写入守卫 4/4；MCP 本体与转换投影 21/21；TypeScript 类型检查通过。本轮代码尚未部署，不能计为真实 HTTP 验收。
- 当前清单仍先从 DAO 读取模块内全部候选摘要，再加载当前页内容；数据库分页及跨请求快照未实现。历史候选迁移、强制发布评审和完整运行闭环继续保留。
- 用户最新约定：连续推进 M3～M5；**进入 M6 时先共同讨论前端技术方案，再开发 M6 界面**。此前 GEN-D 中涉及本体交互界面和编辑器集成的工作也遵循该约定。讨论需明确现有 React 编辑器插件、页面/接口/流程编辑器复用、需求与候选评审展示、生成差异/人工修改及运行验收入口；本轮不预选前端实现。

### 2026-09-11 发布必须绑定有效设计评审

M3 发布入口已统一调用设计评审检查：无评审、仅 staged、根内容变化、分组修订变化均拒绝发布，返回 `ONT-REV-702`。warning 确认 token 不能代替设计批准。已有发布历史继续可读；存量未评审草稿再次发布时必须先 stage/approve，不自动补签、不批量认定 inferred 事实。该约束只作用于本体发布，不改变原有独立页面/API/流程发布入口。

真实 H2 集成发现并修复了修订号在 JSON 入库前后 Long/Integer 类型不同导致有效评审失效的问题；修订比较保留值与分组一致性，不接受字符串数字。已验证真实草稿保存→评审→发布、并发发布版本分配、分组修改后重审、索引失败事务回滚及来源漂移阻断。设计评审单测5/5，三个 H2 集成场景通过；对应三个外部数据库参数化分支未配置，跳过，不计实库验收。文档通用写入守卫1/1通过。代码尚未部署，真实 HTTP 复验待进行。

部署后调用顺序：保存草稿→读取 revisions→stage(expectedRevisions)→人工核对返回 reviewId/contentHash 对应设计→approve(reviewId/contentHash/comment)→publication-preview→publish（如有 warning 携带当前 token）。修改草稿后从 stage 重新开始。M3 候选迁移、M4 办理与回写及 M5 完整执行仍待完成，尚不进入 M6。

### 2026-09-11 M4 状态转换生成接入 Agent 工具

新增 `mcp__locode_ontology__transition_draft`，将现有通用 lifecycle/action→DDE 条件回写生成器接入内嵌 Agent 与外部 MCP 的共享 handler。输入显式指定模块、生命周期、转换、核对后的存储绑定、已加载对象主键表达式及可选候选 ID；生成源是服务端已评审设计，不使用 Agent 自填的模型正文替代它。

生成后再次读取设计评审/修订及所选候选 revision/hash/status，拒绝生成期间观察到的变化；这不是原子快照，后续集成和发布仍须重新核对。返回设计评审 ID/hash、分组修订、候选依据和语义 trace；不保存、不发布、不执行、不自动审批。`runnable=false` 及办理归属、affectedRows、回滚和跨资源恢复阻断项保留。知识交接说明已更新至本体技能 references/context-generation.md。

定向验证：本体 MCP 13/13、转换生成11/11（包括设计/候选变更故障注入及双端工具名称），TypeScript 类型检查通过。未做真实 Agent 联合验收，M4 完整办理图及 M5 执行仍待推进。本轮未启动 M6。
