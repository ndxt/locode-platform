# Locode 业务本体层建设方案

> 状态：方案建议
> 目标：在现有表结构元数据、页面、DDE API 和工作流之上增加一层可执行的业务语义模型，让平台内置 AI 和外部 Agent 能够基于业务对象、关系、动作、状态和权限生成更符合预期的 API、页面及工作流。
> 依据：[architecture.md](../platform/architecture.md)、Palantir-Foundry.md、document/mcp 相关设计，以及 locode-platform-core 中的资源、DDE、页面和工作流实现。
> 2026-09 增补：[reference-features-analysis.md](./reference-features-analysis.md)（Semantica、allmeta Ontology、Foundry 2026 及同类语义层工具的特性取舍分析）。
> 2026-09 增补（FDE 实践侧）：对照《前沿部署工程16：本体论理论深度阐述》（FDE 企业落地系列报告）补充语义映射层定位、对象设计取舍、关系时效、属性原始/派生标注、复合动作事务边界、函数版本治理和数据质量前置等细则。
> 2026-09-08 增补：新增逆向建模方向（库表 → 本体，参照阿里云 PolarDB ONTOLOGY，见 §3.3 与 §15）；本体草稿定义改存 `F_APPLICATION_DOCUMENT` 设计文档表（见 §9.1）。

## 1. 结论先行

建议 Locode 引入“业务本体（Business Ontology）”或“业务语义模型（Business Semantic Model）”概念，但不把它做成现有表结构的改名，也不直接复制 Palantir Foundry 的产品形态。

建议采用下面的分层：

~~~text
业务本体层：业务对象、业务关系、业务动作、生命周期、指标、策略
       ↓ 映射与约束
实现工件层：MetaTable / MetaColumn、DDE API、FlowInfo、PageDefine
       ↓ 执行
运行资源层：数据库、Redis、ES、HTTP、流程实例、页面运行时
~~~

核心判断如下：

1. **表结构元数据回答“数据存在哪里、字段是什么”**；本体回答“它代表什么业务对象、对象之间有什么业务关系、能对它做什么”。
2. **DDE API 和工作流不是被本体替代的对象**，而是本体动作和生命周期的执行实现。
3. **页面不是本体的一部分，但应成为本体投影**：对象列表、详情、编辑表单、动作按钮、待办视图都由对象和动作语义驱动。
4. AI 不应直接根据自然语言拼接 SQL 或写入生产数据，而应遵循“本体上下文 → 生成草稿 → 定义级校验 → 差异与影响分析 → 人工确认 → 发布/执行”的闭环。
5. 第一阶段不需要引入 RDF/OWL 或图数据库。建议使用版本化 JSON 作为定义载体，用关系表建立索引，复用现有服务和权限体系。

最终希望形成的链路是：

~~~text
正向（业务研发）：
  需求描述
    → 业务本体草案（对象/关系/动作/状态/策略）
    → 生成或调整表、API、页面、流程
    → 跨工件校验与影响分析
    → 暂存、评审、发布
    → 运行时查询对象或执行动作
    → 运行日志、人工决策和结果反馈回到本体治理

逆向（数据中台/数据治理，2026-09-08 增补）：
  存量数据库表结构（+ 业务背景说明）
    → 逆向建模向导（快速建模规则映射 / LLM 建模语义补齐）
    → 候选预览与精炼 → 编译检查 → 确认入本体草稿
    → 与正向链路汇合（校验、发布、治理）
    → 库表结构变更 → 漂移检测 → 增量更新本体草稿
~~~

两个方向共享同一份本体定义、校验器、版本与权限体系。逆向方向服务数据中台和数据治理类业务：存量系统的库表是事实源，本体通过逆向建模建立语义层，再向 API/页面/流程投影或直接向 Agent 提供业务上下文。参照对象见 §3.3。

## 2. 为什么现有元数据还不够

当前平台已经具备良好的结构化基础：

| 领域 | 现有事实源 | 已有能力 |
| --- | --- | --- |
| 数据与表结构 | TableStruct、MetaTable、MetaColumn、MetaRelation | 表设计、字段约束、关系、SQL 预览、发布、元数据同步 |
| 业务 API | OptApiDraft、OptApiInfo 的 dataOptDescJson、extProps、schemaProps | DDE 图编排、参数/返回描述、动态路由、事务、日志、定时和运行 |
| 工作流 | FlowInfo、NodeInfo、FlowTransition、FlowInstance | 流程版本、任务分配、路由、提交、待办、实例和节点运行态 |
| 页面 | PageDraft、PageDefine 与前端 PageSchema | 草稿/发布、页面渲染、组件动作、数据源和编辑器 |
| AI/MCP | DDE 工具描述、locode-mcp、locode-bridge、编辑器上下文 | 工件读取、校验、暂存、提交、API 工具发现和 Agent 调用 |

但这些事实源之间缺少一个共同的业务语义坐标系：

- 表的中文名称和字段注释不能可靠表达“客户”“订单”“审批申请”等稳定业务对象；
- 同一个业务对象可能跨多个表、视图、API 和外部系统，当前没有统一身份、主键和别名；
- MetaRelation 主要表达数据库关系，不能完整表达“订单由客户发起”“申请由某角色审批”等业务关系；
- DDE API 的名称和 URL 不能直接说明它是“提交订单”“取消订单”还是“查询订单风险”；
- 工作流的节点、状态和动作与表中的状态字段、页面按钮没有统一关联；
- 页面、API 和流程通常需要人工理解需求后分别设计，AI 无法得到一个紧凑且可验证的业务上下文；
- 权限分散在租户/应用授权、角色公式、数据范围、字段脱敏、流程任务分配和控制器断言中，无法作为动作级策略统一呈现；
- 目前已经存在 Java 实现、前端 TS 契约、技能库文档和示例四类知识，缺少后端真相源与自动对账。

因此，本体层的价值不在于多保存一份名称，而在于建立跨工件的**语义图、动作契约和治理边界**。

## 3. 借鉴 Foundry，哪些应采用，哪些不应照搬

Palantir-Foundry.md 适合作为思想来源，不应视为 Locode 的实现规格。建议借鉴以下抽象：

- 用业务对象和关系组织数据，而不要求业务人员理解物理表；
- 把动作、校验、前置条件和副作用作为可发现的业务能力；
- 让数据访问权限随对象关系和动作上下文传播；
- 以“数据 → 决策 → 行动 → 结果”的闭环服务运营，而不止生成静态页面；
- 用图形化建模和代码化定义两种方式服务不同角色；
- AI 通过受控工具使用本体，不直接获得任意数据库写权限。

不建议当前阶段照搬以下做法：

- 不把本体等同于完整的通用本体论语言、推理机或知识图谱；
- 不先建设独立图数据库，再寻找业务场景；
- 不复制 Foundry 的连接器、对象存储、专有 SDK 或产品级权限系统；
- 不将所有业务逻辑搬到本体 JSON 中，DDE 和工作流仍然是可测试、可审计的执行实现；
- 不把 AI 生成结果直接发布为生产动作；
- 不以 AI 推断替代用户对关键业务定义的确认。

本方案的目标是“**面向业务研发工具的最小可执行本体**”，而不是建立学术意义上覆盖所有知识的本体论。

### 3.1 对官方资料的核对

本方案已参考 Palantir 官方公开文档，而不只依赖 Palantir-Foundry.md 中的二手整理。官方 Ontology 概览（
https://www.palantir.com/docs/foundry/ontology/overview/ ）明确使用了以下边界：

- Ontology 是组织的 operational layer，位于已集成的数据集、虚拟表和模型之上，并连接到现实世界对应物；
- 语义元素包括 objects、properties、links；
- 运营/动力元素包括 action types、functions 和 dynamic security；
- 接口（interfaces）描述对象类型的形状及其能力，可支持具有共同形状的对象类型复用；
- 本体被用于 Object Views、Object Explorer、Quiver、Workshop 等面向用户的分析和运营应用。

官方 Action Types 文档还明确指出：Action 是一次可以同时改变一个或多个对象的属性和链接的事务，包含参数、校验和提交后的副作用；官方 Functions 文档则把 Function 描述为在服务端隔离环境中执行的业务逻辑，可读取对象和链接，也可以作为 function-backed action 的实现参与本体编辑。

官方权限文档还区分了“能看到对象类型定义”和“能看到对象实例数据”：前者是模型资源权限，后者还需要底层数据源权限或对象/属性安全策略；执行 Action 通常同时需要动作定义和该动作所修改的所有本体资源的编辑权限。Locode 不会照搬 Compass 的项目权限，但应保留这种“模型资源权限、实例数据权限、动作写权限分层”的设计。

相关公开资料：

- [Ontology building overview](https://www.palantir.com/docs/foundry/ontology/overview/)
- [Core concepts](https://www.palantir.com/docs/foundry/ontology/core-concepts/)
- [Object types and link types](https://www.palantir.com/docs/foundry/object-link-types/object-types-overview/)
- [Action types](https://www.palantir.com/docs/foundry/action-types/overview/)
- [Functions](https://www.palantir.com/docs/foundry/functions/overview/)
- [Ontology-aware applications](https://www.palantir.com/docs/foundry/ontology/applications/)
- [Ontology permissions](https://www.palantir.com/docs/foundry/object-permissioning/ontology-permissions/)

这些公开定义强化了本方案的三个取舍：

1. 不能只把本体做成字段目录，必须有动作、函数和安全边界；
2. 本体应连接既有数字资产，而不是复制一份脱离来源的数据；
3. 本体要能向页面、API、流程和 Agent 投影，成为应用构建的共同语义层。

官方页面描述的是 Palantir 产品能力，不代表其内部 JSON、权限或运行时实现细节，也不应被当作 Locode 的兼容性要求。Locode 只借鉴公开的概念边界，并采用现有 DDE、工作流和权限实现作为自己的执行基础。

### 3.2 新参考对象的采用与不采用（2026-09 增补）

2026-09 复核了三个新参考对象：开源框架 Semantica、中软国际 allmeta Ontology、Palantir Foundry 2026 年新形态，并扫描了 Cube、dbt Semantic Layer、Stardog、Anzo 等同类语义层工具。逐条判定见 [reference-features-analysis.md](./reference-features-analysis.md)，结论摘要如下。

**Semantica（上下文图 + 决策智能）应采用：**

- 溯源落到每个语义元素（方案已有 Provenance，坚持执行）；
- 决策留痕：对象确认、发布审批、AI 假设采纳等关键决策结构化记录决策人、理由、备选和依据（增补，轻量挂在审计与评审上）；
- 定义级冲突检测：同一业务对象重复定义、跨模块命名冲突、属性语义矛盾的校验规则（增补）。

**Semantica 不应照搬：**

- RDF/OWL/SHACL 标准语言栈、图数据库、通用推理机、图分析算法；
- 实例级实体消歧/去重/合并、实例数据冲突消解、双时间态——这些服务于"多源数据融合"场景，Locode 本体是定义级模型；
- GraphRAG 向量分块暂缓（结构化上下文已够用，P4 视试点效果评估）。

**allmeta Ontology（可执行“活”本体）应采用：**

- 六大 Builders 的概念覆盖（Objects/Actions/Rules/Events/Links/Evaluation）与方案概念清单一一对应，印证概念完整性；
- LLM 辅助本体生成：在规则化候选导入之上，用大模型基于表摘要、字段注释、API 描述和需求文档生成候选语义，全部标注 inferred、附假设与置信度、必须经用户确认（本次核心增补）；
- 受控执行与审计（可追踪、可回放、关键节点人工介入）与方案 M5 设计吻合。

**allmeta 不应照搬：**

- CodeGen 把本体编译为智能体代码的路径——会绕开 DDE 和工作流的可测试、可审计能力；Locode 坚持“本体生成工件草稿 + Action 绑定已有实现”；
- 多模型适配属平台 AI 层职责，不进本体层。

**Foundry 2026（对象运行系统）应采用：**

- “本体可执行、暴露给 Agent、对象可观测”三个方向均与方案一致；
- Object Timeline 对象时间线：按对象键聚合本体审计、流程实例和操作日志，支撑详情页时间线面板与运行探索（本次核心增补，轻量版不做 token 统计）；
- 事件驱动自动化（对象状态/事件/时间条件触发受控动作）列 P4 评估，复用定时任务代理与工作流，不新建执行引擎；
- ontology-as-code 的文件化 + Git 评审（P4 已列），不建 monorepo 工具链。

**Foundry 2026 不应照搬：**

- 全局分支/Branching 治理基础设施——feature flag + 版本回滚达到同等目标；
- SuperRepo、AIP Evolve 多 Agent 优化舰队、媒体多模态函数——无对应需求或属其他层职责。

**同类工具的印证：**

- Cube 把语义、安全上下文、缓存、API 放在 LLM 上游——与上下文服务 + 查询门面设计同构；
- dbt Semantic Layer 指标即代码——印证 Metric/Computed Property 统一定义；
- Stardog 虚拟图“不搬数据”——印证本体绑定来源、虚拟查询、不复制数据；
- Anzo “开放覆盖层”——印证 annotated → governed 渐进迁移。
- 2026 年赛道共识是在数据与 AI 之间放一个受治理的语义层，让 Agent 经语义层而非原始数据访问行动；Locode 的差异化在于本体同时驱动**生成**（API/页面/流程草稿）与**执行**（受控动作）。

### 3.3 阿里云 PolarDB ONTOLOGY 的采用与不采用（2026-09-08 增补）

逐条判定见 [reference-features-analysis.md](./reference-features-analysis.md) §5，结论摘要如下。

**应采用：**

- **逆向建模作为一等产品入口**：PolarDB 把"从数据库 Schema 生成本体定义"做成数据管理的核心功能，提供快速建模（每表一对象直接映射）和 LLM 建模（大模型分析 Schema 生成类型定义）两种方式。Locode 增补逆向建模向导：范围选择（模块/表清单、业务背景引用需求文档、排除表）→ 候选预览与精炼 → 编译检查 → 确认入草稿；快速建模由 §15 规则化推断承载，LLM 建模由 LLM 辅助候选生成（§15 规则 10）升级为向导式交互承载；
- **宽表实体提取**：对宽表按字段语义拆分出独立对象类型，对应"对象不是表"（§6.2）的拆表语义，是纯规则导入做不到的，由 LLM 建模承担；
- **编译检查 + 自动修复**：类型名唯一性、id 属性、LinkType 引用有效性等检查项与 Locode 校验器诊断格式（code/path/suggestions）天然对应；增补"可自动修复"诊断分类和一键修复；
- **结构变更检测的逆向入口**：漂移检测（§9.3）不只输出诊断，还支持按库表差异生成增量更新本体草稿。

**不应照搬：**

- **数据同步与实例管理**：PolarDB 把源库实例数据 merge/UPSERT 进图数据库并提供实例 CRUD。Locode 本体是定义级模型，实例留在业务库，经对象查询门面和受控动作访问，不建图库、不搬实例数据；
- 图数据库后端与图谱多跳遍历的运行时形态——Studio 画布 + 邻域上下文查询已覆盖等价体验。

## 4. 设计目标与非目标

### 4.1 设计目标

1. **语义稳定**：业务对象 ID、属性语义和关系名称独立于物理表名。
2. **可执行**：每个可写动作都有实现、权限、前置条件、影响范围、幂等和审计定义。
3. **可追溯**：每个语义元素都能追溯到底层表/列、API、流程、页面和版本。
4. **可验证**：定义可以在不执行副作用的情况下进行结构、引用、权限和运行契约校验。
5. **可投影**：同一模型可以生成页面结构、API 输入输出、工作流骨架和 Agent 工具描述。
6. **安全默认**：权限由服务端强制执行，提示词不能越权；高风险动作默认需要人工确认。
7. **渐进迁移**：现有应用和工件可以继续运行，先导入和标注，再逐步绑定和治理。**本体层是可选增强层，不是研发前置依赖**（2026-09-08 明确）：没有本体定义的应用/模块可以完全按现有方式（表结构 → 页面/API/流程）研发、发布和运行，本体只在其被定义并发布后才参与生成增强、跨工件校验和受控动作；关闭本体 feature flag 后全平台回到原有工件路径。
8. **AI 友好**：支持按意图、对象、动作和邻域检索摘要，而不是把整库表结构塞进上下文。

### 4.2 非目标

- 不替换 MetaTable 的物理元数据职责；
- 不替换 DDE 的图执行器或工作流引擎；
- 不强制所有旧页面、旧 API、旧流程立即改造成本体定义；
- 不允许本体定义内嵌任意未经审计的 SQL、脚本或模型调用；
- 不承诺第一阶段自动推断出完整、无歧义的业务语义；
- 不把本体实例复制成另一份长期事实数据库。

## 5. 总体架构

~~~mermaid
flowchart TB
  User[业务人员 / 开发者 / Agent]

  subgraph Semantic[业务语义层]
    Ontology[Ontology Definition\n对象·属性·关系·动作·状态·策略]
    Context[语义上下文服务\nsummary/full/邻域/影响分析]
    Policy[统一策略投影\n对象·字段·行·动作·租户]
  end

  subgraph Mapping[语义映射层]
    Binding[来源绑定与候选导入\n字段映射·实体消歧·漂移检测]
  end

  subgraph Artifacts[现有设计工件]
    Meta[MetaTable / MetaColumn / MetaRelation]
    DDE[OptApiDraft / OptApiInfo\nDDE 图与请求返回契约]
    Flow[FlowInfo / NodeInfo / FlowTransition]
    Page[PageDraft / PageDefine / PageSchema]
  end

  subgraph Runtime[运行时]
    Query[对象查询与投影]
    Action[动作门面\n校验·授权·事务·审计]
    Existing[现有 DDE / Workflow / MetaObject / Engine]
  end

  subgraph AI[AI 与协作]
    MCP[MCP / Agent Tools]
    Studio[Ontology Studio\n图形化、属性、动作、诊断]
    Review[差异、影响、审批、发布]
  end

  User --> Studio
  User --> MCP
  Studio --> Ontology
  MCP --> Context
  Context --> Ontology
  Meta --> Binding
  DDE --> Binding
  Flow --> Binding
  Page --> Binding
  Binding --> Ontology
  Ontology --> Meta
  Ontology --> DDE
  Ontology --> Flow
  Ontology --> Page
  Policy --> Query
  Policy --> Action
  Query --> Existing
  Action --> Existing
  Existing --> Meta
  Existing --> DDE
  Existing --> Flow
  Existing --> Page
  Review --> Ontology
  Review --> Artifacts
~~~

其中：

- **本体定义**是跨工件的业务语义真相；
- **工件定义**是实现真相，仍由各自领域负责编辑和发布；
- **本体运行时**提供对象查询、动作预览和动作执行门面；
- **上下文服务**向前端和 AI 提供经过权限过滤、按粒度裁剪的语义信息；
- **Ontology Studio** 是编辑器插件，不把本体逻辑塞入现有页面或 Gateway 插件；
- **策略投影**汇总现有授权机制，但不绕过现有检查。
- **语义映射层**是连接工件与本体的实际执行体，负责绑定、候选导入、映射调试和漂移检测，而不是本体的附属物：企业本体落地实践表明，中等复杂度项目中该层的开发与调试工作量通常占整体的五到六成，高于对象/关系/动作的语义设计本身。独立列出这一层的意义在于：工作量评估向它倾斜，出现数据不一致时能精确定位是映射缺陷还是语义设计缺陷，两者的修复路径和责任人完全不同。

## 6. Locode 本体的核心概念

### 6.1 概念清单

| 本体概念 | 语义 | 与现有模型的关系 |
| --- | --- | --- |
| Ontology | 一个租户/应用/模块范围内的业务语义模型及其版本 | 新增聚合根，关联应用和模块 |
| Domain | 业务边界，如客户、订单、售后 | 可先作为 tags 和命名空间，后续再实体化 |
| Object Type | 业务对象类型，如 Customer、Order、ApprovalRequest | 映射一个或多个 MetaTable、视图或 API |
| Object Property | 对象的业务属性，如金额、状态、风险等级 | 映射 MetaColumn、DDE 输出或计算表达式 |
| Value Type | 可复用值类型，如 Money、Address、OrderStatus | 复用字段类型、字典、格式和校验 |
| Link Type | 对象间有方向的业务关系，如“客户下单” | 可由 MetaRelation、外键、DDE 查询或流程关联实现 |
| Computed Property / Metric | 从对象、关系或事件计算的属性/指标 | 可由表达式、DDE 查询或物化任务实现 |
| Function | 可复用的服务端业务逻辑，可纯读、计算或在 Action 内参与变更 | 映射 DDE 查询/逻辑节点、指标计算和受控后端函数；不能绕过 Action 门面独立写入 |
| Action Type | 对对象执行的业务命令或查询能力 | 绑定 DDE API、MetaObject 操作、工作流或外部 API |
| Interface | 多个对象共同遵守的属性/能力契约 | 第一阶段作为可复用 JSON schema 和校验模板，后续再支持对象多态 |
| Lifecycle | 对象状态、合法转换和转换动作 | 关联状态字段、流程定义和动作 |
| Event | 对象发生的业务事件，如 OrderSubmitted | 可由 DDE、流程事件、消息或审计日志产生 |
| Policy | 对象、属性、行和动作的访问/执行策略 | 汇总现有租户、应用、RoleFormula、OptDataScope、RolePower 和脱敏设置 |
| Projection | 本体向页面、API、流程、MCP 工具的投影 | 关联 PageDefine、OptApiInfo、FlowInfo 和工具描述 |
| Provenance | 语义元素的来源、置信度和验证状态 | 记录表列、API、流程、用户确认和推断过程 |
| Decision Record | 关键业务与研发决策的结构化记录：决策人、理由、备选、依据 | 先挂在发布审计与评审记录上（对应 OperationLog、审批意见），不建独立图节点 |
| Object Timeline | 对象实例的动作与变更时间线 | 聚合本体审计、流程实例和操作日志，按对象键查询；Studio 运行探索与详情页时间线面板 |

### 6.2 对象不是表

对象类型和物理表的关系应允许以下情况：

1. 一个对象对应一张表：最简单的 CRUD 场景；
2. 一个对象由多张表或视图组成：例如客户基本信息、联系人和画像；
3. 一个对象由外部 API 提供：例如物流轨迹或第三方客户；
4. 一张表包含多个业务对象：例如通用字典表或多态业务表；
5. 一个对象的部分属性来自计算或聚合：例如订单风险等级、客户近 30 日交易额。

对象必须有稳定的业务主键和可读名称。物理表名、列名和数据服务 ID 只作为来源绑定，不作为 AI 唯一语义依据。

对象类型设计还应在建模早期明确三个取舍：

1. **继承与拆分粒度**：子类型仅在关系、动作或生命周期差异足够大时才拆分（如企业客户走信用审批链、个人客户走简化流程）；仅仅是几个字段不同（如多一个统一社会信用代码）时用同一对象类型加可选属性，避免堆积大量“仅对部分实例生效”的属性和动作；
2. **代理键优先**：对象主标识优先使用系统生成的代理键，而非可能变化或跨来源格式不一致的业务自然键（手机号、证件号）；自然键作为别名和实体匹配依据，保证“同一个客户”在本体层始终对应同一个对象实例；
3. **实例规模预估**：建模时记录预期实例数量级，百万级对象（全量历史订单）与千级对象（产线设备）在索引、查询性能和邻域深度上的设计要求完全不同，应作为 Schema 元数据保留。

### 6.3 属性和值类型

属性至少应描述：

- id、显示名、业务定义和同义词；
- 类型、格式、单位、精度、是否可空、是否可修改；
- 是否为业务主键、标题字段、状态字段或敏感字段；
- 原始/派生标注：原始属性由来源映射驱动更新，派生属性由函数或表达式计算；二者必须显式区分，因为排查“值不对”时前者查映射层同步逻辑、后者查函数逻辑，路径完全不同；
- 历史追踪需求：需要审计或回溯分析的属性（信用等级、价格）标记为可追溯属性，保留历史轨迹而非覆盖式更新；
- 来源映射或计算表达式；
- 字典/枚举、校验规则、默认值和展示建议；
- 读权限、写权限和脱敏规则；
- 来源版本、更新时间和置信度。

建议在本体层使用稳定的规范类型集合，例如 string、integer、decimal、boolean、date、datetime、money、enum、user、organization、objectRef、array。映射到数据库时再转换为 FieldType 和具体数据库类型。

### 6.4 关系

关系应明确：

- 源对象、目标对象及方向；
- 显示名称和业务含义；
- 基数：one-to-one、one-to-many、many-to-many、unknown；
- 是否拥有目标对象、是否可级联；
- 关联键或查询实现；
- 读权限传播方式；
- 是否允许通过关系执行动作；
- 主/反方向声明：同一业务关系的两个方向表述（“客户下单产生订单”与“订单归属于客户”）应明确主关系承载业务规则和默认查询路径，反向关系仅用于反向查询，避免双向各自维护不同步逻辑；
- 时效性：非永久关系（如供应商合作状态）应显式建模生效期间，否则“过去三年更换过供应商的物料”这类跨期分析无法实现；
- 传递性与遍历深度：组织架构、产品 BOM 等层级传递关系需在定义阶段声明是否允许递归遍历及最大深度，防止生产环境图遍历失控；
- 数据质量状态和来源。

数据库外键关系可以自动生成候选关系，但“订单归属客户”和“客户负责销售区域”仍需要业务人员确认语义。

### 6.5 动作

动作是本体最重要的可执行部分。动作不能只保存“调用哪个 URL”，还应包含：

| 部分 | 说明 |
| --- | --- |
| 输入 | 目标对象、参数、类型、必填、默认值、枚举和引用 |
| 前置条件 | 当前状态、对象属性、关系、角色和数据条件 |
| 效果 | 修改哪些属性、建立/删除哪些关系、产生什么事件 |
| 实现 | dde-api、workflow、builtin-persistence、external-api 等 |
| 事务 | 数据服务、事务范围、重试、超时和补偿 |
| 幂等 | 幂等键、重复提交策略和并发版本字段 |
| 风险 | read、proposal、reversible-write、irreversible-write |
| 确认 | 是否必须用户确认、是否必须审批、确认内容 |
| 权限 | 可发现、可预览、可执行的角色/数据范围 |
| 审计 | 记录操作者、调用者 Agent、模型、版本和结果 |

查询也可以定义为只读动作，但不能把所有 GET API 自动视为完整业务动作；是否有业务含义应由本体绑定和描述确认。

复合动作应在建模时声明原子性与事务边界：业务人员口中的“一个动作”可能对应多个原子 Action 的编排（如“完成客户交付”= 确认收货 + 生成结算单 + 更新信用记录），本体契约应显式声明该组合是事务整体成败（`atomicity: transaction`），还是允许部分成功、剩余进入人工复核队列（`atomicity: partial-with-review`）。v1 可以只实现单实现动作，但 Schema 应预留该字段，避免后续破坏性变更。可撤销性同理：reversible-write 级动作应声明撤销方式是提供反向动作还是仅逻辑标记。

动作与函数必须明确分工：

- **Function** 是可组合的服务端业务逻辑，可以做风险计算、候选筛选、指标聚合、对象查询或外部数据补充；它可以包含变更逻辑，但不能绕过动作门面直接获得生产写权限；
- **Action** 是改变对象、属性、关系、流程或外部系统状态的业务事务，拥有参数、提交标准、效果、重试/幂等、权限和副作用定义，也可以调用一个或多个 Function；
- Function 可以被页面、API、工作流和 Agent 作为受控能力复用；任何写入必须归属于一个经过授权、确认和审计的 Action；
- 现有 DDE 的 SQL、集合、逻辑、脚本和统计节点可以作为 Function 的候选实现，但不能因为节点可执行就自动暴露为业务 Action。

Function 的版本与运行治理需满足三条细则：

1. **版本并行**：函数逻辑迭代时允许新旧版本并行运行，验证新版本结果稳定后再切换默认版本，历史版本保留用于审计和问题回溯，避免所有下游在同一时刻无预警切换口径；
2. **可解释性**：AI/模型驱动的函数（流失风险评分、故障预测）除输出分数外，应记录关键特征贡献度或决策依据摘要，支撑业务信任和受监管行业的审计要求；
3. **时效匹配**：函数需声明实时计算还是定时批量计算；把本应批量计算的重型函数误设为实时触发，是本体上线后最常见的性能问题来源之一。

### 6.6 生命周期

生命周期把状态字段和工作流联系起来：

~~~text
订单：draft → submitted → approved → fulfilled → cancelled
                  │            │
                  └→ rejected  └→ cancellation_requested
~~~

每条转换应关联一个动作、前置条件、角色和可选的流程定义。FlowInfo 负责运行任务和路由，Ontology 负责说明“该业务对象允许怎样变化”。

### 6.7 策略

策略至少分为：

1. **对象可见性**：用户能否发现对象类型和对象实例；
2. **属性可见性**：字段是否可见、是否脱敏；
3. **行/实例范围**：只能看哪些对象；
4. **动作可执行性**：能否预览、提交或批准；
5. **关系传播**：通过关系访问目标对象时是否继承限制；
6. **发布治理**：谁能修改草稿、审批和发布；
7. **Agent 权限**：只读、建议、暂存、提交和执行分别需要什么确认。

本体层只定义语义上的策略锚点，实际判断仍须调用现有认证、授权和资源权限服务。

## 7. 建议的规范文件

### 7.1 载体和版本

建议定义 Locode 自有格式，例如 locode.business-ontology/v1。它不是 Palantir JSON 的兼容格式，也不是完整 OWL 文件。文件可命名为：

~~~text
<moduleId>.ontology.json
~~~

文件内容由服务端解析和校验，编辑器、MCP 和导入导出均使用同一份契约。前端文件只是编辑传输层，不产生第二份事实。

### 7.2 示例

下面是一个简化的“订单审批”本体示例。ID、API 和表 ID 仅作示意。

~~~json
{
  "$schema": "locode.business-ontology/v1",
  "ontologyId": "sales-order",
  "displayName": "销售订单业务本体",
  "description": "描述客户、订单及订单审批动作",
  "scope": {
    "topUnit": "T001",
    "applicationId": "APP_SALES",
    "moduleId": "MOD_ORDER"
  },
  "version": { "number": 1, "state": "draft", "baseVersion": 0 },
  "objects": [
    {
      "id": "customer",
      "displayName": "客户",
      "aliases": ["买方", "客户单位"],
      "key": {
        "properties": ["customerId"],
        "source": { "kind": "table", "tableId": "T_CUSTOMER", "serviceId": "DS_MAIN" }
      },
      "properties": [
        {
          "id": "customerId",
          "displayName": "客户编号",
          "type": "string",
          "required": true,
          "source": { "column": "CUSTOMER_ID" }
        },
        {
          "id": "name",
          "displayName": "客户名称",
          "type": "string",
          "title": true,
          "source": { "column": "CUSTOMER_NAME" }
        },
        {
          "id": "region",
          "displayName": "所属区域",
          "type": "string",
          "source": { "column": "REGION_CODE" }
        }
      ],
      "policyRefs": ["customer.read"]
    },
    {
      "id": "order",
      "displayName": "销售订单",
      "aliases": ["订单", "采购订单"],
      "key": {
        "properties": ["orderId"],
        "source": { "kind": "table", "tableId": "T_ORDER", "serviceId": "DS_MAIN" }
      },
      "properties": [
        {
          "id": "orderId",
          "displayName": "订单编号",
          "type": "string",
          "required": true,
          "source": { "column": "ORDER_ID" }
        },
        {
          "id": "status",
          "displayName": "订单状态",
          "type": "enum",
          "enumRef": "order-status",
          "source": { "column": "STATUS" }
        },
        {
          "id": "amount",
          "displayName": "订单金额",
          "type": "money",
          "required": true,
          "source": { "column": "TOTAL_AMOUNT" },
          "constraints": [{ "rule": "gt", "value": 0 }]
        },
        {
          "id": "riskLevel",
          "displayName": "风险等级",
          "type": "enum",
          "enumRef": "risk-level",
          "computed": {
            "kind": "expression",
            "expression": "if amount >= 100000 then 'high' else 'normal'"
          }
        }
      ],
      "policyRefs": ["order.read", "order.write"]
    }
  ],
  "valueTypes": [
    {
      "id": "order-status",
      "type": "enum",
      "values": [
        { "id": "draft", "label": "草稿" },
        { "id": "submitted", "label": "待审批" },
        { "id": "approved", "label": "已批准" },
        { "id": "rejected", "label": "已驳回" },
        { "id": "cancelled", "label": "已取消" }
      ]
    },
    {
      "id": "risk-level",
      "type": "enum",
      "values": [
        { "id": "normal", "label": "普通" },
        { "id": "high", "label": "高风险" }
      ]
    }
  ],
  "links": [
    {
      "id": "order.customer",
      "displayName": "订单归属客户",
      "from": "order",
      "to": "customer",
      "cardinality": "many-to-one",
      "source": { "kind": "relation", "relationId": "REL_ORDER_CUSTOMER" }
    }
  ],
  "lifecycles": [
    {
      "id": "order.lifecycle",
      "object": "order",
      "stateProperty": "status",
      "initial": "draft",
      "transitions": [
        { "id": "submit", "from": ["draft"], "to": "submitted", "action": "order.submit" },
        { "id": "approve", "from": ["submitted"], "to": "approved", "action": "order.approve" },
        { "id": "reject", "from": ["submitted"], "to": "rejected", "action": "order.reject" }
      ]
    }
  ],
  "actions": [
    {
      "id": "order.submit",
      "displayName": "提交订单审批",
      "kind": "command",
      "target": "order",
      "parameters": [
        { "id": "orderId", "type": "objectKey", "required": true },
        { "id": "comment", "type": "string", "required": false }
      ],
      "preconditions": [
        { "expression": "status == 'draft'" },
        { "expression": "amount > 0" }
      ],
      "effects": [
        { "kind": "state", "property": "status", "to": "submitted" },
        { "kind": "event", "event": "OrderSubmitted" }
      ],
      "implementation": {
        "kind": "workflow",
        "flowCode": "ORDER_APPROVAL",
        "startApiId": "API_START_ORDER_APPROVAL"
      },
      "security": {
        "policy": "order.submit",
        "risk": "reversible-write",
        "confirmation": "required"
      },
      "audit": { "required": true, "eventType": "ORDER_SUBMIT" }
    },
    {
      "id": "order.approve",
      "displayName": "批准订单",
      "kind": "command",
      "target": "order",
      "parameters": [
        { "id": "orderId", "type": "objectKey", "required": true },
        { "id": "comment", "type": "string", "required": true }
      ],
      "preconditions": [
        { "expression": "status == 'submitted'" },
        { "expression": "riskLevel != 'high' || actor.hasRole('order_manager')" }
      ],
      "effects": [
        { "kind": "state", "property": "status", "to": "approved" }
      ],
      "implementation": { "kind": "dde-api", "optApiId": "API_APPROVE_ORDER" },
      "security": {
        "policy": "order.approve",
        "risk": "irreversible-write",
        "confirmation": "human-approval"
      },
      "idempotency": {
        "key": "orderId + ':approve'",
        "duplicate": "return-existing-result"
      },
      "audit": { "required": true, "eventType": "ORDER_APPROVE" }
    }
  ],
  "policies": [
    {
      "id": "order.read",
      "object": "order",
      "operations": ["discover", "read"],
      "rowFilter": { "kind": "role-formula", "formulaCode": "ORDER_REGION_SCOPE" },
      "propertyRules": [
        { "property": "amount", "roles": ["order_viewer", "order_manager"] }
      ]
    },
    {
      "id": "order.approve",
      "object": "order",
      "operations": ["execute"],
      "roles": ["order_manager"],
      "condition": "status == 'submitted'"
    }
  ],
  "projections": [
    {
      "kind": "page",
      "pageId": "PAGE_ORDER_LIST",
      "view": "list-detail",
      "object": "order",
      "actions": ["order.submit", "order.approve"]
    },
    {
      "kind": "api",
      "optApiId": "API_QUERY_ORDER",
      "operation": "query",
      "object": "order"
    },
    {
      "kind": "workflow",
      "flowCode": "ORDER_APPROVAL",
      "lifecycle": "order.lifecycle"
    }
  ],
  "provenance": {
    "objects": {
      "order": {
        "source": "user-confirmed",
        "confidence": 1.0,
        "verifiedAt": "2026-07-30T00:00:00Z"
      }
    }
  }
}
~~~

示例中的 source、implementation、policy 和 projections 是关键：它们把业务语义与现有实现关联起来，同时保留来源、权限和风险信息。实际规范应另行提供 JSON Schema，避免只靠示例约束。

## 8. 与现有工件的映射策略

### 8.1 数据表与元数据

| 本体层 | 现有实现 | 映射方式 |
| --- | --- | --- |
| Object Type | MetaTable / TableStruct | tableId、serviceId、主键和对象标题字段 |
| Object Property | MetaColumn | columnName、fieldLabelName、fieldType、mandatory、sensitiveType、校验规则 |
| Link Type | MetaRelation | relationId、父子表、关联列和基数候选 |
| Value Type | DataDictionary、字段类型、规则 | 字典项、格式、枚举和数据校验 |
| Row policy | RoleFormula、OptDataScope | 由策略适配器生成可执行过滤条件 |
| Write safety | checkVersionField、updateCheckTimestamp、事务 | 绑定到动作的并发控制和事务策略 |

MetaTable.tableSummary 可以作为 AI 的旧上下文来源，但不能替代本体对象定义。建议在本体绑定后，自动生成更精确的对象摘要，并保留两者的来源。

### 8.2 DDE API

| 本体层 | 现有实现 | 映射方式 |
| --- | --- | --- |
| Query Action | OptApiInfo | 读取 optName、optDesc、输入输出 extProps/schemaProps |
| Command Action | OptApiInfo | 绑定 optApiId，增加前置条件、效果、风险和幂等 |
| Action implementation | DDE 节点图 | 本体不复制 dataOptDescJson，只引用已发布 API |
| Tool metadata | /dde/meta/mcp-tools | 由本体动作补充业务对象、动作语义和策略摘要 |

一个 DDE API 可以被多个本体动作复用，但每个动作必须声明适用对象、参数映射、效果和权限。反过来，一个动作也可能由“更新对象 + 发起流程 + 通知”多个实现步骤组成。

### 8.3 工作流

| 本体层 | 现有实现 | 映射方式 |
| --- | --- | --- |
| Lifecycle | FlowInfo、状态字段 | 对象状态、版本和允许转换 |
| Transition action | FlowTransition、节点提交 | 转换 ID、条件、角色和目标状态 |
| Human task | NodeInfo | 角色、组织、权限表达式、办理人 |
| Workflow runtime | FlowInstance、NodeInstance | 对象实例关联的流程实例和当前节点 |
| Business event | 流程事件/审计 | 事件类型、业务对象主键和版本 |

工作流定义仍由工作流编辑器和引擎负责。Ontology Studio 只提供“生命周期/动作视图”和关联关系，避免产生两套流程图。

### 8.4 页面

页面是本体的一个或多个投影：

- 对象列表投影：查询字段、过滤条件、排序和批量动作；
- 对象详情投影：标题字段、属性分组、关系面板、时间线；
- 动作投影：动作参数表单、前置条件提示、确认和结果刷新；
- 生命周期投影：状态徽标、可用转换、流程进度和待办；
- 权限投影：隐藏/只读/脱敏/不可执行；
- AI 投影：让 Agent 知道页面能展示和执行哪些能力。

页面仍然生成 PageSchema，本体只提供语义和推荐布局。用户手工调整页面后，应记录“覆盖项”，后续重新生成不能无提示覆盖。

### 8.5 跨工件依赖图

每个引用都应形成可查询边：

~~~text
ObjectType ──source──> MetaTable ──uses──> DataService
ObjectProperty ──source──> MetaColumn
LinkType ──source──> MetaRelation
Action ──implementedBy──> OptApiInfo / FlowInfo
Lifecycle ──projectedBy──> FlowInfo
Projection ──renders──> PageDefine
Policy ──uses──> RoleFormula / OptDataScope / RolePower
~~~

发布前可以据此回答：

- 修改一列会影响哪些对象属性、API 参数、页面字段和流程条件？
- 禁用一个 API 会使哪些动作和页面按钮失效？
- 一个对象的权限改变会影响哪些页面、MCP 工具和工作流节点？
- 本体版本升级是否需要同时发布表、API、页面或流程？

## 9. 存储、版本和发布

### 9.1 推荐的持久化方式

建议新增独立的本体领域，而不是把大段内容追加到 ModuleInfo.moduleConfig 或 tableDesignJson：

~~~text
net.locode.platform.ontology
├── po
│   ├── OntologyDefine
│   ├── OntologyObjectIndex
│   ├── OntologyActionIndex
│   └── OntologyDependency
├── dao
├── service
│   ├── OntologyManager
│   ├── OntologyContextService
│   ├── OntologyValidationService
│   └── OntologyRuntimeService
├── binding
├── reverse
├── validation
├── controller
└── dto
~~~

**草稿存储决策（2026-09-08）：本体草稿定义存 `F_APPLICATION_DOCUMENT` 设计文档表，不新建草稿表。**
依据 [application-document-refactor-plan.md](../ai-prompt/reconsitution/application-document-refactor-plan.md)（阶段 0-3 已完成），平台已具备通用设计文档存储：`DOC_TYPE` 开放枚举、确定性主键、`lockDocument` 并发通道、统一 `/app/document` API、导入导出与 Git 版本仓库（`documents/` 目录）闭环。该计划明确预留了"后续本体层文档只需新增 DOC_TYPE"的扩展点。本体层按以下方式复用：

- 新增 `DOC_TYPE = ontology`：模块级（`MODULE_ID = 模块ID`）存本体草稿定义 JSON；应用级共享本体（值类型、通用对象，P4）存应用级文档；
- 草稿按组拆分多文档（2026-09-08 修订，取代"单例无名文档"）：默认（无名）文档存顶层定义——scope、schemaVersion、groups 清单、共享值类型与策略、跨组 Link；每个分组一份命名文档（`DOC_NAME = groupId`），存该组的 objects/links/actions/lifecycles。小模块可以只有默认文档，对象增多后按组拆分（演进式，不强制）；拆分/合并操作由 Studio 提供，组身份以 docId 为准、改名不影响版本跟踪；
- 校验与发布的合并语义：manager 合并模块下全部 ontology 文档为一个逻辑定义后校验、发布（先例：publishModuleTables 合并模块全部 tableDesign 文档）；跨组 Link、共享 valueType 的引用校验跨文档解析；发布快照仍是整模块一个不可变版本，保证跨组引用一致；
- 草稿的读写、并发冲突（`lockDocument` insert-or-lock-update）、操作日志、导入导出、Git 版本管理（`modules/{mid}/documents/ontology.json`，组文档 `documents/ontology.{docId}.json`）全部复用文档表机制，本体层不重复建设；
- **发布快照仍建独立表** `F_ONTOLOGY_DEFINE`：发布版本需要不可变语义、版本序列、依赖 hash 和发布时间审计，文档表没有版本序列概念，不适合承载；
- 索引表（`F_ONTOLOGY_OBJECT_INDEX` / `F_ONTOLOGY_ACTION_INDEX` / `F_ONTOLOGY_DEPENDENCY`）不变，仍按发布版本正规化；
- 建模过程产物（逆向建模的假设清单、业务背景分析）作为 `ontology` 文档 JSON 的子结构保存，不单列文档类型。

推荐字段：

| 实体 | 关键字段 |
| --- | --- |
| 本体草稿（ApplicationDocument 行） | docId（确定性主键）、applicationId、moduleId、docType=ontology、docContent=definitionJson、docSummary、lastUpdator/lastUpdateTime；schemaVersion、baseVersion、status、contentHash、diagnostics 作为 definitionJson 内部字段 |
| OntologyDefine | ontologyId、version、definitionJson、publishState、publishedBy、publishTime、sourceDraftId |
| OntologyObjectIndex | ontologyId、version、objectId、label、keyProperty、sourceType、sourceId、state |
| OntologyActionIndex | ontologyId、version、actionId、targetObject、kind、risk、implementationType、discoverable |
| OntologyDependency | fromType/fromId、toType/toId、dependencyKind、requiredVersion、verificationState |

建议把完整 JSON 作为定义快照保存，把可搜索字段和依赖关系正规化为索引。不要一开始为每个属性和规则设计几十张表，否则会把本体变成另一套难以演进的元数据系统。

### 9.2 草稿、发布和运行态

采用与现有工件一致但更严格的生命周期：

~~~text
draft
  → validated
  → staged
  → approved
  → published
  → deprecated
~~~

- 草稿可以引用未发布工件，但不能成为生产运行时的对象模型；
- validated 必须包含校验快照和依赖版本；
- staged 记录 AI 或用户产生的差异；
- approved 记录审批人、审批意见和风险确认；
- published 固定本体版本及其依赖工件版本；
- 运行时查询和动作只使用已发布版本；
- 发布失败不能留下“本体已发布但 API/流程未发布”的半状态，应使用依赖检查、事务或补偿记录。

不建议覆盖历史版本。对象语义变更应产生新版本，并保留旧版本对历史流程实例和审计记录的解释能力。

### 9.3 来源绑定与漂移

每个绑定应保存：

- 来源类型和来源 ID；
- 映射字段/参数/表达式；
- 来源版本或内容哈希；
- 最近验证时间；
- verified、stale、broken、inferred 等状态；
- 变更原因和责任人。

物理表列变化、API 返回结构变化或流程版本变化不能自动静默修改本体。系统应生成诊断和影响列表，由用户确认后更新本体版本。

权威源认定还应配套两项机制：

1. **仲裁规则**：同一属性存在多个候选权威来源且不一致时，需预先定义仲裁优先级（如以最近更新时间戳为准，或指定默认权威源并允许特例覆盖），并将仲裁过程记入数据血缘，使任一属性值可追溯到来源系统、映射规则和仲裁依据；
2. **抽样校验**：权威源认定不能仅依赖字段注释推断，应对拟绑定属性做数据质量抽样并记录准确率，作为 Provenance 置信度的输入。

## 10. 服务接口建议

接口名称可按项目现有 Controller 规范调整，以下是能力边界而非最终 URL 定稿。

### 10.1 定义与校验

~~~text
GET  /ontology/define/{ontologyId}?version=
POST /ontology/draft
PUT  /ontology/draft/{ontologyId}
POST /ontology/draft/{ontologyId}/validate
POST /ontology/draft/{ontologyId}/impact
POST /ontology/draft/{ontologyId}/stage
POST /ontology/draft/{ontologyId}/publish
GET  /ontology/dependencies/{ontologyId}?version=
~~~

校验至少分为：

1. JSON Schema 和类型校验；
2. 对象/属性/关系/动作 ID 唯一性；
3. 来源表、列、关系、API、流程、页面存在性；
4. 键、类型、基数和读写映射一致性；
5. 生命周期转换可达性和状态字段一致性；
6. 动作参数、前置条件、效果和实现一致性；
7. 角色、数据范围、字段敏感性和动作策略；
8. 版本依赖、循环依赖和发布顺序；
9. 对象/动作是否暴露给 Agent 的安全检查。

统一诊断格式建议为：

~~~json
{
  "severity": "error",
  "code": "ONTOLOGY.ACTION.IMPLEMENTATION_NOT_FOUND",
  "path": "/actions/order.approve/implementation/optApiId",
  "message": "绑定的 DDE API 不存在或不在当前应用权限范围内",
  "source": { "type": "OptApiInfo", "id": "API_APPROVE_ORDER" },
  "suggestions": ["选择已发布 API", "先暂存 API 草稿后重新校验"]
}
~~~

### 10.2 语义上下文

~~~text
GET /ontology/context
    topUnit、applicationId、moduleId
    keyword、objectId、actionId
    detail=summary|full|neighborhood
    include=objects,links,actions,policies,projections
~~~

summary 只返回 AI 做意图匹配所需的名称、同义词、用途、归属和风险；full 返回契约；neighborhood 返回目标对象及一跳/两跳关系。默认不返回敏感实例数据、凭据或未授权工件。

### 10.3 运行时对象与动作

~~~text
GET  /ontology/runtime/objects/{objectType}/{objectKey}
GET  /ontology/runtime/objects/{objectType}/{objectKey}/timeline
POST /ontology/runtime/query
GET  /ontology/runtime/actions?objectType=&objectKey=
POST /ontology/runtime/actions/{actionId}/preview
POST /ontology/runtime/actions/{actionId}/execute
~~~

preview 只执行读取、前置条件和影响分析，不产生写入；execute 必须携带用户身份、确认令牌（如需要）、本体版本和幂等键。运行时门面不得提供任意 SQL、任意 DDE 节点或任意脚本入口。

### 10.4 与 MCP/Agent 的衔接

建议新增或扩展以下工具：

| 工具 | 用途 | 默认副作用 |
| --- | --- | --- |
| ontology.search | 按业务意图搜索对象、关系、动作 | 无 |
| ontology.get_model | 获取对象/动作/策略的摘要或完整契约 | 无 |
| ontology.get_object | 按权限读取对象实例和关系邻域 | 无 |
| ontology.list_actions | 列出当前用户可发现/可执行动作 | 无 |
| ontology.validate | 校验本体或生成工件的语义一致性 | 无 |
| ontology.preview_action | 返回前置条件、影响、确认要求和差异 | 无 |
| ontology.stage_change | 以草稿方式暂存本体或工件变更 | 写入草稿 |
| ontology.execute_action | 执行已授权动作 | 受控副作用 |

现有 artifact.validate/stage/commit、DDE MCP 工具和工作流工具继续保留。本体工具负责语义编排和治理，底层工具负责具体工件操作，不能通过新增工具绕开既有授权。

## 11. 动作执行和安全边界

### 11.1 风险分级

建议采用明确的动作风险等级：

| 等级 | 示例 | Agent 默认行为 |
| --- | --- | --- |
| read | 查询客户、计算订单风险 | 可以直接执行，仍受读权限限制 |
| proposal | 生成页面/API/流程草案 | 只能写草稿并展示差异 |
| reversible-write | 提交订单、修改可撤回字段 | 需要用户确认，记录幂等键 |
| approval | 审批订单、通过申请 | 需要具备业务角色和人工确认 |
| irreversible-write | 删除、付款、不可逆外部调用 | 默认禁止 Agent 自动执行，必须明确授权 |

风险不能只由 HTTP 方法推断。动作定义应显式声明副作用、是否可回滚和确认要求。

### 11.2 执行顺序

~~~text
解析目标对象与本体版本
  → 检查租户/应用/模块边界
  → 检查对象、属性和行权限
  → 检查动作角色和数据范围
  → 读取对象并验证前置条件
  → 生成影响预览和确认要求
  → 获取用户确认/审批令牌
  → 调用 DDE、MetaObject 或 Workflow 实现
  → 使用已有事务/版本校验/重试策略
  → 写入审计、事件和执行关联
  → 返回结构化结果与下一步状态
~~~

### 11.3 权限组合

服务端应将现有机制组合成统一的策略评估输入：

- topUnit、应用、模块和应用资源关联；
- CertificateFilter、SecurityMetadata 和业务角色断言；
- RoleFormula、OptDataScope 的行过滤；
- MetaColumn.sensitiveType 的字段隐藏/脱敏；
- DDE RolePower 和 API 数据权限；
- 工作流 roleType、roleCode、unitExp、powerExp；
- 动作风险、Agent 身份、确认状态和本体版本。

至少要分别返回以下三种权限结果，而不能合并成一个 canRead：

1. 能否发现/查看对象类型及其 schema；
2. 能否读取具体对象实例及其属性；
3. 能否预览、提交或执行动作，以及动作涉及的所有资源是否有写权限。

策略评估失败时默认拒绝。AI 上下文中可以说明“不可访问”或“需要审批”，但不能泄露被拒绝对象的具体字段和存在性信息。

### 11.4 审计

每次本体动作和 AI 变更至少记录：

- 用户、Agent、模型和工具调用 ID；
- 租户、应用、模块、本体版本和工件版本；
- 目标对象类型、对象键和输入参数哈希；
- 权限判断结果、前置条件结果和确认人；
- 实际调用的 API/流程/数据服务；
- 影响对象、返回状态、错误和重试；
- 生成前后定义差异和来源置信度。

## 12. AI 生成工作流

### 12.1 端到端流程

~~~mermaid
sequenceDiagram
  participant U as 用户
  participant A as AI Agent
  participant O as Ontology Context
  participant V as Validator
  participant E as Editor/MCP
  participant R as Reviewer
  participant X as Runtime

  U->>A: 描述业务目标
  A->>O: 搜索对象、关系、动作、权限
  O-->>A: summary/full 语义上下文
  A->>A: 形成本体变更和工件计划
  A->>V: 校验对象模型与映射
  V-->>A: 错误、警告、缺失事实
  A->>E: 生成表/API/页面/流程草稿
  E->>V: 跨工件校验和影响分析
  V-->>E: 诊断和可解释差异
  E->>R: 展示图、表、动作、权限和风险
  R-->>E: 确认/修改/拒绝
  E->>X: 发布或执行受控动作
  X-->>O: 运行状态、事件和审计
~~~

### 12.2 生成顺序

建议 AI 按业务语义优先，而不是先生成页面或 SQL：

1. 识别业务对象、主键、同义词和边界；
2. 识别关系、基数、归属和访问范围；
3. 识别对象生命周期和关键动作；
4. 识别动作参数、前置条件、效果和角色；
5. 检索可复用表、API、流程和页面；
6. 生成缺失工件的草稿；
7. 执行定义级和跨工件校验；
8. 生成页面/API/流程的可视化预览；
9. 由用户确认业务语义和高风险决策；
10. 暂存、发布并持续记录运行反馈。

### 12.3 AI 上下文粒度

建议借鉴现有 MCP summary/full 两级模式，再增加本体邻域：

| 粒度 | 内容 | 使用场景 |
| --- | --- | --- |
| summary | 对象/动作名称、同义词、用途、归属、风险 | 首轮意图匹配 |
| full | 属性、关系、参数、策略、来源和实现 | 生成设计 |
| neighborhood | 目标对象的一跳/两跳关系和可用动作 | 生成页面和流程 |
| instance | 用户有权访问的实际对象摘要 | 解释/执行单个业务任务 |

必须设置 token 上限、分页、字段白名单和敏感信息过滤。AI 不需要知道所有物理列，只需知道完成当前任务所需的业务属性和引用。

### 12.4 生成结果的强制要求

AI 生成的任何工件都应带有：

- ontologyId、ontologyVersion 和对象/动作引用；
- 每个属性、参数、节点来源于哪个业务概念；
- 自动推断与用户确认的区分；
- 未解决的歧义和假设；
- 校验结果和影响范围；
- 是否需要人工确认、审批或补充权限。

例如页面中的“批准”按钮不能只写一个 API URL，而应引用 order.approve，由运行时根据当前对象状态和权限决定是否显示、是否可点击及需要何种确认。

## 13. Ontology Studio 前端建议

在现代编辑器中新增独立的 editor-plugins/ontology 插件，复用 editor-plugins/api 的插件协议，不修改 legacy Vue 包。

建议包含以下视图：

1. **本体总览**：对象/关系图、域、版本、覆盖率和健康状态；
2. **对象设计器**：业务名称、同义词、属性、键、来源绑定、字典和敏感性；
3. **关系设计器**：方向、基数、来源关系、权限传播和数据预览；
4. **动作设计器**：参数、前置条件、效果、实现、风险、确认和审计；
5. **生命周期视图**：状态机、转换、角色、流程关联；
6. **策略矩阵**：对象/属性/实例/动作与角色、数据范围的关系；
7. **依赖和影响图**：关联的表、API、流程、页面和 MCP 工具；
8. **诊断面板**：按路径显示错误、警告、来源和修复建议；
9. **生成预览**：从本体生成的页面、Gateway/API 和工作流草稿；
10. **运行探索**：在用户权限内查看对象实例、关系和动作结果。

交互上应支持：

- 需求文档与表结构溯源联动：本体元素展示需求段落（requirementRef）与来源工件引用，点击跳转 IDE 现有页面阅读；Studio 不内嵌阅读面板，资料阅读通道面向 Agent（上下文服务/MCP 工具）（2026-09-08 增补，2026-09-09 修订 ADR-8）；
- 双通道编辑：人工编辑与 Agent 编辑等价，Agent 变更只写草稿、附语义差异与依据、人工确认后生效；Agent 入口复用 IDE 全局 Agent 面板，Studio 不内嵌聊天面板（2026-09-08 增补并修订）；
- 从表、API、流程反向创建对象候选；
- 拖拽连接对象并生成候选 Link；
- 从动作生成页面按钮、API 工具和流程节点；
- 点击任意语义元素跳转到对应实现工件；
- 显示“推断/已确认/已验证/已失效”状态；
- 对 AI 变更展示语义差异和物理差异两种视图。

## 14. 分阶段实施路线

### P0：词汇、契约和试点边界

目标：避免一开始做大而全的本体平台。

- 确定 Object/Property/Link/Action/Lifecycle/Policy/Projection 的术语；
- 定义 locode.business-ontology/v1 JSON Schema 草案；
- 选择一个包含表、DDE、页面和审批流的真实模块做试点；
- 明确本体版本和工件版本的依赖规则；
- 选择 5~10 个核心对象和 10 个以内关键动作；
- 对拟绑定为权威来源的关键属性完成一轮数据质量抽样诊断，记录抽样准确率而非主观判断；
- 在文档和技能库中声明“本体定义是业务语义候选，不自动代表生产事实”。

验收：

- 可以从一个试点模块导入候选对象、关系和 API；
- 业务人员能解释每个对象的主键、来源和用途；
- 关键属性的数据质量抽样有记录，低准确率属性被显式标记为风险；
- 不修改现有运行路径。

### P1：只读本体和自动导入

目标：先让 AI 看懂业务，再让 AI 执行动作。

- 新增 ontology 设计文档存储（DOC_TYPE=ontology 草稿）与 OntologyDefine/索引；
- 实现表、列、关系、API、流程和页面的来源绑定；
- 从 MetaTable/MetaRelation 生成候选对象和关系；
- 从 OptApiInfo 生成候选查询/命令动作；
- 从 FlowInfo 生成候选生命周期；
- 提供定义读取、上下文、诊断和影响分析接口；
- 与现有 MCP context、artifact.validate 对接；
- 增加来源置信度和用户确认状态；
- 引入 LLM 辅助候选生成：在规则导入之上，基于表摘要、字段注释、API 描述和需求描述生成候选对象、属性、动作和状态，全部标注 inferred 并附假设清单，必须经用户确认后生效。

验收：

- AI 可以用对象/关系/动作摘要完成业务意图检索；
- 任何本体元素都能跳转到来源工件；
- 物理字段变更可产生漂移诊断；
- 未通过校验的本体不能发布。

### P2：生成工件和跨工件校验

目标：让同一个业务语义驱动 API、页面和流程草稿。

- 本体对象生成页面列表/详情/编辑表单建议；
- 本体动作生成 Gateway/DDE API 参数和返回契约；
- 生命周期生成工作流节点、转换和角色配置建议；
- 建立对象属性、页面字段、API 参数/返回、流程变量的映射；
- 增加 DDE 编排、流程整图、权限表达式和表结构定义级校验；
- 在 CI 中对账 Java 运行契约、前端 TS 契约和技能库引用；
- 所有生成操作默认写草稿，不直接发布。

验收：

- AI 生成的 API、页面和流程在不改 JSON 的情况下通过定义级校验；
- 用户可以看到生成假设和跨工件影响；
- 重新生成不会覆盖用户手工修改，冲突可解决。

### P3：受控运行时动作

目标：让本体成为安全的业务行动入口。

- 实现对象查询门面和关系邻域查询；
- 实现动作预览、前置条件、确认和执行；
- 复用 DDE、MetaObject、Workflow 的事务/版本/权限能力；
- 接入行级、字段级、角色级和 Agent 权限；
- 建立幂等、并发控制、补偿、审计和事件；
- 将已发布动作安全地暴露为 MCP 工具；
- 为高风险动作增加人工审批和二次确认；
- 提供对象时间线聚合查询：按对象键合并本体审计、流程实例和操作日志，支撑详情页时间线面板和运行探索。

验收：

- 没有本体权限时，API、页面和 MCP 三个入口都拒绝；
- preview 不产生副作用；
- 高风险动作不能被 Agent 静默执行；
- 每次动作可以关联到具体对象、版本、用户和执行日志。

### P4：质量、反馈和规模化

目标：形成业务模型治理闭环。

- 本体覆盖率、绑定健康度、漂移率和动作成功率指标；
- 统计 AI 生成后的人工修改和拒绝原因；
- 基于用户确认和运行结果改进候选映射；
- 支持跨模块共享值类型、角色和通用对象；
- 支持导入导出、环境迁移和 Git 评审；
- 在需要时再评估图数据库、复杂指标引擎、GraphRAG 检索或事件流；
- 评估事件驱动自动化：以对象状态、业务事件或时间计划为条件触发受控动作，复用定时任务代理与工作流，不新建执行引擎。

## 15. 迁移和自动推断策略

现有项目不应一次性重写。建议分层采用：

| 状态 | 含义 | 可做的事情 |
| --- | --- | --- |
| unmodeled | 没有本体定义 | 继续使用旧工件 |
| annotated | 有对象/属性名称和描述 | 供 AI 检索，不作运行时依赖 |
| bound | 已绑定表、列、API 或流程 | 可做校验和生成投影 |
| operational | 动作、生命周期和策略已验证 | 可查询对象和预览动作 |
| governed | 版本、权限、审计和漂移治理完整 | 可作为生产 Agent 工具 |

候选生成可以使用以下规则，但必须标记为 inferred：

1. MetaTable.tableLabelName/tableComment → 对象显示名和描述；
2. MetaColumn.fieldLabelName/columnComment → 属性显示名和描述；
3. 主键字段 → 对象键候选；
4. MetaRelation → Link 候选；
5. OptApiInfo/DDE API → 存量实现清单与绑定对账（不做语义猜测，2026-09-09 修订）；动作语义归 Agent 生成；
6. API 请求/返回 schema → 发布前契约对账输入（ONT-IMPL-401），不做规则化候选；
7. FlowInfo、状态字段和节点转换 → Lifecycle 骨架候选（节点/转换是结构事实；目标对象、状态字段、动作绑定待指派）；
8. 页面 → 存量页面清单与投影绑定对账（不做语义猜测，2026-09-09 修订）；投影语义归 Agent 生成；
9. RoleFormula、OptDataScope、RolePower → Policy 引用候选；
10. LLM 辅助生成：由大模型基于 tableSummary、字段注释、API 描述和需求文档生成对象/属性/动作/状态候选，必须标注 inferred、附假设与置信度，并由用户确认；低置信度候选不进入 AI 上下文。

自动推断不应直接把“字段名包含 status”当成完整状态机，也不应把 API 名称中的“delete”直接判定为允许删除。低置信度候选必须由用户确认。

### 15.1 逆向建模向导（2026-09-08 增补）

上述推断规则从后台机制升级为用户可见的**逆向建模向导**（参照 PolarDB ONTOLOGY，见 §3.3），服务数据中台和数据治理场景：

~~~text
第一步 范围选择
  选定模块/表清单（支持排除表模式）、业务背景（默认引用模块需求文档，可补充自然语言说明）、
  建模方式（快速建模 / LLM 建模）、是否生成候选 ActionType、是否启用宽表实体提取
第二步 候选预览与精炼
  列表视图（ObjectType/LinkType/ActionType 分标签）+ 图视图双模式；
  直接编辑候选定义；删除对象时级联提示引用它的 Link/Action；
  编译检查（类型名唯一、对象键存在、Link 引用有效），可自动修复项一键修复
第三步 确认入草稿
  确认后写入模块级 ontology 设计文档（F_APPLICATION_DOCUMENT），候选全部标注 inferred、
  附假设清单与置信度；低置信度候选不进入 AI 上下文，必须经用户逐项确认
~~~

规则分工：快速建模执行规则 1-8（结构准确：主键、关系列、API 契约来自事实源）；LLM 建模执行规则 10 并承担宽表实体提取与候选 ActionType 生成（语义补齐：业务名称、同义词、动作含义、状态识别）。两者合并去重时规则结果优先。

逆向建模建成后的本体与正向链路完全汇合：同一校验器、同一发布流程、同一权限体系。库表结构后续变更由漂移检测（§9.3）识别，支持按差异生成增量更新草稿，而不是要求用户重走向导。

## 16. 选择方案与替代方案

| 方案 | 优点 | 风险 | 建议 |
| --- | --- | --- | --- |
| 继续只增强 MetaTable | 改动小 | 仍无法表达跨表对象、动作和生命周期 | 只能作为短期补充 |
| 把本体 JSON 放进 ModuleInfo.moduleConfig | 开发快 | 版本、索引、权限和大对象治理困难 | 不建议作为正式方案 |
| 设计文档表存草稿 + 发布表与关系索引 | 复用 F_APPLICATION_DOCUMENT 的并发、导入导出和 Git 版本机制；兼容现有模型、易迭代 | 需要绑定和发布版本服务 | **首选**（2026-09-08 修订，见 §9.1） |
| 全量规范化本体表 | 查询明确 | 初期表过多、语义演进成本高 | P4 再评估 |
| 直接使用 RDF/OWL + 推理机 | 标准化强 | 团队和运行时复杂度高，难复用现有执行器 | 当前不采用 |
| 一开始建设图数据库 | 图查询方便 | 运维和一致性成本高，不能解决动作安全 | 当前不采用 |

首选方案的关键约束是：**完整定义 JSON 只有一个规范来源，关系表只做查询索引，不反过来产生另一套语义真相。**

## 17. 验收指标

建议用可观察指标而不是“看起来像本体”来验收：

### 17.1 模型质量

- 核心对象有稳定业务键的比例；
- 属性和关系来源绑定覆盖率；
- 候选推断被业务确认的比例；
- 来源漂移发现到修复的平均时间；
- 未解决歧义数量。
- 未被任何动作或投影引用的对象/关系数量（“纸上建模”预警，对应 warning 级诊断）。

### 17.2 生成质量

- AI 生成 API/页面/流程一次通过定义级校验的比例；
- 生成后人工修改字段和节点的比例；
- 跨工件引用错误数量；
- 生成上下文 token 数量和检索命中率；
- 用户对对象名称、动作语义和页面流程的满意度。

### 17.3 运行安全

- 未授权对象和动作的拒绝覆盖率；
- preview 副作用为零；
- 高风险动作确认覆盖率；
- 幂等冲突和并发版本错误是否可解释；
- 每次执行是否都有完整审计关联。

### 17.4 平台效率

- 表/API/流程/页面复用率；
- 本体变更影响分析耗时；
- AI 生成到可发布草稿的平均时间；
- 运行时对象查询的延迟和缓存命中率。

## 18. 主要风险和应对

| 风险 | 表现 | 应对 |
| --- | --- | --- |
| 语义歧义 | 同一个“客户”在不同模块含义不同 | 以应用/模块为边界，支持命名空间、别名和业务定义 |
| 过度建模 | 为所有字段创建对象、动作和规则 | 只建模能影响决策、页面或动作的核心对象 |
| 双重真相 | 本体与表/API/流程分别修改 | 明确来源绑定、版本依赖和发布前对账 |
| 权限遗漏 | AI 能看到或执行超出用户范围的内容 | 服务端策略门面、默认拒绝、统一审计 |
| 动作副作用 | AI 误发起删除/审批/外部调用 | 风险分级、preview、确认令牌、幂等和审批 |
| 物理结构漂移 | 表列或 API 返回变化导致对象失效 | 指纹、定期校验、stale/broken 状态和影响分析 |
| 性能下降 | 动态拼接多表查询和关系邻域过慢 | 查询计划、分页、缓存、限制邻域深度和按需物化 |
| 版本不一致 | 本体、API、流程发布顺序不一致 | 固定依赖版本、发布计划、失败补偿和回滚 |
| AI 过度推断 | 自动猜错主键、状态和审批角色 | 置信度、假设清单、用户确认和小范围试点 |
| 团队负担 | 本体维护成为额外工作 | 从现有工件自动生成候选，优先覆盖高价值流程 |
| 平台锁定 | 本体语义深度绑定平台专有格式，无法迁移和复用 | 语义资产以自描述 JSON Schema 沉淀，P4 支持导入导出与环境迁移 |

## 19. 第一批可执行任务

建议在批准方案后按以下顺序落地：

1. 在 document/model-design 中冻结 v1 术语、JSON Schema 和示例；
2. 选择一个订单/审批类模块，盘点表、关系、API、页面和流程；
3. 新增本体领域的 Draft/Define 聚合及版本状态，不改变旧工件表；
4. 实现从 MetaTable、MetaColumn、MetaRelation、OptApiInfo、FlowInfo 的只读候选导入；
5. 实现 GET /ontology/context 和 POST /ontology/draft/{id}/validate；
6. 将本体摘要接入现有 MCP/Agent 上下文，验证 AI 是否能正确选择对象和动作；
7. 实现跨工件依赖和影响分析；
8. 在现代前端新增 Ontology Studio 最小插件：对象列表、来源绑定、诊断、差异；
9. 先生成页面/API/流程草稿，不做生产写入；
10. 通过试点指标决定是否进入动作运行时和高风险治理。

## 20. 最终判断

Locode 当前最需要的不是再增加一种表设计格式，而是增加一层能够把“业务语言”和“可执行工件”连接起来的模型。这个模型应同时具备：

- 像本体一样表达对象、关系和业务语义；
- 像领域模型一样表达状态、动作、约束和角色；
- 像平台契约一样绑定 API、流程、页面和数据来源；
- 像治理系统一样保存权限、版本、影响和审计；
- 像 AI 上下文一样可检索、可裁剪、可验证。

按“独立版本化定义 + 现有工件映射 + 服务端校验 + 受控动作门面 + AI/MCP 上下文”的路径推进，可以在不破坏现有架构的情况下获得 Foundry 本体思想中最有价值的部分：**让数据具有业务含义，让业务含义能够驱动行动，让 AI 只能在可解释、可授权的边界内行动。**
