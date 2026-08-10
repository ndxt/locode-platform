-- 阶段0：数据中台作业运行实例表 f_dde_job_run
-- 用途：记录每次作业（DDE API 作为作业）运行的状态/依赖/进度。
-- 存储：平台主库 MySQL（与 f_opt_api_info 同库）；与 CallApiLog（ES，执行明细）通过 RUN_ID 关联。
-- 风格：参照 f_opt_api_info（字段业务关键字段大写、标准列小写、utf8mb4）。

CREATE TABLE IF NOT EXISTS `f_dde_job_run` (
    `RUN_ID` varchar(32) NOT NULL COMMENT '作业运行实例ID（= CallApiLog.runId）',
    `OPT_API_ID` varchar(32) NOT NULL COMMENT '作业API ID（关联 f_opt_api_info.OPT_API_ID）',
    `DEDUPE_KEY` varchar(255) DEFAULT NULL COMMENT '一次逻辑触发的幂等键',
    `TOP_UNIT` varchar(32) DEFAULT NULL COMMENT '所属租户',
    `APPLICATION_ID` varchar(64) DEFAULT NULL COMMENT '关联应用ID',
    `BUSINESS_DATE` date DEFAULT NULL COMMENT '业务日期（补数据/依赖对齐用）',
    `JOB_STATE` varchar(16) NOT NULL COMMENT '作业状态：PENDING/RUNNING/SUCCESS/FAILED/CANCELLED',
    `TRIGGER_TYPE` varchar(16) NOT NULL COMMENT '触发类型：CRON/MANUAL/UPSTREAM/BACKFILL/RETRY',
    `PARENT_RUN_ID` varchar(32) DEFAULT NULL COMMENT '触发本作业的上游运行实例ID（DAG依赖链）',
    `RETRY_ATTEMPT` int DEFAULT 0 COMMENT '重试次数（0=首次执行）',
    `NEXT_RETRY_TIME` datetime DEFAULT NULL COMMENT '下次重试到点时间（RETRY PENDING 用；NULL=立即可消费）',
    `PROGRESS_JSON` longtext COMMENT '进度/水位/自定义变量（JSON，供 jobContext 算子读写）',
    `PROGRESS_VERSION` bigint NOT NULL DEFAULT 0 COMMENT '进度乐观锁版本号',
    `ERROR_MESSAGE` varchar(1024) DEFAULT NULL COMMENT '错误信息',
    `BEGIN_TIME` datetime DEFAULT NULL COMMENT '开始时间',
    `END_TIME` datetime DEFAULT NULL COMMENT '结束时间',
    `creator` varchar(32) DEFAULT NULL COMMENT '创建人',
    `last_updator` varchar(32) DEFAULT NULL COMMENT '更新人',
    `CREATE_TIME` datetime DEFAULT NULL COMMENT '创建时间',
    `LAST_UPDATE_TIME` datetime DEFAULT NULL COMMENT '更新时间',
    PRIMARY KEY (`RUN_ID`),
    UNIQUE KEY `uk_dedupe_key` (`DEDUPE_KEY`),
    KEY `idx_opt_api_state` (`OPT_API_ID`, `JOB_STATE`),
    KEY `idx_parent_run` (`PARENT_RUN_ID`),
    KEY `idx_top_state` (`TOP_UNIT`, `JOB_STATE`),
    KEY `idx_top_api_state_date` (`TOP_UNIT`, `OPT_API_ID`, `JOB_STATE`, `BUSINESS_DATE`, `CREATE_TIME`),
    KEY `idx_business_date` (`BUSINESS_DATE`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 升级（阶段0 P0-4 重试持久化）：已建环境执行下式加列（项目未上线也可直接重建表）
-- ALTER TABLE `f_dde_job_run` ADD COLUMN `NEXT_RETRY_TIME` datetime DEFAULT NULL COMMENT '下次重试到点时间（RETRY PENDING 用；NULL=立即可消费）';
-- 升级（阶段0 S3 幂等与 progress CAS）：旧库按实际字段检查后执行，重复执行前先确认列/索引存在。
-- ALTER TABLE `f_dde_job_run` ADD COLUMN `DEDUPE_KEY` varchar(255) DEFAULT NULL COMMENT '一次逻辑触发的幂等键';
-- ALTER TABLE `f_dde_job_run` ADD COLUMN `PROGRESS_VERSION` bigint NOT NULL DEFAULT 0 COMMENT '进度乐观锁版本号';
-- ALTER TABLE `f_dde_job_run` ADD UNIQUE KEY `uk_dedupe_key` (`DEDUPE_KEY`);
