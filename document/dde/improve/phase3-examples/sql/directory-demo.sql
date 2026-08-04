-- 目录 Demo：数据资产目录表（项目库，表名可替换）
-- 来源：schemaInspect 探查源库 → map 展平 → sqlWrite 入库
DROP TABLE IF EXISTS asset_example;
CREATE TABLE asset_example (
  asset_id     VARCHAR(64)  NOT NULL COMMENT '资产ID（由 schema+table 拼接或项目生成）',
  schema_name  VARCHAR(128) COMMENT 'schema 名',
  table_name   VARCHAR(128) NOT NULL COMMENT '表/视图名',
  table_type   VARCHAR(32)  COMMENT 'TABLE/VIEW/...',
  remark       VARCHAR(255) COMMENT '备注（取自数据库 remarks）',
  column_count INT          COMMENT '列数（来自结构探查）',
  create_time  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (asset_id)
);
