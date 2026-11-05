# 本体定义、存储与发布

所属领域：ontology。状态：当前实现与契约。更新日期：2026-10-28。

## 1. 总览

本体仅是 ShenBi Agent 的结构化需求输入和辅助记账。模型正文的角色、策略、敏感标记、字段类型及实现关联不成为应用访问控制或工件生成约束；业务不完整、未评审不阻断草稿保存、Agent 输入及版本0内容交换。正版本导入另需正文对象及真实身份，并为已声明外部ID完成目标映射；缺失或无法解析为ERROR，不执行业务发布检查。真实资源身份、权限、JSON 语法和并发保护仍执行。

| 存储对象           | 载体                                           | 生命周期                                                 |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------- |
| 模型顶层与分组草稿 | F_APPLICATION_DOCUMENT，DOC_TYPE=ontology      | workspace 文件，正常保存、历史、回收与恢复               |
| 推断候选           | F_APPLICATION_DOCUMENT，DOC_TYPE=ontoCandidate | 独立修订、来源、评审历史，不参与模型合并                 |
| 文件目录           | 应用 workspace 文档                            | 文件身份和 parentId，不按模块生成目录                    |
| 本体发布快照       | F_ONTOLOGY_DEFINE                              | 手工发布按版本追加；正式导入按来源N替换≥N版本                              |
| 来源依赖           | F_ONTOLOGY_DEPENDENCY                          | 发布时全量重建（同事务），仅保留最新版本，供影响分析使用 |

对象、动作仍保存在模型和发布快照 JSON 中。F_ONTOLOGY_OBJECT_INDEX、F_ONTOLOGY_ACTION_INDEX 没有生产读取者，已移除其创建和写入；不为未来查询预建派生存储。

动作的 implementation 是可选实现追踪信息。未识别或不完整的关联原文在草稿和快照中保留，诊断只标为待核对，不因此授予执行能力或伪造有效依赖。正式关联沿用唯一 Schema 的已知工件身份；dde-api 可带 nodeId 定位内部节点，同时保留所属 API 依赖。文件 ID 与运行 API ID 不按名称猜测或自动转换。诊断严重级和节点边界见 [诊断合同](diagnostics.md)。

## 2. 草稿与候选

- DOC_ID 为 UUID32，改名和移动不改变文件身份；新建文件同时登记所选 workspace 目录。
- MODULE_ID 保留模型的业务语义与权限作用域，最大 32 字符。每模块一个顶层逻辑定义；应用通用作用域使用当前应用唯一 MODULE_TYPE='C' 记录的已存真实 moduleId，缺失或多条时阻断，不拼接应用 ID、不按新初始化公式替换已存 C 身份。目录不能授予权限。
- 顶层模型正文 x-ontology-group 为空，分组模型保存 groupId。DOC_NAME 只是显示文件名，不承担分组身份。
- OntologyDraftStore 为存储/评审合并当前应用、模块下未删除的 ontology 文档；正文规则在共享 TypeScript 模块中先检查各源再合并检查跨组引用。分组不是候选隔离机制。
- 合并以默认文件为基底，按分组 key 排序追加 objects/links/actions/policies/lifecycles/functions/projections。策略可在当前分组文件创建，重复 ID 报错，不覆盖；groups/valueTypes 仍由默认文件维护。策略没有 group 字段，归属从 workspace 文档索引和 x-ontology-group 读取。
- 分组 policies 参与合并，已声明的 policies.object 仍校验引用；同一策略可关联不同对象的动作，产生待复核警告，不授予执行权限。
- ontoCandidate 独立保存 candidateId、revision、内容 hash、来源、评审及历史，候选可作为未确认的辅助需求输入；显式接受写入模型仍执行真实文件身份、用户权限和修订 CAS，不把 inferred 自动升级为 verified。列表在数据库限定应用/模块/类型和删除状态，按 DOC_NAME、DOC_ID 稳定分页，只读取当前页正文并返回摘要字段。
- 文件保存走 workspace 内容修订检查；领域 API 走 OntologyDocumentStore，按 workspace、模块、文档的顺序加锁。正文与 workspace 同一事务更新，baseVersion 与当前修订不符仍拒绝；技术修订和状态由服务端维护，其余 JSON（含辅助评审、历史、未知字段和空值）保留。内部提交继承原 generation（包括 `0`），不得为旧任务读取新代数。正文 scope 不为文档补造或改变原生应用/模块身份。
- 来源和需求引用使用真实工件 ID 与版本/hash；正文、workspace、发布快照不代替 Git 实际提交。

workspace snapshot、changes 与写入回执将真实 `F_APPLICATION_DOCUMENT.MODULE_ID` 投影为 `remoteModuleId`。编辑器据此选择同模块源文件，正文 scope 不参与授权或替代缺失的原生身份；未登记文件可单独检查，但不能据此提交模块管理写入。权限始终根据真实文档、应用、模块和当前用户检查。

## 3. 发布快照

F_ONTOLOGY_DEFINE 的主键为 ONTOLOGY_ID、VERSION。存储 ID 由租户、应用、模块、语义 slug 以 `U+001F` 分隔，UTF-8 编码后生成标准名称 UUID（version 3），再通过后端 `UuidOpt.uuidToBase64String` 编为 22 字符；规则见 `OntologyIdentity`。相同身份重复发布和按作用域查询得到同一 ID，发布版本继续递增；JSON 内 ontologyId 保留模块内的语义 slug。数据库字段仍为 varchar(64)，仅新生成的值使用 UUID22，不迁移历史 ID、不添加旧算法回退；内容及依赖摘要保持原算法。

专用本体发布不要求先技术检查或设计评审。它仍要求已保存内容、原生应用/模块开发权限、正确用户、项目 generation 和真实存储身份；语义 ontologyId 用于该专用快照的身份派生，缺失可继续保存和交给 Agent，需发布该快照时再明确填写。快照与辅助依赖索引同事务写入，版本通过作用域锁串行分配，失败不留下部分结果。

`OntologyDefine.definitionJson` 为 `JSONObject`，接口及新归档使用 `"definitionJson": {...}`，保留原生 null，不输出转义 JSON 字符串。数据库 `DEFINITION_JSON` 仍是现有文本列，由 DAO 序列化写入、解析读出；对象内的未知字段、数组顺序、嵌套 null 及字符串值保持，发布和返回视图的修改使用深拷贝。该类型调整不改变数据库列定义，也不新增旧字符串归档兼容。

准确 DDL 维护在 [p10_create_f_ontology.sql](../../../locode-background-apis/deploy/sql/p10_create_f_ontology.sql)，并同步完整建库与后端测试 schema；本文不复制一套容易过期的建表语句。

发布触发与历史版本（2026-09-29 核实，同日接入前端）：

- 发布入口：`POST /app/ontology/publish/{applicationId}/{moduleId}`，读取当前已保存草稿追加辅助快照。stage/approve 是独立可选评审；其真实回执仍绑定内容 hash 与完整分组修订，但不是发布或 Agent 输入的前置条件。它不发布页面、接口、流程，也不授予业务运行权限。
- `GET /app/ontology/draft/generation-context/{applicationId}/{moduleId}` 返回开发权限内当前草稿输入，kind 为 `ontology-design-generation-context`，runnable=false；顶层 scope 来自原生应用/模块，definition 是合并辅助视图，sourceDocuments 按真实分组保留完整原 JSON，draftRevisions 与 contentHash 用于来源一致性，不是业务批准证明。读取前后修订变化仍拒绝。已发布 summary/full/neighborhood 和影响分析继续以最新快照为源；正文角色、敏感和 inferred 标记不裁剪已授权需求。
- 若历史版本要服务 AI/Agent（如两次发布间的演进对比上下文），需先设计对应消费端；不为此预建能力。

## 4. 依赖索引

F_ONTOLOGY_DEPENDENCY 保存 object/property/link/action/lifecycle/projection 等元素对表、列、关系、API、流程、页面、策略和需求的引用。OntologyImpactService 是实际读取者，支持来源变更后的反向影响查询；Agent 上下文读取发布 JSON。

仅 RELEASE 采集正式本体及对应版本依赖，分别保存为 `.locode/ontology/<ontologyId>/info_<N>.json`、`dependency_<N>.json`（N>0）；空依赖为 `[]`。info 中 `definitionJson` 为 JSON 对象，顶层不含 `dependencyEvidence`，两文件由同一 manifest definition 的 BODY/DEPENDENCIES 关联。Git DRAFT/CURRENT 不读取正式表或依赖表，只按原生本体文档保存 `info_0.json`。

依赖索引通过 ONTOLOGY_ID、VERSION 关联发布快照取得作用域；抽取状态为 declared，表示声明而非已验证实现。查询经过服务端授权，反向查询不能暴露其他租户的引用。按需核对结果不会改写不可变发布定义或删除已有线索。

版本行为与消费现状（2026-09-29 核实）：

- 版本行为（2026-09-29 决策调整）：依赖索引是**纯派生数据**，仅服务最新版本检索——查询（listByTarget/listByFrom）固定传 getLatestPublished 取到的版本号，历史版本行零读取者；手工发布按当前已保存草稿生成索引，不依赖旧行，导入/恢复不触发这一步。发布时**全量重建**：先删除该本体全部依赖行再写入新版本行（同事务，发布失败回滚则旧行原样保留），每个本体只保留当前最新版本，控制索引规模、保障检索效率。
- 影响分析含义：本体元素（object/property/link/action/lifecycle/policy/projection）与来源工件（table/column/relation/dde-api/workflow/page/check-rule/requirement 等）的双向依赖图。四个 REST 端点：`/app/ontology/impact/source|element|analyze/source|analyze/element`。
  - 反向（来源工件变更 → 受影响本体元素 + 下游实现工件 dde-api/workflow/function + 投影工件 page/api/mcp-tool + broken/stale 分级 + 建议发布顺序 ontology→policy→implementation→projection）。
  - 正向（本体元素 → 依赖资源清单；action 额外返回效果与外部系统）。
  - 与按需工件核对互补：共享 TypeScript 核对“本体声明 vs 当前可观察的工件保存状态”（读草稿与 workspace）；impact 在发布依赖图上导航（读本表）。
- 消费现状：无编辑器页面、无 MCP 工具调用 impact 端点；能力已实现（含集成测试）但未接入任何用户或 Agent 界面。Agent 接入形态（方向与修改场景的对应、analyzeElement 返回清单、影响查询→共享正文检查/工件核对→发布刷新闭环）见 [影响分析接入方向](architecture.md#影响分析的接入方向尚未实施)。

## 5. 版本仓库文件布局

本体草稿保留 workspace 的文档/分组身份与目录关系，归档正文固定为 `.locode/ontology/<docId>/info_0.json`，不再在 workspace 路径重复写正文。其 BODY 是原生 ApplicationDocument 封套，docContent 按文档合同展开为合法 JSON 值或 null；manifest 为 document/CURRENT/0，sourceKey 仅含 docId。根文档与分组分别保存，不合并为正式定义。正版本正式本体使用上一节的 info/dependency 配对布局。

不按文件名恢复模型身份。跨应用导入处理原生文件、应用和模块身份，并对当前本体草稿真实 `source` 结构中的资源和工件引用（数据库、表等）应用已经验证的目标映射；不能在目标已明确绑定时仍留下来源库 ID。版本0草稿中缺失或未绑定的辅助引用保留供后续编辑，不升级为业务完整性门禁；正版本正文及归档依赖中已声明的外部ID必须完成目标映射，缺失或无法解析为ERROR。普通说明、示例、scope、版本、角色、历史和辅助评审不作字符串替换；正文语义分组与目录分离。

手工发布、Git 保存/导出、应用/模块导入及版本恢复的读写范围见[操作说明](operations.md)。正版本导入需要 definitionJson 对象及 ontologyId/scope 身份，以映射目标本体和同步根草稿；归档存储允许 null，但这类正式快照不能用于正式导入，不补造身份。版本 0 仍沿普通文档 JSON/null 合同。导入版本 0 写本体文档草稿，导入正版本按目标身份及引用映射先删除目标同一本体 version≥N 的正式记录，再写来源版本 N，保留低版本，并整体替换当前依赖；同时将完整正式正文覆盖为目标模块根草稿、软删除旧分组和同步工作区节点，受影响草稿纳入预检/CAS与覆盖确认，所有写入同事务回滚；Git 恢复无论来源都只写草稿，正版本正文投影为根文档。两种操作均不调用本体发布，不自动递增本体 version。

## 6. 运行能力边界

用户于 2026-09-13 明确：独立运行时暂时不需要，只有用户主动提醒重启后才讨论，否则不得加入后续计划。不预建独立动作执行审计表、对象查询 ORM 或执行框架。

如果重启，优先做调用现有 API/流程的薄层，复用已有权限和执行能力。本期已删除独立动作预检占位入口；生成工件仍由平台已有引擎运行。
