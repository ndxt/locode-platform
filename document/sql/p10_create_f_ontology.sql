-- 本体层发布快照与运行索引（设计文档/草稿复用 F_APPLICATION_DOCUMENT，无需改表）
-- 用途：本体发布快照（不可变版本）+ 对象/动作/依赖三张运行索引（随发布版本重建）
-- 设计文档：document/model-design/ontology-storage-design.md §3/§4
-- 测试环境：先在 H2 测试库跑通、再在 MySQL 专用测试库验证（ontology-development-plan.md §9.0）

-- 1. 本体发布快照（每次发布一行，不可变）
CREATE TABLE IF NOT EXISTS F_ONTOLOGY_DEFINE (
  ONTOLOGY_ID     varchar(64)  NOT NULL COMMENT '本体ID（语义 slug，模块内唯一）',
  VERSION         int          NOT NULL COMMENT '发布版本号，从 1 递增',
  TOP_UNIT        varchar(32)  NOT NULL COMMENT '租户ID',
  APPLICATION_ID  varchar(32)  NOT NULL COMMENT '业务系统ID',
  MODULE_ID       varchar(32)  NOT NULL COMMENT '业务模块ID（应用级共享本体等于 APPLICATION_ID）',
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

-- 2. 对象索引：对象查询、分组浏览、来源反查（漂移/影响分析）
CREATE TABLE IF NOT EXISTS F_ONTOLOGY_OBJECT_INDEX (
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

-- 3. 动作索引：Agent 工具发现（discoverable）、风险过滤、MCP 暴露
CREATE TABLE IF NOT EXISTS F_ONTOLOGY_ACTION_INDEX (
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

-- 4. 依赖索引：本体元素 ↔ 来源工件双向查询（影响分析、漂移检测）
CREATE TABLE IF NOT EXISTS F_ONTOLOGY_DEPENDENCY (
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

-- 回滚（如需要）：
-- DROP TABLE IF EXISTS F_ONTOLOGY_DEPENDENCY;
-- DROP TABLE IF EXISTS F_ONTOLOGY_ACTION_INDEX;
-- DROP TABLE IF EXISTS F_ONTOLOGY_OBJECT_INDEX;
-- DROP TABLE IF EXISTS F_ONTOLOGY_DEFINE;
