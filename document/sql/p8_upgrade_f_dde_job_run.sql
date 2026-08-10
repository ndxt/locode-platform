-- 阶段0 S3：已有平台库的 JobRun 增量迁移。
-- 使用前提：已执行 p8_create_f_dde_job_run.sql；脚本通过 information_schema 检查后再执行 ALTER，允许重复执行。
-- 目标：补齐 dedupeKey 唯一约束和 progress CAS 版本列。

SET @job_run_table_exists := (
    SELECT COUNT(*)
    FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name = 'f_dde_job_run'
);
SET @missing_dedupe_column := (
    SELECT COUNT(*) = 0
    FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'f_dde_job_run' AND column_name = 'DEDUPE_KEY'
);
SET @sql := IF(@job_run_table_exists = 0,
    'SELECT 1',
    IF(@missing_dedupe_column,
        'ALTER TABLE `f_dde_job_run` ADD COLUMN `DEDUPE_KEY` varchar(255) DEFAULT NULL COMMENT ''一次逻辑触发的幂等键''',
        'SELECT 1'));
PREPARE dde_job_run_stmt FROM @sql;
EXECUTE dde_job_run_stmt;
DEALLOCATE PREPARE dde_job_run_stmt;

SET @missing_progress_version := (
    SELECT COUNT(*) = 0
    FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'f_dde_job_run' AND column_name = 'PROGRESS_VERSION'
);
SET @sql := IF(@job_run_table_exists = 0,
    'SELECT 1',
    IF(@missing_progress_version,
        'ALTER TABLE `f_dde_job_run` ADD COLUMN `PROGRESS_VERSION` bigint NOT NULL DEFAULT 0 COMMENT ''进度乐观锁版本号''',
        'SELECT 1'));
PREPARE dde_job_run_stmt FROM @sql;
EXECUTE dde_job_run_stmt;
DEALLOCATE PREPARE dde_job_run_stmt;

SET @missing_dedupe_index := (
    SELECT COUNT(*) = 0
    FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'f_dde_job_run' AND index_name = 'uk_dedupe_key'
);
SET @sql := IF(@job_run_table_exists = 0,
    'SELECT 1',
    IF(@missing_dedupe_index,
        'ALTER TABLE `f_dde_job_run` ADD UNIQUE KEY `uk_dedupe_key` (`DEDUPE_KEY`)',
        'SELECT 1'));
PREPARE dde_job_run_stmt FROM @sql;
EXECUTE dde_job_run_stmt;
DEALLOCATE PREPARE dde_job_run_stmt;

-- 阶段2 JobRun 分页查询：按租户/API/状态/业务日期过滤并按创建时间排序。
-- 该索引由 100K 真实 JobRun EXPLAIN 证实需要；重复执行无副作用。
SET @missing_query_index := (
    SELECT COUNT(*) = 0
    FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'f_dde_job_run'
      AND index_name = 'idx_top_api_state_date'
);
SET @sql := IF(@job_run_table_exists = 0,
    'SELECT 1',
    IF(@missing_query_index,
        'ALTER TABLE `f_dde_job_run` ADD KEY `idx_top_api_state_date` (`TOP_UNIT`, `OPT_API_ID`, `JOB_STATE`, `BUSINESS_DATE`, `CREATE_TIME`)',
        'SELECT 1'));
PREPARE dde_job_run_stmt FROM @sql;
EXECUTE dde_job_run_stmt;
DEALLOCATE PREPARE dde_job_run_stmt;

-- 迁移验收：
-- SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE FROM information_schema.columns
-- WHERE table_schema = DATABASE() AND table_name = 'f_dde_job_run'
-- AND column_name IN ('DEDUPE_KEY', 'PROGRESS_VERSION');
-- SHOW INDEX FROM `f_dde_job_run` WHERE Key_name = 'uk_dedupe_key';
-- SHOW INDEX FROM `f_dde_job_run` WHERE Key_name = 'idx_top_api_state_date';
