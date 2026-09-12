# 本体层文档与对象存储方案

> 2026-09-10 收尾补充：[身份、修订、发布和迁移契约](./ontology-closeout-api-and-migration.md)。数据库 ONTOLOGY_ID 使用范围派生 ID，JSON 中保留语义 slug；同一模块的本体写入通过模块行锁串行化。本文原有按组存储结构保持，原有身份和并发说明以该补充为准。

> 2026-09-13：文件身份与目录组织更新为 [本体模型接入 workspace](./ontology-workspace-integration.md)，遵循 [平台文件与权限组织方式](../platform/file-and-permission-organization.md)。

> 状态：M1 存储结构与 workspace 适配依据
> 日期：2026-09-08
> 关联：[ontology-enhancement-proposal.md](./ontology-enhancement-proposal.md) §9、[ontology-development-plan.md](./ontology-development-plan.md) ONT-M1-004/005、[application-document-refactor-plan.md](../ai-prompt/reconsitution/application-document-refactor-plan.md)、ADR-6（[m0/ontology-terminology-and-boundaries.md](./m0/ontology-terminology-and-boundaries.md)）

本文汇总本体层全部文件与对象的存储位置、表结构和迁移口径。M1 实施时按本文落 `document/sql/p10_create_f_ontology.sql`，并同步 `document/createTables.sql` 与 `locode-background-apis/src/test/resources/schema.sql`。

## 1. 总览

| 存储对象 | 载体 | 表 / 路径 | 是否新增 | 生命周期 |
| --- | --- | --- | --- | --- |
| 本体草稿（顶层定义） | 设计文档表 | `F_APPLICATION_DOCUMENT`（DOC_TYPE=ontology，正文 x-ontology-group 为空的顶层文档） | 否（复用现有表） | 可改，lockDocument 并发 |
| 本体草稿（分组定义） | 设计文档表 | `F_APPLICATION_DOCUMENT`（DOC_TYPE=ontology，正文 x-ontology-group=groupId） | 否 | 可改，lockDocument 并发 |
| 建模过程产物（假设清单、业务背景） | 草稿 JSON 子结构 | 同上 DOC_CONTENT 内部 | 否 | 随草稿 |
| 本体发布快照 | 独立表 | `F_ONTOLOGY_DEFINE` | **是** | 不可变，按版本追加 |
| 对象索引 | 独立表 | `F_ONTOLOGY_OBJECT_INDEX` | **是** | 随发布版本重建 |
| 动作索引 | 独立表 | `F_ONTOLOGY_ACTION_INDEX` | **是** | 随发布版本重建 |
| 依赖索引 | 独立表 | `F_ONTOLOGY_DEPENDENCY` | **是** | 随发布版本重建 |
| 动作执行审计 | 独立表 | `F_ONTOLOGY_ACTION_AUDIT` | M5 预留（§6 草案） | 只追加 |
| 版本仓库文件 | Git 仓库 | workspace 登记的目录与文件名（`.ontology.json`） | 否（文档导出机制扩展 docType） | 随导入导出/版本提交 |
| 需求文档 | 设计文档表 | `F_APPLICATION_DOCUMENT`（DOC_TYPE=requirement，已有） | 否 | 本体经 requirementRef 溯源段落 |

明确不入库的内容：本体**实例数据**（留在业务库，经对象查询门面访问，ADR-1）；视图状态（组折叠、画布坐标，进前端 store，不进语义 diff）；testStats 等环境状态；workspace 是模型文件目录的唯一组织依据。

## 2. 草稿存储：F_APPLICATION_DOCUMENT（现有表，无 DDL 变更）

建表语句见 `document/sql/p9_create_f_application_document.sql`（已执行）。本体层只需新增 DOC_TYPE 枚举值约定，无需改表结构。

### 2.1 文档拆分规则（ADR-6）

| 文档 | MODULE_ID | DOC_TYPE | DOC_NAME | 内容 |
| --- | --- | --- | --- | --- |
| 顶层定义 | 模块 ID | `ontology` | 显示文件名（正文分组标识为空） | scope、schemaVersion、groups 清单、共享 valueTypes、policies、跨组 Link、provenance |
| 分组定义 | 模块 ID | `ontology` | 显示文件名（正文保存 groupId） | 该组的 objects、links（组内）、actions、lifecycles |
| 应用级共享本体 | applicationId_common | `ontology` | 显示文件名 | 共享值类型、通用对象（P4） |

- `DOC_ID` 使用 UUID32，创建时同时登记 workspace；目录来自 parentId，文件名与分组身份均不参与主键生成；
- 小模块可以只有默认文档（全部定义都在顶层），对象增多后由 Studio 执行"按组拆分"（演进式，不强制）；DOC_NAME 只表示文件名，改名与移动不改变 DOC_ID、语义分组或历史；
- 草稿的内部状态字段（schemaVersion、baseVersion、status、contentHash、diagnostics）作为 definitionJson 的内部字段存于 DOC_CONTENT，不落独立列；
- 校验与发布的**合并语义**：OntologyDraftStore 合并模块下全部 ontology 文档为一个逻辑定义（先例：`publishModuleTables` 合并模块全部 tableDesign 文档）；跨组 Link、共享 valueType 引用在合并后校验。

### 2.2 并发与审计

- 文件写入走 workspace 提交及内容修订检查，领域 API 走 `OntologyDocumentStore`，按 workspace、模块、文档的顺序加锁；领域 API 保留草稿修订号校验，所有写入在同一事务更新 workspace。文件保存由服务端推进领域修订并使原批准失效；
- 操作日志、lastUpdator/lastUpdateTime 由文档表机制记录；决策记录（ONT-EXT-003）随发布审计扩展。

## 3. 发布快照：F_ONTOLOGY_DEFINE（新增）

发布版本需要不可变语义、版本序列和依赖 hash，文档表没有版本序列概念，故独立建表。每次发布把"合并后的逻辑定义"整体快照，发布失败不产生新行。

```sql
-- 本体发布快照（每次发布一行，不可变）
CREATE TABLE F_ONTOLOGY_DEFINE (
  ONTOLOGY_ID     varchar(64)  NOT NULL COMMENT '本体范围派生ID；语义slug保留在JSON中',
  VERSION         int          NOT NULL COMMENT '发布版本号，从 1 递增',
  TOP_UNIT        varchar(32)  NOT NULL COMMENT '租户ID',
  APPLICATION_ID  varchar(32)  NOT NULL COMMENT '业务系统ID',
  MODULE_ID       varchar(32)  NOT NULL COMMENT '业务模块ID（应用级共享本体使用 applicationId_common）',
  PUBLISH_STATE   varchar(16)  NOT NULL DEFAULT 'published' COMMENT '发布状态: published/deprecated',
  DEFINITION_JSON longtext     NOT NULL COMMENT '合并后的完整本体定义 JSON（locode.business-ontology/v1）',
  DEPENDENCY_HASH varchar(64)  DEFAULT NULL COMMENT '发布时来源工件版本依赖 hash',
  SOURCE_DRAFT_ID varchar(32)  DEFAULT NULL COMMENT '来源草稿主文档 DOC_ID（顶层定义文档）',
  PUBLISHED_BY    varchar(32)  DEFAULT NULL COMMENT '发布人',
  PUBLISH_TIME    datetime     DEFAULT NULL COMMENT '发布时间',
  PRIMARY KEY (ONTOLOGY_ID, VERSION),
  KEY ind_app_module (APPLICATION_ID, MODULE_ID),
  KEY ind_top_unit (TOP_UNIT)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

## 4. 运行索引（新增 3 张，随发布版本重建）

索引只做查询加速与反向影响分析，不产生另一套语义真相（方案 §16）。每次发布成功后按该版本的 DEFINITION_JSON 全量重建（先删后插，同事务）。

```sql
-- 对象索引：对象查询、分组浏览、来源反查（漂移/影响分析）
CREATE TABLE F_ONTOLOGY_OBJECT_INDEX (
  ONTOLOGY_ID   varchar(64)  NOT NULL COMMENT '本体ID',
  VERSION       int          NOT NULL COMMENT '发布版本号',
  OBJECT_ID     varchar(64)  NOT NULL COMMENT '对象类型ID',
  GROUP_ID      varchar(64)  DEFAULT NULL COMMENT '所属分组ID（未分组为 NULL）',
  LABEL         varchar(200) NOT NULL COMMENT '对象显示名',
  KEY_PROPERTY  varchar(64)  DEFAULT NULL COMMENT '对象键属性（首个）',
  SOURCE_TYPE   varchar(16)  DEFAULT NULL COMMENT '主来源类型: table/dde-api/workflow/page/manual',
  SOURCE_ID     varchar(64)  DEFAULT NULL COMMENT '主来源ID（如 tableId）',
  STATE         varchar(16)  NOT NULL DEFAULT 'verified' COMMENT '来源状态: verified/inferred/stale/broken',
  CONTENT_HASH  varchar(64)  DEFAULT NULL COMMENT '对象定义片段 hash',
  PRIMARY KEY (ONTOLOGY_ID, VERSION, OBJECT_ID),
  KEY ind_source (SOURCE_TYPE, SOURCE_ID),
  KEY ind_group (ONTOLOGY_ID, VERSION, GROUP_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 动作索引：Agent 工具发现（discoverable）、风险过滤、MCP 暴露
CREATE TABLE F_ONTOLOGY_ACTION_INDEX (
  ONTOLOGY_ID         varchar(64)  NOT NULL COMMENT '本体ID',
  VERSION             int          NOT NULL COMMENT '发布版本号',
  ACTION_ID           varchar(64)  NOT NULL COMMENT '动作类型ID',
  TARGET_OBJECT       varchar(64)  NOT NULL COMMENT '目标对象类型ID',
  GROUP_ID            varchar(64)  DEFAULT NULL COMMENT '所属分组ID',
  KIND                varchar(16)  NOT NULL COMMENT '动作种类: query/command/function-backed',
  RISK                varchar(24)  NOT NULL COMMENT '风险等级: read/proposal/reversible-write/approval/irreversible-write',
  IMPLEMENTATION_TYPE varchar(16)  NOT NULL COMMENT '实现类型: dde-api/workflow/metaobject/function',
  DISCOVERABLE        char(1)      NOT NULL DEFAULT 'Y' COMMENT '是否对 AI/Agent 可发现: Y/N',
  EXECUTABLE          char(1)      NOT NULL DEFAULT 'N' COMMENT '是否允许 Agent 执行: Y/N（高风险默认 N）',
  PRIMARY KEY (ONTOLOGY_ID, VERSION, ACTION_ID),
  KEY ind_target (ONTOLOGY_ID, VERSION, TARGET_OBJECT)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 依赖索引：本体元素 ↔ 来源工件双向查询（影响分析、漂移检测）
CREATE TABLE F_ONTOLOGY_DEPENDENCY (
  ONTOLOGY_ID        varchar(64)  NOT NULL COMMENT '本体ID',
  VERSION            int          NOT NULL COMMENT '发布版本号',
  FROM_TYPE          varchar(16)  NOT NULL COMMENT '依赖方类型: object/property/link/action/lifecycle/policy/projection',
  FROM_ID            varchar(192) NOT NULL COMMENT '依赖方ID（属性用 objectId.propertyId）',
  TO_TYPE            varchar(16)  NOT NULL COMMENT '被依赖方类型: table/column/relation/dde-api/workflow/page/valueType/object/action/function/check-rule/requirement',
  TO_ID              varchar(192) NOT NULL COMMENT '被依赖方ID（平台真实ID或本体内语义ID）',
  DEPENDENCY_KIND    varchar(24)  NOT NULL COMMENT '依赖种类: source/implementation/reference/policy/projection/requirement',
  REQUIRED_VERSION   varchar(64)  DEFAULT NULL COMMENT '要求的来源版本或内容 hash',
  VERIFICATION_STATE varchar(16)  NOT NULL DEFAULT 'verified' COMMENT '验证状态: verified/stale/broken',
  PRIMARY KEY (ONTOLOGY_ID, VERSION, FROM_TYPE, FROM_ID, TO_TYPE, TO_ID, DEPENDENCY_KIND),
  KEY ind_to (TO_TYPE, TO_ID),
  KEY ind_from (FROM_TYPE, FROM_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

设计说明：

- 反向查询是核心场景："某张表/某个 API 变更影响哪些本体元素"走 `ind_to`；"某个动作写哪些资源"走 `ind_from`（ONT-M2-005 验收口径）；
- `OBJECT_INDEX.GROUP_ID` 支撑按组浏览与按组统计覆盖率；`ACTION_INDEX.EXECUTABLE` 默认 N，只有试点白名单动作置 Y（m0 权限矩阵 §3）；
- 索引行不带租户列——经 ONTOLOGY_ID 关联 `F_ONTOLOGY_DEFINE` 获得租户边界，查询时必须带 ONTOLOGY_ID 前缀条件。

## 5. 版本仓库文件布局

复用文档表的导入导出与 Git 版本机制（重构计划 §4.6 的 `documents/` 目录约定），M1 需把 `ontology` 加入导出 docType 清单（当前导出范围为 requirement/tableDesign/applicationMap）：

```text
{repo}/
├── modules/{moduleId}/
│   ├── documents/
│   │   ├── requirement.md            - 模块需求（本体 requirementRef 的溯源目标）
│   │   ├── tableDesign.json          - ER 设计（逆向建模的来源）
│   │   ├── ontology.json             - 本体顶层定义（默认文档）
│   │   └── ontology.{docId}.json     - 本体分组定义（docId 为文件身份，改名不影响版本跟踪）
│   ├── pages/  apis/  flows/
```

- 跨环境导入时组文档 docId 段无法匹配目标库的，按既有规则作为初始 DOC_NAME 重建；
- `GitObjectVersion` 的类型映射在 M1 扩展 O（ontology）类型路径。

## 6. 动作执行审计：F_ONTOLOGY_ACTION_AUDIT（M5 预留草案）

以下 DDL 为草案，以 ONT-M5-006 评审为准，M1 不执行：

```sql
-- 动作执行审计（只追加；字段口径见方案 §11.4）
CREATE TABLE F_ONTOLOGY_ACTION_AUDIT (
  AUDIT_ID         varchar(32)  NOT NULL COMMENT '审计ID（UUID22）',
  ONTOLOGY_ID      varchar(64)  NOT NULL COMMENT '本体ID',
  ONTOLOGY_VERSION int          NOT NULL COMMENT '执行时本体发布版本',
  ACTION_ID        varchar(64)  NOT NULL COMMENT '动作类型ID',
  TARGET_OBJECT    varchar(64)  NOT NULL COMMENT '目标对象类型ID',
  OBJECT_KEY       varchar(128) DEFAULT NULL COMMENT '对象键',
  TOP_UNIT         varchar(32)  NOT NULL COMMENT '租户ID',
  APPLICATION_ID   varchar(32)  NOT NULL COMMENT '业务系统ID',
  MODULE_ID        varchar(32)  DEFAULT NULL COMMENT '业务模块ID',
  OPERATOR         varchar(32)  NOT NULL COMMENT '操作人',
  AGENT_ID         varchar(64)  DEFAULT NULL COMMENT 'Agent/模型标识（人工执行为 NULL）',
  TOOL_CALL_ID     varchar(64)  DEFAULT NULL COMMENT '工具调用ID',
  PARAM_HASH       varchar(64)  DEFAULT NULL COMMENT '输入参数 hash（不存明文）',
  RISK             varchar(24)  DEFAULT NULL COMMENT '动作风险等级',
  CONFIRM_STATE    varchar(16)  DEFAULT NULL COMMENT '确认状态: none/confirmed/approved',
  CONFIRM_BY       varchar(32)  DEFAULT NULL COMMENT '确认/审批人',
  RESULT           varchar(16)  NOT NULL COMMENT '执行结果: success/denied/error',
  ERROR_MSG        varchar(500) DEFAULT NULL COMMENT '错误信息',
  EXECUTE_TIME     datetime     NOT NULL COMMENT '执行时间',
  DURATION_MS      int          DEFAULT NULL COMMENT '耗时毫秒',
  PRIMARY KEY (AUDIT_ID),
  KEY ind_object (ONTOLOGY_ID, TARGET_OBJECT, OBJECT_KEY, EXECUTE_TIME),
  KEY ind_tenant_time (TOP_UNIT, EXECUTE_TIME)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

`ind_object` 支撑对象时间线聚合查询（ONT-EXT-004：按对象键合并本体审计、流程实例和操作日志）。

## 7. 数据流与迁移口径

```text
草稿保存：Studio/Agent → OntologyDraftStore → lockDocument → F_APPLICATION_DOCUMENT（按组分行）
校验发布：合并全部 ontology 文档 → 校验器（error 阻断）→ 事务（F_ONTOLOGY_DEFINE 插行 + 3 张索引重建）
运行读取：对象查询/动作门面/MCP 工具 → F_ONTOLOGY_DEFINE 最新 published 版 + 索引表（草稿不参与运行时）
漂移检测：来源工件 hash 对比 F_ONTOLOGY_DEPENDENCY.REQUIRED_VERSION → 置 stale/broken，不改发布版本
```

迁移要求（ONT-M1-005）：DDL 落 `document/sql/p10_create_f_ontology.sql`；先在 H2 测试库跑通、再在 MySQL 专用测试库验证（计划 §9.0）；同步更新 `document/createTables.sql` 与 `locode-background-apis/src/test/resources/schema.sql`；回滚脚本为 `DROP TABLE` 四张新表（不影响现有表数据）。

## 2026-09-10 候选与证据存储边界

当前所有 ontology 分组都参与模块合并；分组不是候选隔离或发布排除机制。候选独立载体及迁移预览是 ONT-RV-002 待实现内容。SOP 证据先存项目评审文档，后续由 SOP 服务持有，本体只提供定义版本/hash 与检查结果。文档表保存不等于已提交 Git，需要实际导出/提交链路；历史快照也不等于依赖工件可历史执行。含业务数据的环境不能用删表作为常规回滚，须按备份和迁移账本恢复。
