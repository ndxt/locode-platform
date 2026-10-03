# 本体层文档与对象存储方案

更新：2026-09-29。实施范围以 [研发方案](./ontology-enhancement-proposal.md) 和 [开发计划](../process/ontology-development-plan.md) 为准。文件组织遵循 [平台文件与权限契约](../../platform/Description/file-and-permission-organization.md)，本体只维护模型语义与发布数据。

## 1. 总览

设计目标（2026-09-29 用户确认）：本体存储以 AI/Agent 消费为第一目标。表结构与服务能力围绕 Agent 上下文、生成与影响评估设计，人工界面其次；无消费者的派生存储一律不保留。

| 存储对象 | 载体 | 生命周期 |
| --- | --- | --- |
| 模型顶层与分组草稿 | F_APPLICATION_DOCUMENT，DOC_TYPE=ontology | workspace 文件，正常保存、历史、回收与恢复 |
| 推断候选 | F_APPLICATION_DOCUMENT，DOC_TYPE=ontoCandidate | 独立修订、来源、评审历史，不参与模型合并 |
| 文件目录 | 应用 workspace 文档 | 文件身份和 parentId，不按模块生成目录 |
| 本体发布快照 | F_ONTOLOGY_DEFINE | 按版本追加，不修改历史 JSON |
| 来源依赖 | F_ONTOLOGY_DEPENDENCY | 发布时全量重建（同事务），仅保留最新版本，供影响分析使用 |

对象、动作仍保存在模型和发布快照 JSON 中。F_ONTOLOGY_OBJECT_INDEX、F_ONTOLOGY_ACTION_INDEX 没有生产读取者，已移除其创建和写入；不为未来查询预建派生存储。

## 2. 草稿与候选

- DOC_ID 为 UUID32，改名和移动不改变文件身份；新建文件同时登记所选 workspace 目录。
- MODULE_ID 保留模型的业务语义与权限作用域，最大 32 字符。每模块一个顶层逻辑定义；应用通用作用域使用当前应用唯一 MODULE_TYPE='C' 记录的已存真实 moduleId，缺失或多条时阻断，不拼接应用 ID、不按新初始化公式替换已存 C 身份。目录不能授予权限。
- 顶层模型正文 x-ontology-group 为空，分组模型保存 groupId。DOC_NAME 只是显示文件名，不承担分组身份。
- OntologyDraftStore 合并当前应用、模块下未删除的 ontology 文档；跨组引用在合并后校验。分组不是候选隔离机制。
- 合并以默认文件为基底，按分组 key 排序追加 objects/links/actions/policies/lifecycles/functions/projections。策略可在当前分组文件创建，重复 ID 报错，不覆盖；groups/valueTypes 仍由默认文件维护。策略没有 group 字段，归属从 workspace 文档索引和 x-ontology-group 读取。
- 2026-09-15 起分组 policies 参与合并，并校验 policies.object；此前被忽略的重复或未完成策略会产生诊断，不自动迁移、删除或去重。该兼容修补不改变数据库、接口格式或评审门禁。
- ontoCandidate 独立保存 candidateId、revision、内容 hash、来源、评审及历史，只有经确认后才用于模型或生成。列表在数据库限定应用/模块/类型和删除状态，按 DOC_NAME、DOC_ID 稳定分页，只读取当前页正文并返回摘要字段。
- 文件保存走 workspace 内容修订检查；领域 API 走 OntologyDocumentStore，按 workspace、模块、文档的顺序加锁。正文与 workspace 同一事务更新，修改正文会推进修订并使过期批准失效。
- 来源和需求引用使用真实工件 ID 与版本/hash；正文、workspace、发布快照不代替 Git 实际提交。

## 3. 发布快照

F_ONTOLOGY_DEFINE 的主键为 ONTOLOGY_ID、VERSION。存储 ID 由租户、应用、模块、语义 slug 使用 SHA-256 派生，规则见 OntologyIdentity；JSON 内 ontologyId 保留模块内的语义 slug。

发布前检查合并模型、范围、来源、草稿修订与有效评审；快照及依赖写入同一事务。版本通过作用域锁串行分配，失败不留下部分发布结果。最新版本查询在数据库中选取最大 published 版本，历史查询才读取全部指定模型版本。

准确 DDL 维护在 [p10_create_f_ontology.sql](../../platform/sql/p10_create_f_ontology.sql)，并同步完整建库与后端测试 schema；本文不复制一套容易过期的建表语句。

发布触发与历史版本（2026-09-29 核实，同日接入前端）：

- 发布入口：编辑器"模型校验与评审"面板在评审确认后提供单按钮"发布新版本"操作——校验结果中的 warning（排除 ONT-BIND-121）内联列出，勾选"我已复核上述 warning"后携带 `confirmWarnings: true` 发布；REST `POST /app/ontology/publish/{applicationId}/{moduleId}` 仍可直接调用（Swagger/脚本/测试）；MCP 发布工具为下一步待办。门禁链：stage → approve（评审回执，绑定精确内容与分组修订）→ publish（服务端在发布动作内部强制：ONT-PUB-601 error 阻断，ONT-PUB-602 warning 需确认位，未带确认位被拒并返回诊断清单，确认后重发；见 OntologyPublication）。独立的 publication-preview 预检端点与 confirmationToken 令牌已于 2026-09-29 删除——令牌的防内容变化职责由评审回执覆盖。
- 历史版本目前无生产读取者：`listVersions` 仅 REST 暴露，编辑器插件与 MCP 工具均未调用；运行时消费（Agent 上下文、影响分析作用域）一律取最新 published 版本。历史行的价值是审计与证据——发布人、时间、来源草稿、依赖 hash 与 `x-publish-review` 回执冻结在版本行上，不可变性保证这些证据可信；重新发布总是从草稿进行，不从旧快照恢复。
- 若历史版本要服务 AI/Agent（如两次发布间的演进对比上下文），需先设计对应消费端；不为此预建能力。

## 4. 依赖索引

F_ONTOLOGY_DEPENDENCY 保存 object/property/link/action/lifecycle/projection 等元素对表、列、关系、API、流程、页面、策略和需求的引用。OntologyImpactService 是实际读取者，支持来源变更后的反向影响查询；Agent 上下文读取发布 JSON。

依赖索引通过 ONTOLOGY_ID、VERSION 关联发布快照取得作用域。查询必须经过服务端授权，反向查询不能暴露其他租户的引用。来源漂移诊断不会改写不可变发布定义。

版本行为与消费现状（2026-09-29 核实）：

- 版本行为（2026-09-29 决策调整）：依赖索引是**纯派生数据**，仅服务最新版本检索——查询（listByTarget/listByFrom）固定传 getLatestPublished 取到的版本号，历史版本行零读取者；恢复历史版本走 F_ONTOLOGY_DEFINE 快照重新发布再生依赖，不依赖旧行。发布时**全量重建**：先删除该本体全部依赖行再写入新版本行（同事务，发布失败回滚则旧行原样保留），每个本体只保留当前最新版本，控制索引规模、保障检索效率。
- 影响分析含义：本体元素（object/property/link/action/lifecycle/policy/projection）与来源工件（table/column/relation/dde-api/workflow/page/check-rule/requirement 等）的双向依赖图。四个 REST 端点：`/app/ontology/impact/source|element|analyze/source|analyze/element`。
  - 反向（来源工件变更 → 受影响本体元素 + 下游实现工件 dde-api/workflow/function + 投影工件 page/api/mcp-tool + broken/stale 分级 + 建议发布顺序 ontology→policy→implementation→projection）。
  - 正向（本体元素 → 依赖资源清单；action 额外返回效果与外部系统）。
  - 与漂移检测互补：drift 诊断"本体声明 vs 工件当前状态"差异（读草稿）；impact 在发布依赖图上导航（读本表）。
- 消费现状：无编辑器页面、无 MCP 工具调用 impact 端点；能力已实现（含集成测试）但未接入任何用户或 Agent 界面。Agent 接入形态（方向与修改场景的对应、analyzeElement 返回清单、analyze→validate/drift→发布刷新闭环）见 [研发方案](./ontology-enhancement-proposal.md) §4.3。

## 5. 版本仓库文件布局

模型路径完全来自 workspace，扩展名为 .ontology.json；与页面、API、流程共用离线导入导出、来源映射、引用重写和 Git 文件身份机制。application.json、workspace 等应用配置仍位于应用根目录。

不再使用 modules/{moduleId}/documents 旧目录，也不按文件名恢复模型身份。跨环境导入由现有工件映射处理声明的引用字段，正文语义分组与目录分离。

## 6. 运行能力边界

用户于 2026-09-13 明确：独立运行时暂时不需要，只有用户主动提醒重启后才讨论，否则不得加入后续计划。不预建独立动作执行审计表、对象查询 ORM 或执行框架。

如果重启，优先做调用现有 API/流程的薄层，复用已有权限和执行能力。本期已删除独立动作预检占位入口；生成工件仍由平台已有引擎运行。

## 7. 开发库修复

workspace 类型与分组迁移见 [20260913_ontology_workspace_migration.py](../../platform/sql/20260913_ontology_workspace_migration.py)。旧存储身份修复及无消费者索引清理见 [20260913_ontology_simplification.sql](../../platform/sql/20260913_ontology_simplification.sql)。先备份，再修复发布 ID 与依赖引用，最后删除派生表；遇到冲突停止，不在业务请求中兼容旧身份。

执行结果及当前验证证据统一记录在 [过度设计复审](../process/ontology-simplification-review.md)。
