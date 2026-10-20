-- 清理无代码映射且无数据的遗留物理列（2026-10-20）
-- 背景：bootstrap/createTables.sql 与开发库结构核对时发现以下列在 PO 代码中无任何映射
-- （蛇形/驼峰全量搜索 main+test 零引用），且开发库中全部 0 行非空，删除不丢数据。
-- 保留项（不在本脚本处理范围）：
--   f_application_template 整表保留；f_call_api_log.detail_logs 由 DbCallApiLogDao JDBC 直写，保留。
-- 注意：S09（20261002_application_release_schema.sql）审计白名单包含 f_application_version 的
--   这 5 列，删除后不影响其重跑（其逻辑是"存在白名单之外的列"才报错）。

ALTER TABLE `f_application_version`
    DROP COLUMN `SOURCE_TYPE`,
    DROP COLUMN `VERSION_TYPE`,
    DROP COLUMN `BACKUP_FILE_PATH`,
    DROP COLUMN `MERGE_STATUS`,
    DROP COLUMN `MERGE_TIME`;

ALTER TABLE `f_login_info` DROP COLUMN `APP_ID`;

ALTER TABLE `f_meta_table` DROP COLUMN `UPDATE_CHECK_TIMESTAMP`;

ALTER TABLE `f_meta_column` DROP COLUMN `WORKFLOW_VARIABLE_TYPE`;

ALTER TABLE `f_module_info` DROP COLUMN `PAGE_OPEN_TYPE`;
