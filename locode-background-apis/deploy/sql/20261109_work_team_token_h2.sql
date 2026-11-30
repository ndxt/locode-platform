-- Existing local H2 databases: run with the backend stopped.
ALTER TABLE f_flow_work_team DROP PRIMARY KEY;
ALTER TABLE f_flow_work_team ADD PRIMARY KEY (flow_inst_id, role_code, run_token, user_code);
