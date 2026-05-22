-- MySQL 8+
-- 一键清除某个租户下所有数据库元数据、表结构草稿、发布日志和资源模块图缓存。
--
-- 使用方式：
-- 1. 修改 @top_unit 为要清理的租户编码。
-- 2. 先执行到“清理前统计”确认范围。
-- 3. 确认无误后整段执行；如需预演，把最后的 COMMIT 改为 ROLLBACK。
--
-- 不会删除：
-- - 真实业务库里的物理表
-- - f_application_resources 应用和资源绑定关系

SET @top_unit = 'CwSwQl9kSqaX39CMHaDu3w';
SET @cleanup_user = 'metadata_cleanup_sql';

START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS tmp_cleanup_meta_table_ids;
CREATE TEMPORARY TABLE tmp_cleanup_meta_table_ids (
  table_id VARCHAR(64) PRIMARY KEY
) ENGINE = MEMORY;

INSERT IGNORE INTO tmp_cleanup_meta_table_ids (table_id)
SELECT mt.TABLE_ID
FROM F_META_TABLE mt
WHERE mt.service_id = @top_unit
  AND @top_unit IS NOT NULL
  AND @top_unit <> ''
  AND @top_unit <> 'TODO_TOP_UNIT';

INSERT IGNORE INTO tmp_cleanup_meta_table_ids (table_id)
SELECT ts.TABLE_ID
FROM F_TABLE_STRUCT ts
WHERE ts.service_id = @top_unit
  AND @top_unit IS NOT NULL
  AND @top_unit <> ''
  AND @top_unit <> 'TODO_TOP_UNIT';

-- 清理前统计。
SELECT COUNT(*) AS matched_tables
FROM tmp_cleanup_meta_table_ids;

SELECT COUNT(DISTINCT rel.RELATION_ID) AS meta_relations
FROM F_META_RELATION rel
JOIN tmp_cleanup_meta_table_ids tid
  ON tid.table_id = rel.PARENT_TABLE_ID
  OR tid.table_id = rel.CHILD_TABLE_ID;

SELECT COUNT(*) AS meta_columns
FROM F_META_COLUMN col
WHERE col.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS meta_tables
FROM F_META_TABLE mt
WHERE mt.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS table_structs
FROM F_TABLE_STRUCT ts
WHERE ts.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS publish_logs
FROM f_table_publish_log pl
WHERE pl.Table_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS resource_module_designs
FROM F_MODULE_INFO mi
JOIN f_application_resources ar ON ar.APPLICATION_ID = mi.APPLICATION_ID
WHERE ar.resource_type = '1'
  AND ar.resource_id = @top_unit
  AND mi.MODULE_ID = CONCAT(mi.APPLICATION_ID, '_', ar.resource_id)
  AND mi.TABLE_DESIGN_JSON IS NOT NULL;

-- 清空资源模块上的数据库 ER 图缓存，避免前端从模块 tableDesign 读回已删除的元数据。
UPDATE F_MODULE_INFO mi
JOIN f_application_resources ar ON ar.APPLICATION_ID = mi.APPLICATION_ID
SET mi.TABLE_DESIGN_JSON = NULL,
    mi.last_updator = @cleanup_user,
    mi.LAST_UPDATE_TIME = NOW()
WHERE ar.resource_type = '1'
  AND ar.resource_id = @top_unit
  AND mi.MODULE_ID = CONCAT(mi.APPLICATION_ID, '_', ar.resource_id);

DELETE pl
FROM f_table_publish_log pl
WHERE pl.Table_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

DELETE rel
FROM F_META_RELATION rel
JOIN tmp_cleanup_meta_table_ids tid
  ON tid.table_id = rel.PARENT_TABLE_ID
  OR tid.table_id = rel.CHILD_TABLE_ID;

DELETE col
FROM F_META_COLUMN col
WHERE col.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

DELETE mt
FROM F_META_TABLE mt
WHERE mt.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

DELETE ts
FROM F_TABLE_STRUCT ts
WHERE ts.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

-- 清理后统计，正常应该都为 0。
SELECT COUNT(DISTINCT rel.RELATION_ID) AS remain_meta_relations
FROM F_META_RELATION rel
JOIN tmp_cleanup_meta_table_ids tid
  ON tid.table_id = rel.PARENT_TABLE_ID
  OR tid.table_id = rel.CHILD_TABLE_ID;

SELECT COUNT(*) AS remain_meta_columns
FROM F_META_COLUMN col
WHERE col.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS remain_meta_tables
FROM F_META_TABLE mt
WHERE mt.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS remain_table_structs
FROM F_TABLE_STRUCT ts
WHERE ts.TABLE_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

SELECT COUNT(*) AS remain_publish_logs
FROM f_table_publish_log pl
WHERE pl.Table_ID IN (SELECT table_id FROM tmp_cleanup_meta_table_ids);

COMMIT;
