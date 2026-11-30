-- Vastbase G100 / PostgreSQL mode, using the primary key name from the bootstrap schema.
ALTER TABLE f_flow_work_team
    DROP CONSTRAINT f_flow_work_team_pkey,
    ADD PRIMARY KEY (flow_inst_id, role_code, run_token, user_code);
