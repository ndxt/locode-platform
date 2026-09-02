# 参考产品特性分析：采用与不采用

> 状态：方案增补依据
> 分析日期：2026-09-01
> 关联方案：[ontology-enhancement-proposal.md](./ontology-enhancement-proposal.md)、[ontology-development-plan.md](./ontology-development-plan.md)、[ontology-investment-decision-report.md](./ontology-investment-decision-report.md)
> 分析对象：Semantica（semantica-agi/semantica）、allmeta Ontology（中软国际）、Palantir Foundry（2026 形态复核），以及 Cube、dbt Semantic Layer、Stardog、Anzo（RapidMiner Graph Studio）等同类语义层/知识图谱工具
> 结论性质：特性取舍建议；标注"暂缓"的特性只进入 P4 评估，不进入 v1 契约

## 1. 分析目的和判定标准

ontology-enhancement-proposal.md 第 3 节已经对 Palantir Foundry 划定了"借鉴什么、不照搬什么"。本文用同样的方法处理三个新参考对象和同类工具，回答一个问题：**哪些特性应该并入现有本体层方案，哪些应该明确排除。**

判定分级：

| 分级 | 含义 |
| --- | --- |
| 采用 | 并入方案，作为 v1 或既有里程碑的正式内容 |
| 部分采用 | 简化或改造后并入，保留思想、放弃完整形态 |
| 暂缓 | 有价值但不在本期，列入 P4 评估 |
| 不采用 | 明确排除，写入"不做清单"防止范围蔓延 |
| 印证 | 方案已有对应设计，外部产品验证了该判断 |

判定原则与方案第 3 节一致：

- 目标是"面向业务研发工具的最小可执行本体"，不是学术本体论或数据中台；
- 复用 DDE、工作流、MetaObject 作为执行层，本体只做语义、契约和治理；
- 权限在服务端强制执行，AI 通过受控工具使用本体；
- 渐进迁移，不一次性重写存量工件。

## 2. Semantica：上下文图与决策智能

### 2.1 产品概要

Semantica 是一个开源的"Context Graph + Decision Intelligence"框架（Python，MCP server + REST + CLI，前端 Knowledge Explorer 基于 React19 + Sigma.js）。它把企业上下文建成有类型节点和边的可查询图（typed nodes/edges、BFS 遍历、`state_at()` 历史快照），把**决策本身作为一等图节点**（记录决策、追溯因果链、检索相似决策、分析决策影响），并以 W3C PROV-O 为每个事实建立溯源。配套能力包括确定性推理（Rete/Datalog/SPARQL/前向链 + 解释生成器）、SHACL/OWL/SKOS 本体治理、多源数据冲突检测与消解、实体消歧去重、双时间态（valid time vs recorded time）、GraphRAG 分块、多后端图存储（RDF 库 / Neo4j 等 LPG 库 / 向量库）和图分析算法。

它服务的场景是"分析型组织记忆"：把散落的文档、数据、决策变成多 Agent 共享、可追溯、可解释的知识图。这与 locode 的"研发工具语义层"定位不同，但其溯源、决策记录和上下文图思想高度相关。

### 2.2 特性判定表

| 特性 | Semantica 做法 | locode 现状与落点 | 判定 |
| --- | --- | --- | --- |
| 上下文图（Context Graph） | 有类型节点/边的可查询图，BFS 邻域遍历，多 Agent 共享 | 本体定义本身就是类型图；上下文服务已规划 summary/full/neighborhood 三级检索 | 印证 |
| 决策作为一等节点 | record_decision / trace_decision_chain / find_similar_decisions / analyze_decision_impact，CAUSED/INFLUENCED/PRECEDENT_FOR 因果边 | locode 关注的是研发过程决策：对象确认、发布审批、AI 假设采纳。增补轻量"决策记录"：挂在发布审计与评审记录上，结构化记录决策人、理由、备选和依据；不建通用决策图谱 | 部分采用 |
| PROV-O 溯源 | 每个事实链到来源，采用 W3C PROV 词汇 | 方案已有 Provenance（source/confidence/verified/inferred）；保留溯源语义，不引入 PROV-O 词汇表 | 部分采用 |
| 确定性推理 + 解释 | Rete/Datalog/前向链推理，ExplanationGenerator 生成解释路径 | 用校验器 + 影响分析输出可解释诊断（code/path/suggestions），不做通用推理机 | 部分采用（保留"可解释"要求） |
| SHACL/OWL/SKOS 治理 | 标准化约束校验、本体生成、词表 | JSON Schema + 校验器 + aliases 同义词表，能力等价、不引入标准语言栈 | 部分采用（能力等价物已有） |
| 冲突检测与消解 | 五类冲突（值/类型/关系/时间/逻辑）+ 消解策略 + 来源可信度 | Semantica 处理的是**实例数据**多源融合；locode 本体是**定义级**模型。增补定义级冲突检测：同一业务对象重复定义、跨模块命名冲突、属性语义互相矛盾 | 部分采用（仅定义级） |
| 实体消歧/去重/合并 | blocking + 语义相似度聚类合并，保留溯源 | 实例级数据治理不属于本体层职责 | 不采用 |
| 双时间态 bi-temporal | valid time 与 recorded time 分离、时间旅行、Allen 区间代数 | 本体版本 + 发布快照 + 审计时间已覆盖 recorded 维度；业务 valid time 语义过重 | 不采用 |
| GraphRAG 图感知分块 | 按 entity/relation/ontology 分块供向量检索 | 结构化 summary/full 上下文已够用；向量检索列 P4 评估 | 暂缓 |
| 多后端图存储 | RDF: Oxigraph/Blazegraph 等；LPG: Neo4j 等；向量库混合检索 | 方案第 16 节已明确不引入图数据库 | 不采用 |
| 图分析算法 | 中心度、louvain 社区、链路预测、最短路 | 无对应业务场景；影响分析用依赖图遍历即可 | 不采用 |
| 多 Agent 共享上下文 | 图作为 Agno/CrewAI 等多 Agent 的共享记忆 | 上下文服务同时服务内置 Agent、外部 MCP Agent 和编辑器，天然共享 | 印证 |
| MCP + REST + CLI 多协议 | 同一图能力多协议暴露 | 已规划 ontology.* MCP 工具 + REST Controller；CLI 暂无必要 | 印证 |
| Pipeline DSL | 声明式数据处理管道 | DDE 已是编排引擎，不重复建设 | 不采用 |
| Knowledge Explorer 工作台 | Graph/Timeline/Decisions/Registry/EntityResolution/OntologyHub/Lineage 七个工作台 | Ontology Studio 十个视图已覆盖大半；增补"对象时间线"面板（见 §4 Object Timeline） | 部分采用 |

### 2.3 小结

Semantica 对 locode 的价值不在技术栈（其 RDF/图库/推理栈整体不采用），而在三点：**溯源要落到每个语义元素**（已有设计）、**决策要留痕**（增补轻量决策记录）、**定义冲突要能被检测**（增补校验规则）。

## 3. allmeta Ontology：可执行"活"本体

### 3.1 产品概要

allmeta Ontology 是中软国际推出的企业级 AI 本体方案，口号是"可行动的活本体"——让本体成为 AI 可执行的业务知识大脑，而不是静态描述层。核心构成：

- **六大 Builders**：Objects / Actions / Rules / Events / Links / Evaluation 六类建模器；
- **LLM Ontology Generator**：用大模型从企业文档、ERP/MES 系统、数据库表结构自动生成本体，宣称把数十人月的建模压缩到半小时级；
- **CodeGen**：把本体编译为智能体代码，在其 Agentic Operator 运行时上执行；
- **受控执行与审计**：智能体行为可追踪、可回放、可审计，关键节点支持人工介入审批；
- **多模型适配**：Kimi / MiniMax / DeepSeek 等多模型接入。

### 3.2 特性判定表

| 特性 | allmeta 做法 | locode 现状与落点 | 判定 |
| --- | --- | --- | --- |
| 可执行"活"本体 | 本体直接驱动智能体执行业务 | 与方案"最小可执行本体"定位一致；路径不同——locode 通过 Action 绑定现有 DDE/工作流执行，而非新运行时 | 印证（路径不同） |
| 六大 Builders | Objects/Actions/Rules/Events/Links/Evaluation 六个建模器 | 方案概念清单已一一对应：Object/Action/Policy+DataCheckRule（规则）/Event/Link/Computed Property+验收指标（评估）；Studio 按视图组织而不是六个独立子系统 | 印证（概念映射已有） |
| LLM Ontography Generator | 大模型从文档+库表自动生成本体 | 方案 P1 已有规则化候选导入；增补 LLM 辅助生成：基于 tableSummary、字段注释、API 描述和需求文档生成候选对象/属性/动作/状态，全部标注 inferred、附假设与置信度，必须经用户确认 | **采用**（本次核心增补） |
| CodeGen 本体编译为智能体代码 | 本体 → 代码 → Agentic Operator 运行 | locode 不编译代码：本体生成工件草稿（页面/API/流程），Action 绑定已发布实现。编译路径会绕开 DDE/工作流的可测试、可审计能力 | 不采用（保留生成草稿路径） |
| 受控执行与审计 | 可追踪/回放/审计，关键节点人工介入审批 | 与方案 M5 的 preview / confirmation / approval / audit 逐项吻合 | 印证 |
| Evaluation Builder | 独立评估建模器 | 方案以验收指标（第 17 节）+ 观测指标（运维手册）承载，P4 再考虑质量面板 | 部分采用 |
| 多模型适配 | Kimi/MiniMax/DeepSeek | 属于平台 AI 层职责，与本体层无关 | 不采用（范围外） |

### 3.3 小结

allmeta 最重要的启示是**本体建设成本决定成败**：如果不能把"从存量资产到可用本体"的成本压到极低，业务方不会采用。其 LLM 自动生成思路与 locode 的候选导入互补——规则导入保证结构准确（主键、关系列、API 契约来自事实源），LLM 生成补齐语义（业务名称、同义词、动作含义、状态识别），两者都标记 inferred 并要求确认。其 CodeGen 编译路径明确不采用：locode 的执行资产（DDE、工作流）已经存在且可测试，本体应该绑定而不是替代它们。

## 4. Palantir Foundry 2026：本体从建模层走向对象运行系统

### 4.1 2026 年关键变化

对 palantir.com/platforms/foundry、官方公告页（2026-08）和第三方分析复核后，Foundry 在 2026 年的主线是**把 Ontology 从"本体建模能力"推进为"对象运行系统"**，且消费者从人转向 AI 智能体：

| 时间 | 变化 | 内容 |
| --- | --- | --- |
| 2026 上半年 | MMDP 底座分层 | 明确 Multimodal Data Plane（开放数据/计算/模型接入）在 Ontology 之下；本体是"对象组织与运行中枢"，不是数据层 |
| 2026 上半年 | Interfaces / Object Views | Interfaces 强化为正式本体类型（多态/共形建模）；Object Views 把对象变成用户工作面中心（信息、关联、指标、历史、工作流入口） |
| 2026-01 | Ontology MCP | 本体资源、对象工具、动作能力转为 MCP tools 暴露给外部 Agent；agent binding、agent API name、统一认证收口 |
| 2026-05 | 全局分支 | functions repo / action rule / ontology 状态纳入分支与路由 |
| 2026-07/08 | Automate | 事件驱动编排：对象集条件（added/modified/removed/all matching）+ 时间计划 + live/scheduled 评估 → Foundry actions / AIP Logic / 通知；支持顺序/并行、重试、回退动作 |
| 2026-08 | Object Timeline | 对象级动作可观测性：每次编辑的归属（agent/人工）、token 用量、运行时、等待时间、agentic coverage、变更成本 |
| 2026-08 | SuperRepo（beta） | TypeScript 声明本体（ontology-as-code）+ 本地嵌入式本体预览 + 本地生成 SDK + 编译为签名产品部署 |
| 2026-08 | AIP Evolve（beta） | 多 AI FDE agent 舰队协同优化 AI 系统（目标、验证策略、约束、提案、agent 图、全局分支评审） |
| 2026-08 | 其他 | Workshop SQL 查询变量 GA（AIP 生成受限 Ontology SQL）；Workflow Lineage 按失败率着色；函数内媒体处理 |

### 4.2 特性判定表

| 特性 | Foundry 2026 做法 | locode 现状与落点 | 判定 |
| --- | --- | --- | --- |
| 本体运行系统化 | Ontology 成为平台中枢：下接数据/逻辑/流程/治理，上承应用/自动化/Agent | 方案的"本体运行时门面（查询 + 动作）"同向；locode 不重排平台架构，本体作为语义与门面层叠加在现有工件之上 | 印证 |
| MMDP 数据底座分层 | 开放数据/计算在本体之下，本体不接原始数据 | locode 的数据服务/数据库就是底座；本体绑定来源、不复制数据 | 印证 |
| Interfaces 正式类型 | 多态、共形建模 | 方案已有 Interface 概念，第一阶段保持"可复用 JSON schema + 校验模板"的简化形态 | 采用（已有，保持简化） |
| Object Views 对象工作面 | 对象成为用户工作中心：信息、关联对象、指标、历史、分析、工作流入口 | 方案 §8.4 详情页投影已覆盖大半；增补对象时间线面板 | 部分采用（增补时间线） |
| Ontology MCP + agent binding | 本体能力 MCP 工具化，agent 绑定与 API 命名纳入对象能力体系 | 方案 M3 的 ontology.* 工具与 Action 的 discoverable/executable 标记即 locode 版 agent binding | 印证（2026 趋势验证） |
| **Object Timeline** | 对象上动作的可观测性：归属、token、运行时、等待、覆盖度 | 增补：对象时间线 = 本体审计 + 流程实例 + 操作日志按对象键聚合；token 统计属 AI 层可后置 | **采用**（本次核心增补，轻量版） |
| Automate 事件驱动自动化 | 对象集条件/时间计划 → 动作/通知，含重试与回退 | locode 有定时任务代理和工作流引擎；本体侧先定义 Event 概念与动作效果中的事件声明，"条件触发动作"列 P4 评估，复用现有调度能力 | 暂缓（P4 评估） |
| Pilot / Branching / Promoted / guided deployment | 本体作为发布资产进入分支、试运行、推广治理链 | 方案已有 draft→validated→staged→approved→published + feature flag + 回滚；全局分支设施不建 | 部分采用（生命周期已有，不建分支设施） |
| SuperRepo ontology-as-code | TS 声明本体、本地预览、生成 SDK、签名部署 | 方案 P4 已列"导入导出、Git 评审"；本体 JSON 文件化 + Git 评审采纳，monorepo 工具链不建 | 部分采用（文件化评审） |
| NL → 受约束 SQL（Workshop SQL 变量） | AIP 生成受限 Ontology SQL，绑定对象集与参数 | 对应方案的"NL → 对象查询门面/查询动作参数化"，明确不开放 raw SQL；Foundry 的做法验证了"受限查询面"方向 | 印证 |
| Workflow Lineage 健康视图 | 依赖图按失败率着色 | 方案已有依赖图 + 漂移诊断；运行健康度统计列 P4 观测指标 | 暂缓 |
| AIP Evolve 多 Agent 优化舰队 | Agent 舰队自动优化 AI 系统并走分支评审 | 无对应需求，且风险面大 | 不采用 |
| 媒体/多模态函数 | 函数读取、上传、变换媒体 | 文件模块已有基础；非本体层范畴 | 暂缓 |

### 4.3 小结

Foundry 2026 对方案的最大验证是三句话：**本体要可执行（不只是描述）**、**本体要暴露给 Agent（不只是人）**、**对象要有可观测性（不只是定义）**。前两点方案已有完整设计；第三点是本次增补（对象时间线）。其治理链（Pilot/Branching）印证了"本体是发布资产"的版本化设计，但 locode 用 feature flag + Git 评审即可达到同等治理目标，不需要分支基础设施。

## 5. 同类工具扫描：语义层赛道的共性

2026 年语义层/知识图谱赛道出现明显收敛，四个代表产品的关键特性：

| 产品 | 定位 | 关键特性 | 对 locode 的意义 |
| --- | --- | --- | --- |
| [Cube](https://cube.dev/) | "基于语义层的 Agent 化分析平台"（agentic analytics platform） | 数据建模、安全上下文、缓存、API 统一放在 LLM **上游**；自然语言经语义层落到仓库，Agent 不直接碰 SQL | 与方案"上下文服务 + 查询门面"设计完全同构；印证"语义/权限/缓存必须在模型上游"的架构判断 |
| [dbt Semantic Layer / MetricFlow](https://docs.getdbt.com/docs/build/build-metrics-intro) | Git 治理的一致指标层 | 指标即代码、集中定义、动态 SQL 生成、多消费端一致 | 印证 Metric/Computed Property 统一定义的必要性；指标定义文件化 + 版本化可借鉴（P4） |
| [Stardog](https://www.stardog.com/features/) | 知识图谱驱动的语义层 | 虚拟图（不搬数据直接查关系库）、SHACL 声明式校验、KG+LLM 融合 | 印证"绑定来源、虚拟查询、不复制数据"的虚拟化原则；SHACL 对应方案的声明式校验器（JSON 形态） |
| [Anzo / RapidMiner Graph Studio](https://www.siemens.com/en-us/products/rapidminer/graph-studio/) | 企业知识图谱"开放覆盖层"（open overlay） | 在不动存量系统的前提下组装知识图谱；从数据源自动生成本体 | 印证渐进迁移策略（annotated → governed 分级）与候选自动生成的价值 |

**赛道共性结论**：无论偏 BI（Cube/dbt）还是偏图谱（Stardog/Anzo），2026 年都在做同一件事——在数据/逻辑与 AI 之间放一个受治理的语义层，让 Agent 通过语义层而不是原始数据访问行动。locode 方案的方向与行业一致；差异化在于 locode 的本体同时驱动**生成**（API/页面/流程草稿）与**执行**（受控动作），这在上述产品中只有 Foundry 做到了后者。

## 6. 汇总：对 locode 本体方案的增补清单

### 6.1 增补到方案的能力（5 项）

| # | 增补项 | 来源 | 落点 | 方案变化 |
| --- | --- | --- | --- | --- |
| 1 | LLM 辅助候选生成 | allmeta LLM Ontology Generator、Anzo 自动本体生成 | P1 候选导入 + §15 推断规则 | 规则导入之上叠加 LLM 语义生成，全部 inferred + 假设清单 + 用户确认 |
| 2 | 对象时间线 | Foundry Object Timeline、Semantica Timeline 工作台 | P3 运行时 + Studio 运行探索 | 按对象键聚合本体审计、流程实例、操作日志；轻量版不做 token 统计 |
| 3 | 决策记录 | Semantica Decision Intelligence | 发布/审批/确认流程 | 结构化记录决策人、理由、备选、依据；挂在审计与评审上，不建图节点 |
| 4 | 定义级冲突检测 | Semantica 冲突检测（降维到定义级） | M2 校验器 | 重复对象、跨模块命名冲突、属性语义矛盾的校验规则 |
| 5 | 事件驱动自动化评估 | Foundry Automate | P4 | 以对象状态/事件/时间条件触发受控动作，复用定时任务代理与工作流，不新建执行引擎 |

### 6.2 印证既有设计的判断

- **虚拟化覆盖层**（Anzo/Stardog 虚拟图）：本体绑定来源、不复制数据——方案 §3/§16 已定；
- **语义层在 LLM 上游**（Cube）：上下文服务承担语义、权限、缓存、裁剪——方案 §10.2/§12.3 已设计；
- **指标统一定义**（dbt）：Metric/Computed Property 集中定义多端复用——方案 §6.1 已有；
- **本体 MCP 化 + agent binding**（Foundry 2026-01）：ontology.* 工具 + discoverable/executable 标记——方案 §10.4/M3 已规划；
- **受控执行与人工介入**（allmeta/Foundry Automate 治理）：preview/confirmation/approval/audit——方案 §11/M5 已规划；
- **本体是发布资产**（Foundry Pilot/Branching）：版本化 + feature flag + 回滚——方案 §9/运维计划已有。

### 6.3 明确不采用的特性（不做清单）

| 类别 | 排除项 | 原因 |
| --- | --- | --- |
| 技术栈 | 图数据库、RDF/OWL/SHACL/SPARQL、通用推理机 | 团队与运维成本高，不能复用现有执行器；方案 §16 已定 |
| 数据治理 | 实例级实体消歧/去重/合并、实例数据冲突消解、bi-temporal | 本体是定义级模型，实例数据治理不是本体层职责 |
| 检索 | GraphRAG、向量混合检索 | 结构化上下文已够用，P4 视试点效果再评估 |
| 执行 | CodeGen 编译型本体运行时（allmeta）、独立 Agent 运行时 | 绕开 DDE/工作流的可测试可审计能力；绑定优于编译 |
| 治理设施 | 全局分支/Branching 基础设施（Foundry）、monorepo 工具链（SuperRepo） | feature flag + Git 评审达到同等治理目标 |
| 高阶智能 | AIP Evolve 式多 Agent 自动优化、图分析算法（中心度/社区/链路预测） | 无业务场景，风险面大 |

## 7. 资料来源

- Semantica：https://github.com/semantica-agi/semantica
- allmeta Ontology（中软国际）：https://www.chinasofti.com/pages/solution/21
- Palantir Foundry：https://www.palantir.com/platforms/foundry/
- Foundry 2026-08 公告（Automate in AI FDE、Object Timeline、SuperRepo、AIP Evolve、SQL query variables、Workflow Lineage 等）：https://www.palantir.com/docs/foundry/announcements/2026-08/
- Foundry Ontology 概览：https://www.palantir.com/docs/foundry/ontology/overview/
- 《2026年，Palantir正在重写本体》（渊亭防务，腾讯新闻，2026-07-22）：https://view.inews.qq.com/a/20260722A0D6TL00
- Cube：https://cube.dev/ 、https://cube.dev/use-cases/llm-and-ai-semantic-layer
- dbt Semantic Layer / MetricFlow：https://docs.getdbt.com/docs/build/build-metrics-intro
- Stardog：https://www.stardog.com/features/
- Anzo / RapidMiner Graph Studio：https://www.siemens.com/en-us/products/rapidminer/graph-studio/
- Atlan《9 Best Semantic Layer Tools for BI and AI Agents in 2026》：https://atlan.com/know/best-semantic-layer-tools/
