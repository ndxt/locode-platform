# M1/M2 收尾：接口与迁移说明

> 2026-09-13 文件组织调整以 [模型接入 workspace](./ontology-workspace-integration.md) 为准：DOC_ID 改用 UUID32，DOC_NAME 不再是分组身份；领域修订保留，文件并发由 workspace 负责。

> **2026-09-16 复核注**：本文 §4 的迁移工具 `ontology.migration.OntologyIdentityMigration`
> 已随 P0 过度设计清理**删除**（见 [过度设计复审](./ontology-simplification-review.md)）；
> "四张发布/索引表"亦已收敛为两张（`F_ONTOLOGY_DEFINE` + `F_ONTOLOGY_DEPENDENCY`，
> 两张派生索引表已删，见 [存储设计](../Description/ontology-storage-design.md)）。
> 本文 REST 端点清单（§2/§3）经复核仍与 `OntologyDefineController` 一致，可继续参考。

日期：2026-09-10。关联 [收尾计划](./m1-m2-closeout-plan.md)。本轮不开放 Agent execute。

## 1. 身份和范围

- 定义 JSON 的 `ontologyId` 继续是模块内语义 slug，例如 `orders`。
- `OntologyDefine.ontologyId`、四张发布/索引表的 `ONTOLOGY_ID`、上下文/影响分析 API 的 `ontologyId` 是全局存储 ID：对租户、应用、模块、slug 按 U+001F 分隔后计算 SHA-256（64 位十六进制）。由服务端生成，不由客户端选择。
- 跨模块同名 slug 不共用版本、索引或缓存。scope 必须与真实应用/模块归属一致。
- 设计写权限仍要求应用开发者或租户管理员；定义读取要求租户成员且具备应用访问角色、应用开发角色或租户管理角色。未登录的直接 Service 调用同样拒绝；服务层认证复用当前请求上下文（含平台 MCP/API client principal）。后台作业不可伪装调用，需未来另建明确的受信身份入口。
- 未找到与无权访问统一拒绝。来源表/关系限制在模块设计清单；API/页面/流程限制在同应用；需求文档限制在同模块。跨应用来源共享未建立明确授权协议前保持拒绝。

定位已发布本体：

```text
GET /app/ontology/published/{applicationId}/{moduleId}/{slug}
```

响应中的 `ontologyId` 为存储 ID；`definitionJson` 中的 `ontologyId` 仍为 slug。

以下接口使用存储 ID：

```text
GET /app/ontology/published/{ontologyId}
GET /app/ontology/versions/{ontologyId}
GET /app/ontology/context/summary/{ontologyId}
GET /app/ontology/context/full/{ontologyId}/{objectId}
GET /app/ontology/context/neighborhood/{ontologyId}/{objectId}
GET /app/ontology/impact/source?ontologyId=...&toType=...&toId=...
GET /app/ontology/impact/element?ontologyId=...&fromType=...&fromId=...
GET /app/ontology/impact/analyze/source?ontologyId=...&toType=...&toId=...
GET /app/ontology/impact/analyze/element?ontologyId=...&fromType=...&fromId=...
```

影响分析必须给定本体，默认只查询该本体最新发布版本；原先省略本体扫描全部依赖的行为取消。历史版本影响分析尚未开放，不能用历史与当前结果混合替代。

## 2. 草稿、确认与发布

```text
GET /app/ontology/draft/revisions/{applicationId}/{moduleId}
```

返回 `{ "": 2, "groupA": 4 }`：空键是默认文档，其他键是组名。保存时 body.baseVersion 必须取目标文档自己的修订号。

- 默认/组文档变更及发布先锁模块行，再操作文档，组新增/删除也参与串行化。此处牺牲同模块组写入并行度，换取一致发布快照。
- 通用文档 API 通过 `ApplicationDocumentWriteGuard` 扩展点执行同样的写权限和修订规则；ontology JSON 的 `version.baseVersion` 填当前修订，不能原样复用上次响应中较旧的 baseVersion。
- 保存强制进入 draft，客户端不得通过 state 字段宣布批准/发布。模块合并结果不作为单个组文档的保存响应版本依据。
- 本轮采用同步发布门禁：草稿校验 → 当前 warning 确认 → 原子发布；不新增独立 stage/approve 持久化实体。Schema 保留这些状态供后续评审流程使用，但本轮接口不接受客户端状态作为审批凭据。M3 的 stage/approve 若继续实现，应使用服务端转换并承接当前审查记录。
- 发布 JSON 的版本号与数据库发布版本一致；草稿修订号独立于发布版本。`x-draft-revisions` 记录本次发布涉及的文档修订集合。
- error、inferred、broken 来源、写动作缺确认配置阻断本体发布；不阻断既有工件路径。需求章节漂移维持提示语义。

发布请求：

```text
POST /app/ontology/publish/{applicationId}/{moduleId}
body（可省略）: { "confirmWarnings": true }
```

存在需确认的 warning 时，未携带确认位的请求被错误 `ONT-PUB-602` 拒绝，objectData 包含 diagnostics；用户复核后携带 `confirmWarnings: true` 重发。确认记录写入快照的 `x-publish-review`（用户、时间、warning）。这只是定义发布的审查回执，不是 M5 动作执行授权令牌，不能用于 execute。（2026-09-29 更新：原 confirmationToken 令牌协议已删除——令牌防"确认与发布间内容变化"的职责由评审回执 contentHash + draftRevisions 覆盖，服务端两段式强制即可；独立的 publication-preview 预检端点同步删除。）

## 3. Schema 和定义上下文

- 运行时资源 `locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json` 直接打包为 `ontology/ontology-schema-v1.json`，使用 JSON Schema 2020-12 校验；无第二份手写结构规则。
- 结构失败立即返回稳定诊断，不运行依赖结构正确性的校验器。表达式安全扫描仍独立保留。
- 原来开放额外字段的对象改为只允许 `x-` 命名空间扩展；原有严格对象保持严格；未知普通字段拒绝。
- 上下文逐请求执行角色/可发现性过滤；无法求值的 condition/rowFilter 保守拒绝，不在本轮解释实例策略。
- 裁剪 hide、inferred、不可发现动作以及指向隐藏对象的关系；生命周期先仅返回可见对象的摘要，避免间接暴露受限动作/状态字段。
- full 的属性最多 200 条；summary 对象和动作合计不超过 limit（上限 200）；邻域最多 200 项、最多两跳。所有响应最多 32 KiB UTF-8，并标记 truncated。过大的单对象摘要返回预算超限标记，不返回超限内容；本轮不提供分页游标，调用方可用 summary 关键词缩小范围或改用具体对象 full。
- 只缓存原始不可变快照（最多 128 项，空闲 10 分钟过期），不缓存用户过滤结果。角色撤销遵守平台原有角色缓存失效机制。

## 4. 历史数据升级与回滚

工具：`net.locode.platform.ontology.migration.OntologyIdentityMigration`。源码内的 `prepare` 定义迁移账本 `F_ONTOLOGY_ID_MIGRATION(OLD_ID, NEW_ID, VERSION)`，不改变原发布表结构。

执行前停止本体写入，并备份四张发布/索引表。工具不由启动流程自动调用，本轮未对开发库执行迁移。

1. 设置环境变量 `ONTOLOGY_MIGRATION_URL`、`ONTOLOGY_MIGRATION_USER`、`ONTOLOGY_MIGRATION_PASSWORD`，不把凭据放进参数或版本库。
2. 用项目运行 classpath 启动工具；无参数或 `--dry-run` 只统计待迁移快照并检查 scope。
3. `--apply`：先准备账本（MySQL DDL 在事务外），再在单事务内更新发布表与三张索引 ID，保留版本号和历史 JSON。遇到冲突或异常回滚整个数据事务。
4. 验证记录数、索引关联与按范围查询，然后恢复服务。缓存必须随服务重启清空；外部保存的旧 ID 需按账本更新。
5. `--rollback`：尚无迁移后新发布时，可依账本恢复旧 ID；存在新发布则拒绝，必须采用经过确认的备份恢复方案。

旧身份未迁移时，再发布会返回 `ONT-VER-303`，避免新旧身份产生两条历史。迁移不会给历史版本补造审批记录，也不修改历史 JSON 的旧版本语义；新发布版本遵守本轮规则。

## 5. 测试与剩余验收

自动化测试与命令见 [收尾计划](./m1-m2-closeout-plan.md)。数据库集成测试随机加 `ont_test_` 前缀，执行实际 DAO/Manager 并发与事务逻辑；只对鉴权和来源适配器做隔离 mock。Schema、策略、确认回执另有真实实现单元测试。

真实试点盘点测试仅 SELECT，报告写到 core 的 `target/ontology-pilot-inventory.json`；不在开发库发布或迁移。它不能替代完整试点的来源核验、人工语义确认及 UI/MCP 验收。

M0 业务签字、历史质量指标、最终全链路试点验收仍需据真实结果完成，不能用本轮 mock 或数据库事务测试代签。
