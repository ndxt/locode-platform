-- 本体层发布快照与依赖索引（设计文档/草稿复用 F_APPLICATION_DOCUMENT，无需改表）
-- 用途：本体发布快照（不可变版本）+ 依赖索引（随发布版本重建）
-- 设计文档：document/model-design/ontology-storage-design.md
-- 测试环境：H2 回归与 MySQL 专用测试库；验收记录见 ontology-simplification-review.md

-- 1. 本体发布快照（每次发布一行，不可变）
CREATE TABLE IF NOT EXISTS F_ONTOLOGY_DEFINE (
  ONTOLOGY_ID     varchar(64)  NOT NULL COMMENT '本体范围派生ID，语义slug保留在JSON中',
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

-- 2. 依赖索引：本体元素 ↔ 来源工件双向查询（影响分析、漂移检测）
CREATE TABLE IF NOT EXISTS F_ONTOLOGY_DEPENDENCY (
  ONTOLOGY_ID        varchar(64)  NOT NULL COMMENT '本体ID',
  VERSION            int          NOT NULL COMMENT '发布版本号（索引仅保留最新版本，发布时全量重建，历史版本行随发布清除）',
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
-- DROP TABLE IF EXISTS F_ONTOLOGY_DEFINE;
