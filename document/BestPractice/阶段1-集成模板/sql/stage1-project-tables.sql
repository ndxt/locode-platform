-- 阶段1项目表模板：执行在应用库/显式治理库，不执行在 locode 主库。
-- 表名和字段可由项目调整；首次建立后再注册为 DataService 供 sqlQuery/sqlWrite 使用。

CREATE TABLE IF NOT EXISTS dmp_sync_run (
    run_id              varchar(64)  NOT NULL,
    pipeline_key        varchar(128) NOT NULL,
    business_date       date         NULL,
    trigger_type        varchar(32)  NULL,
    status              varchar(32)  NOT NULL,
    page_count          int          NOT NULL DEFAULT 0,
    input_rows          bigint       NOT NULL DEFAULT 0,
    output_rows         bigint       NOT NULL DEFAULT 0,
    failed_rows         bigint       NOT NULL DEFAULT 0,
    error_message       varchar(1000) NULL,
    started_at          datetime     NULL,
    finished_at         datetime     NULL,
    created_at          datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (run_id),
    KEY idx_dmp_sync_run_pipeline (pipeline_key, business_date, created_at)
);

CREATE TABLE IF NOT EXISTS dmp_sync_batch (
    run_id              varchar(64)  NOT NULL,
    page_no             int          NOT NULL,
    input_rows          int          NOT NULL DEFAULT 0,
    output_rows         int          NOT NULL DEFAULT 0,
    failed_rows         int          NOT NULL DEFAULT 0,
    status              varchar(32)  NOT NULL,
    error_message       varchar(1000) NULL,
    created_at          datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at         datetime     NULL,
    PRIMARY KEY (run_id, page_no)
);

CREATE TABLE IF NOT EXISTS dmp_sync_checkpoint (
    pipeline_key        varchar(128) NOT NULL,
    business_date       date         NOT NULL,
    last_watermark      datetime     NULL,
    upper_watermark     datetime     NULL,
    status              varchar(32)  NOT NULL,
    expected_version    bigint       NOT NULL DEFAULT 0,
    last_run_id         varchar(64)  NULL,
    row_count           bigint       NOT NULL DEFAULT 0,
    error_message       varchar(1000) NULL,
    created_at          datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (pipeline_key, business_date)
);

CREATE TABLE IF NOT EXISTS dmp_meta_database (
    database_id         varchar(128) NOT NULL,
    database_name       varchar(255) NULL,
    database_type       varchar(64)  NULL,
    environment         varchar(32)  NULL,
    owner_code          varchar(128) NULL,
    observed_at         datetime     NULL,
    structure_hash      varchar(128) NULL,
    sync_status         varchar(32)  NOT NULL,
    PRIMARY KEY (database_id)
);

CREATE TABLE IF NOT EXISTS dmp_meta_table (
    database_id         varchar(128) NOT NULL,
    schema_name         varchar(128) NOT NULL DEFAULT '',
    table_name          varchar(255) NOT NULL,
    table_type          varchar(32)  NULL,
    table_comment       varchar(1000) NULL,
    structure_hash      varchar(128) NULL,
    observed_at         datetime     NULL,
    sync_run_id         varchar(64)  NULL,
    sync_status         varchar(32)  NOT NULL,
    PRIMARY KEY (database_id, schema_name, table_name)
);

CREATE TABLE IF NOT EXISTS dmp_meta_column (
    database_id         varchar(128) NOT NULL,
    schema_name         varchar(128) NOT NULL DEFAULT '',
    table_name          varchar(255) NOT NULL,
    column_name         varchar(255) NOT NULL,
    ordinal_position    int          NULL,
    data_type           varchar(128) NULL,
    nullable            varchar(8)   NULL,
    default_value       varchar(1000) NULL,
    column_comment      varchar(1000) NULL,
    structure_hash      varchar(128) NULL,
    observed_at         datetime     NULL,
    sync_run_id         varchar(64)  NULL,
    PRIMARY KEY (database_id, schema_name, table_name, column_name)
);

CREATE TABLE IF NOT EXISTS dmp_meta_relation (
    database_id         varchar(128) NOT NULL,
    schema_name         varchar(128) NOT NULL DEFAULT '',
    relation_key        varchar(255) NOT NULL,
    parent_table        varchar(255) NOT NULL,
    child_table         varchar(255) NOT NULL,
    relation_type       varchar(32)  NULL,
    relation_detail     text         NULL,
    observed_at         datetime     NULL,
    sync_run_id         varchar(64)  NULL,
    PRIMARY KEY (database_id, schema_name, relation_key)
);

CREATE TABLE IF NOT EXISTS dmp_meta_sync_run (
    sync_run_id         varchar(64)  NOT NULL,
    database_id         varchar(128) NOT NULL,
    mode                varchar(32)  NOT NULL,
    status              varchar(32)  NOT NULL,
    structure_hash      varchar(128) NULL,
    observed_at         datetime     NULL,
    error_message       varchar(1000) NULL,
    started_at          datetime     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at         datetime     NULL,
    PRIMARY KEY (sync_run_id)
);

CREATE TABLE IF NOT EXISTS dmp_meta_diff (
    diff_id             varchar(64)  NOT NULL,
    sync_run_id         varchar(64)  NOT NULL,
    database_id         varchar(128) NOT NULL,
    object_type         varchar(32)  NOT NULL,
    object_key          varchar(512) NOT NULL,
    change_type         varchar(32)  NOT NULL,
    old_definition      text         NULL,
    new_definition      text         NULL,
    safety_class        varchar(32)  NOT NULL,
    status              varchar(32)  NOT NULL,
    PRIMARY KEY (diff_id),
    KEY idx_dmp_meta_diff_run (sync_run_id, status)
);

CREATE TABLE IF NOT EXISTS dmp_ddl_plan (
    plan_id             varchar(64)  NOT NULL,
    sync_run_id         varchar(64)  NOT NULL,
    target_database_id  varchar(128) NOT NULL,
    mode                varchar(32)  NOT NULL,
    ddl_text            text         NOT NULL,
    approval_status     varchar(32)  NOT NULL,
    approved_by         varchar(128) NULL,
    approved_at         datetime     NULL,
    execution_status    varchar(32)  NOT NULL,
    executed_at         datetime     NULL,
    verification_status varchar(32)  NULL,
    error_message       varchar(1000) NULL,
    PRIMARY KEY (plan_id)
);
