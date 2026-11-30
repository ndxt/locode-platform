-- MySQL 8: apply to the platform database before starting the updated backend.
-- RUN_TOKEN is already NOT NULL; widening the primary key preserves every existing row.
ALTER TABLE f_flow_work_team
    DROP PRIMARY KEY,
    ADD PRIMARY KEY (FLOW_INST_ID, ROLE_CODE, RUN_TOKEN, USER_CODE);
