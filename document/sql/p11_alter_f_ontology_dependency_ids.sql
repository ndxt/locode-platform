-- 兼容统一数据库设计中的来源标识：serviceId:tableName.columnName 可超过 64 字符。
-- p10 已在开发库执行时，使用本脚本升级既有表结构。

ALTER TABLE F_ONTOLOGY_DEPENDENCY
  MODIFY COLUMN FROM_ID varchar(192) NOT NULL COMMENT '依赖方ID（属性用 objectId.propertyId）',
  MODIFY COLUMN TO_ID varchar(192) NOT NULL COMMENT '被依赖方ID（平台真实ID或本体内语义ID）';

-- 回滚（仅当确认所有 FROM_ID/TO_ID 不超过 64 字符时执行）：
-- ALTER TABLE F_ONTOLOGY_DEPENDENCY
--   MODIFY COLUMN FROM_ID varchar(64) NOT NULL COMMENT '依赖方ID（属性用 objectId.propertyId）',
--   MODIFY COLUMN TO_ID varchar(64) NOT NULL COMMENT '被依赖方ID（平台真实ID或本体内语义ID）';
