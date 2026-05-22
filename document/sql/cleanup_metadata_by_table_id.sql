-- MySQL 8+
-- 一键清除给定元数据表 ID 的所有关联数据及本身。
--
-- 使用方式：
-- 1. 修改 @metadata_table_id 为 F_META_TABLE.TABLE_ID。
-- 2. 先执行到“清理前统计”确认范围。
-- 3. 确认无误后整段执行；如需预演，把最后的 COMMIT 改为 ROLLBACK。
--
-- 说明：
-- - 该脚本会删除同 table_id 的 F_TABLE_STRUCT 草稿和 f_table_publish_log 发布日志。
-- - 资源模块 TABLE_DESIGN_JSON 是按数据库资源整体保存的 JSON；为避免前端读回旧表，
--   脚本会清空该 table_id 所属数据库资源的模块图缓存，下一次打开会重新扫描/同步。
-- - 不会删除真实业务库里的物理表，也不会删除 f_data_service 数据库资源本身。

SET @metadata_table_id = 'TODO_TABLE_ID';
SET @cleanup_user = 'metadata_cleanup_sql';

START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS tmp_cleanup_meta_table_ids;
CREATE TEMPORARY TABLE tmp_cleanup_meta_table_ids (
  table_id VARCHAR(64) PRIMARY KEY
) ENGINE = MEMORY;

INSERT IGNORE INTO tmp_cleanup_meta_table_ids (table_id)
SELECT @metadata_table_id
WHERE @metadata_table_id IS NOT NULL
  AND @metadata_table_id <> ''
  AND @metadata_table_id <> 'TODO_TABLE_ID';

DROP TEMPORARY TABLE IF EXISTS tmp_cleanup_meta_service_ids;
CREATE TEMPORARY TABLE tmp_cleanup_meta_service_ids (
  service_id VARCHAR(64) PRIMARY KEY
) ENGINE = MEMORY;

INSERT IGNORE INTO tmp_cleanup_meta_service_ids (service_id)
SELECT mt.service_id
FROM F_META_TABLE mt
JOIN tmp_cleanup_meta_table_ids tid ON tid.table_id = mt.TABLE_ID;

INSERT IGNORE INTO tmp_cleanup_meta_service_ids (service_id)
SELECT ts.service_id
FROM F_TABLE_STRUCT ts
JOIN tmp_cleanup_meta_table_ids tid ON tid.table_id = ts.TABLE_ID;

-- 清理前统计。
SELECT COUNT(*) AS matched_tables
FROM tmp_cleanup_meta_table_ids;

SELECT COUNT(*) AS matched_services
FROM tmp_cleanup_meta_service_ids;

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
JOIN tmp_cleanup_meta_service_ids sid ON sid.service_id = ar.resource_id
WHERE ar.resource_type = '1'
  AND mi.MODULE_ID = CONCAT(mi.APPLICATION_ID, '_', ar.resource_id)
  AND mi.TABLE_DESIGN_JSON IS NOT NULL;

-- 清空该表所属数据库资源的 ER 图缓存，避免模块 tableDesign 缓存继续持有已删除表。
UPDATE F_MODULE_INFO mi
JOIN f_application_resources ar ON ar.APPLICATION_ID = mi.APPLICATION_ID
JOIN tmp_cleanup_meta_service_ids sid ON sid.service_id = ar.resource_id
SET mi.TABLE_DESIGN_JSON = NULL,
    mi.last_updator = @cleanup_user,
    mi.LAST_UPDATE_TIME = NOW()
WHERE ar.resource_type = '1'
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
