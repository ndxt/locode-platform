-- 阶段 3/4 项目治理表最小模板
-- 这些表属于被研发项目应用库，不是 Locode 平台协议；表名和字段可按项目调整。
-- 不要在平台主库执行，也不要把真实凭据写入 flow/fixture。

CREATE TABLE IF NOT EXISTS dmp_meta_scan_run (
    scan_run_id          VARCHAR(64)  NOT NULL,
    job_run_id           VARCHAR(64)  NULL,
    source_id            VARCHAR(64)  NOT NULL,
    database_id          VARCHAR(128) NOT NULL,
    catalog_name         VARCHAR(128) NULL,
    schema_name          VARCHAR(128) NULL,
    object_pattern       VARCHAR(255) NULL,
    algorithm_version    VARCHAR(64)  NOT NULL,
    max_objects          INT          NULL,
    max_details          INT          NULL,
    dialect               VARCHAR(64)  NULL,
    object_total         INT          NULL,
    returned_count       INT          NULL,
    -- centit-persistence 将 Java boolean 持久化为 T/F；模板 flow 先转为数值 1/0。
    total_known          TINYINT      NOT NULL DEFAULT 0 COMMENT '数值布尔：1=true, 0=false',
    truncated            TINYINT      NOT NULL DEFAULT 0 COMMENT '数值布尔：1=true, 0=false',
    inaccessible_count   INT          NOT NULL DEFAULT 0,
    detail_truncated_count INT        NOT NULL DEFAULT 0,
    status                VARCHAR(32)  NOT NULL,
    safe_error_message   VARCHAR(1000) NULL,
    observed_at          DATETIME     NOT NULL,
    started_at            DATETIME     NULL,
    finished_at           DATETIME     NULL,
    PRIMARY KEY (scan_run_id),
    KEY idx_dmp_scan_source_time (source_id, observed_at)
);

CREATE TABLE IF NOT EXISTS dmp_meta_scan_issue (
    issue_id              VARCHAR(64)  NOT NULL,
    scan_run_id           VARCHAR(64)  NOT NULL,
    object_key             VARCHAR(255) NULL,
    object_name            VARCHAR(255) NULL,
    issue_part             VARCHAR(32)  NULL COMMENT 'object/columns/indexes/foreignKeys',
    issue_ordinal          INT          NULL,
    issue_type             VARCHAR(32)  NOT NULL,
    reason_code            VARCHAR(64)  NULL,
    safe_message           VARCHAR(1000) NULL,
    detail_json            JSON         NULL,
    observed_at            DATETIME     NULL,
    created_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (issue_id),
    UNIQUE KEY uk_dmp_scan_issue_run_id (scan_run_id, issue_id),
    KEY idx_dmp_scan_issue_run (scan_run_id, issue_part)
);

-- 不可变技术快照；definition_json 只保存脱敏后的结构，不保存连接串或样例数据。
-- 目录 flow 先写 scan run/current projection，M3.1 再补 snapshot 子 flow。
CREATE TABLE IF NOT EXISTS dmp_meta_object_snapshot (
    snapshot_id           VARCHAR(64)  NOT NULL,
    scan_run_id           VARCHAR(64)  NOT NULL,
    source_id             VARCHAR(64)  NOT NULL,
    object_key             VARCHAR(255) NOT NULL,
    object_type            VARCHAR(32)  NOT NULL,
    canonical_algorithm    VARCHAR(64)  NOT NULL DEFAULT 'canonical-json-v1',
    structure_hash         CHAR(64)     NULL,
    definition_json        JSON         NOT NULL,
    observed_at            DATETIME     NOT NULL,
    PRIMARY KEY (snapshot_id),
    UNIQUE KEY uk_dmp_snapshot_object (scan_run_id, object_key),
    KEY idx_dmp_snapshot_history (source_id, object_key, observed_at)
);

CREATE TABLE IF NOT EXISTS dmp_meta_table (
    source_id              VARCHAR(64)  NOT NULL,
    -- 建议使用 database/catalog/schema/type/name 的规范化键；长度不能按物理表名估计。
    -- 使用不超过 255 字符的规范化键；推荐把完整路径做 SHA-256（另存展示路径）。
    object_key             VARCHAR(255) NOT NULL,
    catalog_name           VARCHAR(128) NULL,
    schema_name            VARCHAR(128) NULL,
    object_name            VARCHAR(255) NOT NULL,
    object_type            VARCHAR(32)  NOT NULL,
    remarks                VARCHAR(1000) NULL,
    structure_hash         CHAR(64)     NULL,
    last_scan_run_id       VARCHAR(64)  NULL,
    observed_at            DATETIME     NULL,
    catalog_status         VARCHAR(32)  NOT NULL DEFAULT 'CURRENT',
    created_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (source_id, object_key),
    KEY idx_dmp_meta_table_name (source_id, object_name)
);

CREATE TABLE IF NOT EXISTS dmp_meta_column (
    source_id              VARCHAR(64)  NOT NULL,
    object_key             VARCHAR(255) NOT NULL,
    column_name            VARCHAR(255) NOT NULL,
    ordinal_position       INT          NULL,
    type_name              VARCHAR(128) NULL,
    jdbc_data_type         INT          NULL,
    length_or_precision    INT          NULL,
    nullable               TINYINT      NULL COMMENT '数值布尔：1=true, 0=false',
    default_value          VARCHAR(1000) NULL,
    remarks                VARCHAR(1000) NULL,
    structure_hash         CHAR(64)     NULL,
    last_scan_run_id       VARCHAR(64)  NULL,
    observed_at            DATETIME     NULL,
    business_name          VARCHAR(255) NULL,
    business_description   TEXT         NULL,
    sensitivity_level      VARCHAR(32)  NULL,
    PRIMARY KEY (source_id, object_key, column_name),
    KEY idx_dmp_meta_column_scan (source_id, last_scan_run_id)
);

CREATE TABLE IF NOT EXISTS dmp_meta_index (
    source_id              VARCHAR(64)  NOT NULL,
    object_key             VARCHAR(255) NOT NULL,
    index_name             VARCHAR(255) NOT NULL,
    is_unique              TINYINT      NOT NULL DEFAULT 0 COMMENT '数值布尔：1=true, 0=false',
    columns_json           JSON         NULL,
    structure_hash         CHAR(64)     NULL,
    last_scan_run_id       VARCHAR(64)  NULL,
    observed_at            DATETIME     NULL,
    PRIMARY KEY (source_id, object_key, index_name)
);

-- 复合索引的列顺序不能压缩在 JSON 摘要后丢失；一行对应一个 index ordinal。
CREATE TABLE IF NOT EXISTS dmp_meta_index_column (
    source_id          VARCHAR(64)  NOT NULL,
    object_key         VARCHAR(255) NOT NULL,
    index_name         VARCHAR(255) NOT NULL,
    ordinal_position   INT          NOT NULL,
    column_name        VARCHAR(255) NOT NULL,
    last_scan_run_id   VARCHAR(64)  NULL,
    observed_at        DATETIME     NULL,
    PRIMARY KEY (source_id, object_key, index_name, ordinal_position),
    KEY idx_dmp_index_column_scan (source_id, last_scan_run_id)
);

CREATE TABLE IF NOT EXISTS dmp_meta_relation (
    relation_id             VARCHAR(64)  NOT NULL,
    source_id               VARCHAR(64)  NOT NULL,
    relation_key            VARCHAR(255) NOT NULL,
    relation_type           VARCHAR(32)  NOT NULL,
    child_object_key        VARCHAR(255) NULL,
    child_column_name       VARCHAR(255) NULL,
    parent_object_key       VARCHAR(255) NULL,
    parent_column_name      VARCHAR(255) NULL,
    constraint_name         VARCHAR(255) NULL,
    confidence              DECIMAL(5,2) NULL,
    status                  VARCHAR(32)  NOT NULL DEFAULT 'OBSERVED',
    last_scan_run_id        VARCHAR(64)  NULL,
    observed_at             DATETIME     NULL,
    PRIMARY KEY (relation_id),
    UNIQUE KEY uk_dmp_relation (source_id, relation_key)
);

CREATE TABLE IF NOT EXISTS dmp_sql_definition (
    def_id                  VARCHAR(64)  NOT NULL,
    api_id                  VARCHAR(128) NULL,
    database_id             VARCHAR(128) NULL,
    sql_text                MEDIUMTEXT   NOT NULL,
    definition_version      VARCHAR(64)  NULL,
    status                  VARCHAR(32)  NOT NULL DEFAULT 'ACTIVE',
    updated_at              DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (def_id)
);

CREATE TABLE IF NOT EXISTS dmp_lineage_edge (
    edge_id                 VARCHAR(256) NOT NULL,
    lineage_run_id          VARCHAR(64)  NULL,
    job_run_id              VARCHAR(64)  NULL,
    source_database_id      VARCHAR(128) NULL,
    -- source_object/target_object 必须是项目约定的规范化对象键，而非裸表名。
    source_object           VARCHAR(512) NULL,
    target_object           VARCHAR(512) NULL,
    source_objects_json     JSON         NULL,
    target_objects_json     JSON         NULL,
    columns_json            JSON         NULL,
    warnings_json           JSON         NULL,
    -- 摘要字节门审计：超限降级时记录原始数组长度与截断标志，边级血缘不受影响。
    source_count            INT          NULL,
    target_count            INT          NULL,
    column_count            INT          NULL,
    summary_truncated       TINYINT      NULL,
    source_column           VARCHAR(255) NULL,
    target_column           VARCHAR(255) NULL,
    edge_type               VARCHAR(32)  NOT NULL,
    evidence_type           VARCHAR(32)  NOT NULL,
    confidence              DECIMAL(5,2) NULL,
    warning_text            VARCHAR(1000) NULL,
    depth_hint              INT          NULL,
    observed_at             DATETIME     NOT NULL,
    PRIMARY KEY (edge_id),
    KEY idx_dmp_lineage_source (source_object),
    KEY idx_dmp_lineage_target (target_object)
);

CREATE TABLE IF NOT EXISTS dmp_quality_rule (
    rule_id                 VARCHAR(64)  NOT NULL,
    rule_code               VARCHAR(128) NULL,
    target_object            VARCHAR(512) NULL,
    check_field             VARCHAR(255) NULL,
    rule_formula            VARCHAR(1000) NOT NULL,
    severity                VARCHAR(32)  NOT NULL DEFAULT 'WEAK',
    fail_action             VARCHAR(32)  NOT NULL DEFAULT 'ALERT',
    version_no              INT          NOT NULL DEFAULT 1,
    status                  VARCHAR(32)  NOT NULL DEFAULT 'ACTIVE',
    PRIMARY KEY (rule_id)
);

CREATE TABLE IF NOT EXISTS dmp_quality_run (
    quality_run_id          VARCHAR(64)  NOT NULL,
    job_run_id              VARCHAR(64)  NULL,
    business_date           DATE         NULL,
    target_object            VARCHAR(512) NULL,
    checked_rows            BIGINT       NOT NULL DEFAULT 0,
    passed_rows             BIGINT       NOT NULL DEFAULT 0,
    failed_rows             BIGINT       NOT NULL DEFAULT 0,
    score                   DECIMAL(8,4) NULL,
    status                  VARCHAR(32)  NOT NULL,
    fail_action             VARCHAR(32)  NULL,
    safe_error_message      VARCHAR(1000) NULL,
    started_at              DATETIME     NULL,
    finished_at             DATETIME     NULL,
    PRIMARY KEY (quality_run_id),
    KEY idx_dmp_quality_run_job (job_run_id, business_date)
);

CREATE TABLE IF NOT EXISTS dmp_quality_result (
    result_id               VARCHAR(128) NOT NULL,
    quality_run_id          VARCHAR(64)  NOT NULL,
    rule_id                 VARCHAR(64)  NOT NULL,
    target_object           VARCHAR(512) NULL,
    checked_rows            BIGINT       NOT NULL DEFAULT 0,
    passed_rows             BIGINT       NOT NULL DEFAULT 0,
    failed_rows             BIGINT       NOT NULL DEFAULT 0,
    pass_rate               DECIMAL(8,4) NULL,
    score                   DECIMAL(8,4) NULL,
    severity                VARCHAR(32)  NULL,
    fail_action             VARCHAR(32)  NULL,
    sample_json             JSON         NULL,
    warning_text            VARCHAR(1000) NULL,
    created_at              DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (result_id),
    UNIQUE KEY uk_dmp_quality_result (quality_run_id, rule_id)
);

-- 问题明细与逐规则汇总分离：一个规则在一次运行中可产生多条问题，
-- 不得把明细直接 merge 到 dmp_quality_result（该表每 quality_run_id+rule_id 只有一行）。
CREATE TABLE IF NOT EXISTS dmp_quality_issue (
    issue_id                VARCHAR(192) NOT NULL,
    quality_run_id          VARCHAR(64)  NOT NULL,
    rule_id                 VARCHAR(64)  NOT NULL,
    target_object           VARCHAR(512) NULL,
    row_locator             VARCHAR(255) NULL,
    safe_message            VARCHAR(1000) NULL,
    sample_json             JSON         NULL,
    created_at              DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (issue_id),
    KEY idx_dmp_quality_issue_run (quality_run_id, rule_id)
);
