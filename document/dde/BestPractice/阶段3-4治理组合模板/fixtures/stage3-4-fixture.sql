-- 阶段 3/4 脱敏 MySQL 验收夹具
-- 前置：先执行 ../sql/stage3-4-project-tables.sql，并将这些表注册为项目 DataService。
-- 仅使用 dmp_fixture_* 名称；不要在生产库执行，也不要把真实凭据写入仓库。

DROP VIEW IF EXISTS dmp_fixture_orders_view;
DROP TABLE IF EXISTS dmp_fixture_dashboard;
DROP TABLE IF EXISTS dmp_fixture_report;
DROP TABLE IF EXISTS dmp_fixture_order_item;
DROP TABLE IF EXISTS dmp_fixture_orders;
DROP TABLE IF EXISTS dmp_fixture_quality_rows;

CREATE TABLE dmp_fixture_orders (
    order_id    VARCHAR(64)  NOT NULL,
    amount      DECIMAL(18,2) NOT NULL,
    updated_at  DATETIME     NOT NULL,
    PRIMARY KEY (order_id),
    KEY idx_fixture_orders_updated (updated_at),
    KEY idx_fixture_orders_amount_updated (amount, updated_at)
);

CREATE TABLE dmp_fixture_order_item (
    item_id     BIGINT       NOT NULL AUTO_INCREMENT,
    order_id    VARCHAR(64)  NOT NULL,
    amount      DECIMAL(18,2) NOT NULL,
    PRIMARY KEY (item_id),
    KEY idx_fixture_item_order (order_id),
    CONSTRAINT fk_fixture_item_order
        FOREIGN KEY (order_id) REFERENCES dmp_fixture_orders(order_id)
);

CREATE TABLE dmp_fixture_report (
    report_id   VARCHAR(64) NOT NULL,
    order_count INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (report_id)
);

CREATE TABLE dmp_fixture_dashboard (
    dashboard_id VARCHAR(64) NOT NULL,
    report_id    VARCHAR(64) NOT NULL,
    PRIMARY KEY (dashboard_id),
    KEY idx_fixture_dashboard_report (report_id)
);

CREATE VIEW dmp_fixture_orders_view AS
    SELECT order_id, amount, updated_at FROM dmp_fixture_orders;

-- 质量夹具刻意允许 order_id 为空，便于验证失败明细脱敏和弱规则告警。
CREATE TABLE dmp_fixture_quality_rows (
    row_id      BIGINT        NOT NULL,
    order_id    VARCHAR(64)   NULL,
    amount      DECIMAL(18,2) NOT NULL,
    updated_at  DATETIME      NOT NULL,
    PRIMARY KEY (row_id),
    KEY idx_fixture_quality_updated (updated_at)
);

INSERT INTO dmp_fixture_orders(order_id, amount, updated_at) VALUES
    ('O1', 100.00, '2026-08-08 08:00:00'),
    ('O2', 20.00,  '2026-08-08 08:01:00');

INSERT INTO dmp_fixture_quality_rows(row_id, order_id, amount, updated_at) VALUES
    (1, 'O1', 100.00, '2026-08-08 08:00:00'),
    (2, 'O2', -1.00,  '2026-08-08 08:01:00'),
    (3, NULL, 20.00,  '2026-08-08 08:02:00');

-- 以下写入项目治理表；若项目使用不同表名，可按同义字段改写。
INSERT INTO dmp_sql_definition(def_id, api_id, database_id, sql_text, status) VALUES
    ('def-select-1', 'api-demo', '{{businessDatabaseId}}',
     'select o.order_id, o.amount from dmp_fixture_orders o where o.updated_at >= :fromTime', 'ACTIVE'),
    ('def-load-1', 'api-demo', '{{businessDatabaseId}}',
     'insert into dmp_fixture_order_item(order_id, amount) select order_id, amount from dmp_fixture_orders', 'ACTIVE'),
    ('def-cte-1', 'api-demo', '{{businessDatabaseId}}',
     'with recent_orders as (select order_id from dmp_fixture_orders) select order_id from recent_orders', 'ACTIVE'),
    ('def-update-from-1', 'api-demo', '{{businessDatabaseId}}',
     'update dmp_fixture_report set order_count = 1 from dmp_fixture_orders', 'M3_MATRIX'),
    ('def-merge-1', 'api-demo', '{{businessDatabaseId}}',
     'merge into dmp_fixture_report r using dmp_fixture_orders o on r.report_id = o.order_id when matched then update set r.order_count = 1', 'M3_MATRIX'),
    ('def-insert-matrix-1', 'api-demo', '{{businessDatabaseId}}',
     'insert into dmp_fixture_order_item(order_id, amount) select order_id, amount from dmp_fixture_orders', 'M3_MATRIX'),
    ('def-insert-multi-1', 'api-demo', '{{businessDatabaseId}}',
     'insert into dmp_fixture_report(report_id) select o.order_id from dmp_fixture_orders o join dmp_fixture_order_item i on i.order_id = o.order_id', 'M3_MATRIX'),
    ('def-subquery-1', 'api-demo', '{{businessDatabaseId}}',
     'select x.order_id from (select order_id from dmp_fixture_orders) x where x.order_id is not null', 'M3_MATRIX'),
    ('def-star-1', 'api-demo', '{{businessDatabaseId}}',
     'select * from dmp_fixture_orders', 'M3_MATRIX'),
    ('def-invalid-1', 'api-demo', '{{businessDatabaseId}}',
     'select (dmp_fixture_orders.order_id from dmp_fixture_orders', 'M3_MATRIX')
ON DUPLICATE KEY UPDATE
    api_id = VALUES(api_id), database_id = VALUES(database_id),
    sql_text = VALUES(sql_text), status = VALUES(status);

INSERT INTO dmp_lineage_edge(
    edge_id, lineage_run_id, source_object, target_object,
    edge_type, evidence_type, observed_at
) VALUES
    ('e-orders-items', 'fixture-lineage', 'dmp_fixture_orders',
        'dmp_fixture_order_item', 'SQL_REFERENCE', 'FIXTURE', '2026-08-08 09:00:00'),
    ('e-items-report', 'fixture-lineage', 'dmp_fixture_order_item',
        'dmp_fixture_report', 'SQL_REFERENCE', 'FIXTURE', '2026-08-08 09:00:00'),
    ('e-report-dashboard', 'fixture-lineage', 'dmp_fixture_report',
        'dmp_fixture_dashboard', 'SQL_REFERENCE', 'FIXTURE', '2026-08-08 09:00:00'),
    ('e-dashboard-orders', 'fixture-lineage', 'dmp_fixture_dashboard',
        'dmp_fixture_orders', 'SQL_REFERENCE', 'FIXTURE', '2026-08-08 09:00:00')
ON DUPLICATE KEY UPDATE
    lineage_run_id = VALUES(lineage_run_id), observed_at = VALUES(observed_at);

INSERT INTO dmp_quality_rule(
    rule_id, rule_code, target_object, check_field, rule_formula,
    severity, fail_action, status
) VALUES
    ('amount-non-negative', 'AMOUNT_NON_NEGATIVE', 'dmp_fixture_quality_rows',
        'amount', 'checkValue >= 0', 'STRONG', 'ABORT', 'ACTIVE'),
    -- sqlQuery 的 JSON 结果按当前适配器使用驼峰属性，因此 check_field 使用 orderId。
    ('order-id-required', 'ORDER_ID_REQUIRED', 'dmp_fixture_quality_rows',
        'orderId', 'checkValue != null', 'WEAK', 'ALERT', 'ACTIVE')
ON DUPLICATE KEY UPDATE
    rule_code = VALUES(rule_code), target_object = VALUES(target_object),
    check_field = VALUES(check_field), rule_formula = VALUES(rule_formula),
    severity = VALUES(severity), fail_action = VALUES(fail_action), status = VALUES(status);
