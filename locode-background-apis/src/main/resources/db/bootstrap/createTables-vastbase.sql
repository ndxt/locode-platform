-- Vastbase PG final schema, derived from the cloud-v0.1.70 MySQL final schema.

-- Unquoted lowercase identifiers; JSON remains text. No historical migrations.

CREATE TABLE f_api_client (
  client_id varchar(32) NOT NULL,
  client_secret_hash varchar(128) NOT NULL,
  application_id varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  client_name varchar(64) DEFAULT NULL,
  bound_role_code varchar(32) NOT NULL,
  status varchar(1) DEFAULT 'T',
  create_time timestamp without time zone DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  client_desc varchar(1000) DEFAULT NULL,
  PRIMARY KEY (client_id)
);

CREATE TABLE f_application_document (
  doc_id varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  module_id varchar(32) DEFAULT NULL,
  doc_type varchar(16) NOT NULL,
  doc_name varchar(100) DEFAULT NULL,
  doc_summary varchar(200) DEFAULT NULL,
  doc_content text,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  is_deleted varchar(1) NOT NULL DEFAULT 'F',
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (doc_id)
);

CREATE INDEX f_application_document_ind_app_module ON f_application_document (application_id,module_id);

CREATE TABLE f_application_import_mapping (
  mapping_id char(22) NOT NULL,
  target_top_unit varchar(32) NOT NULL,
  target_application_id varchar(32) NOT NULL,
  target_project_identity char(22) NOT NULL,
  source_project_identity char(22) NOT NULL,
  object_kind varchar(32) NOT NULL,
  portable_key varchar(128) NOT NULL,
  source_key_json text NOT NULL,
  target_id varchar(128) NOT NULL,
  target_key_json text NOT NULL,
  mapping_mode varchar(16) NOT NULL,
  last_source_digest char(64) NOT NULL,
  last_imported_target_digest char(64) NOT NULL,
  last_operation_id char(22) NOT NULL,
  create_time timestamp without time zone NOT NULL,
  last_update_time timestamp without time zone NOT NULL,
  PRIMARY KEY (mapping_id),
  CONSTRAINT f_application_import_mapping_ck_import_mapping_mode CHECK ((mapping_mode in ('CREATED','BOUND')))
);

CREATE UNIQUE INDEX f_application_import_mapping_uk_import_source ON f_application_import_mapping (target_top_unit,target_application_id,source_project_identity,object_kind,portable_key);

CREATE INDEX f_application_import_mapping_idx_import_target ON f_application_import_mapping (target_top_unit,target_application_id,object_kind,target_id);

CREATE TABLE f_application_info (
  application_id varchar(32) NOT NULL,
  app_name varchar(200) NOT NULL,
  top_unit varchar(32) NOT NULL,
  app_status varchar(1) DEFAULT NULL,
  app_type varchar(16) NOT NULL,
  git_config text,
  im_group_id varchar(32) DEFAULT NULL,
  logo_file_id varchar(32) DEFAULT NULL,
  app_set_up text,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  application_desc varchar(200) DEFAULT NULL,
  project_identity char(22) DEFAULT NULL,
  git_config_revision bigint NOT NULL DEFAULT '0',
  project_revision bigint NOT NULL DEFAULT '0',
  generation bigint NOT NULL DEFAULT '0',
  PRIMARY KEY (application_id)
);

CREATE UNIQUE INDEX f_application_info_uk_application_project_identity ON f_application_info (project_identity);

CREATE TABLE f_application_resources (
  application_id varchar(32) NOT NULL,
  resource_id varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  resource_type varchar(1) NOT NULL,
  association_type varchar(1) NOT NULL,
  allot_time timestamp without time zone DEFAULT NULL,
  allot_user varchar(32) NOT NULL,
  as_default varchar(1) DEFAULT NULL,
  PRIMARY KEY (application_id,resource_id)
);

CREATE TABLE f_application_template (
  template_id varchar(32) NOT NULL,
  template_name varchar(500) NOT NULL,
  template_type varchar(4) NOT NULL,
  template_tags text,
  template_memo text,
  picture_file_id varchar(64) DEFAULT NULL,
  template_status varchar(1) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  reviewer varchar(32) DEFAULT NULL,
  review_time timestamp without time zone DEFAULT NULL,
  review_comments text,
  last_update_time timestamp(3) without time zone DEFAULT NULL,
  rel_application_id varchar(32) DEFAULT NULL,
  git_url varchar(2048) DEFAULT NULL,
  git_access_token text,
  git_info_branch varchar(255) DEFAULT NULL,
  PRIMARY KEY (template_id),
  CONSTRAINT uk_template_application UNIQUE (rel_application_id)
);

CREATE TABLE f_application_version (
  app_version_id varchar(32) NOT NULL,
  application_id varchar(32) DEFAULT NULL,
  version_label varchar(200) DEFAULT NULL,
  git_commit_id varchar(64) DEFAULT NULL,
  note_info varchar(2000) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  project_identity char(32) DEFAULT NULL,
  format_version int DEFAULT NULL,
  content_digest char(64) DEFAULT NULL,
  repository_key char(64) DEFAULT NULL,
  tag_name varchar(255) DEFAULT NULL,
  tag_object_id varchar(64) DEFAULT NULL,
  release_state varchar(16) DEFAULT NULL,
  operation_id char(32) DEFAULT NULL,
  release_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (app_version_id),
  CONSTRAINT f_application_version_ck_version_release_state CHECK (((release_state is null) or (release_state in ('PREPARING','SYNC_PENDING','RELEASED','FAILED'))))
);

CREATE UNIQUE INDEX f_application_version_uk_version_label ON f_application_version (top_unit,application_id,version_label);

CREATE UNIQUE INDEX f_application_version_uk_version_operation ON f_application_version (operation_id);

CREATE UNIQUE INDEX f_application_version_uk_version_tag ON f_application_version (project_identity,tag_name);

CREATE INDEX f_application_version_idx_version_project_state ON f_application_version (top_unit,application_id,release_state,create_time);

CREATE TABLE f_application_version_operation (
  operation_id char(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  project_identity char(32) NOT NULL,
  operation_type varchar(16) NOT NULL,
  idempotency_key varchar(64) NOT NULL,
  request_fingerprint char(64) NOT NULL,
  operation_state varchar(16) NOT NULL,
  operation_phase varchar(32) NOT NULL,
  expected_revision bigint NOT NULL,
  expected_generation bigint NOT NULL,
  expected_head varchar(64) DEFAULT NULL,
  content_digest char(64) DEFAULT NULL,
  artifact_key varchar(255) DEFAULT NULL,
  protection_artifact_key varchar(255) DEFAULT NULL,
  frozen_input_json text,
  checkpoint_json text,
  result_json text,
  error_code varchar(64) DEFAULT NULL,
  error_detail varchar(2000) DEFAULT NULL,
  create_time timestamp without time zone NOT NULL,
  last_update_time timestamp without time zone NOT NULL,
  creator varchar(32) NOT NULL,
  last_operator varchar(32) NOT NULL,
  PRIMARY KEY (operation_id),
  CONSTRAINT f_application_version_operation_ck_operation_phase CHECK ((operation_phase in ('PREPARED','ARTIFACT_READY','DB_APPLIED','LOCAL_COMMITTED','TAG_CREATED','BRANCH_PUSHED','TAG_PUSHED','REMOTE_VERIFIED','COMPLETED'))),
  CONSTRAINT f_application_version_operation_ck_operation_revision CHECK (((expected_revision >= 0) and (expected_generation >= 0))),
  CONSTRAINT f_application_version_operation_ck_operation_state CHECK ((operation_state in ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED'))),
  CONSTRAINT f_application_version_operation_ck_operation_type CHECK ((operation_type in ('SNAPSHOT','RESTORE','RELEASE','IMPORT','GIT_SYNC')))
);

CREATE UNIQUE INDEX f_application_version_operation_uk_operation_idempotency ON f_application_version_operation (top_unit,application_id,idempotency_key);

CREATE INDEX f_application_version_operation_idx_operation_project_state ON f_application_version_operation (top_unit,application_id,operation_state,create_time);

CREATE TABLE f_call_api_log (
  log_id varchar(32) NOT NULL,
  opt_api_id varchar(32) DEFAULT NULL,
  module_id varchar(64) DEFAULT NULL,
  application_id varchar(64) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  request_ip varchar(64) DEFAULT NULL,
  request_params text,
  run_begin_time timestamp(3) without time zone DEFAULT NULL,
  run_during_time int DEFAULT NULL,
  run_type varchar(16) DEFAULT NULL,
  runner varchar(64) DEFAULT NULL,
  other_message text,
  error_pieces int DEFAULT NULL,
  success_pieces int DEFAULT NULL,
  api_type int DEFAULT NULL,
  run_id varchar(64) DEFAULT NULL,
  node_count bigint DEFAULT NULL,
  node_outcome_count bigint DEFAULT NULL,
  node_success_pieces bigint DEFAULT NULL,
  node_error_pieces bigint DEFAULT NULL,
  node_success_count bigint DEFAULT NULL,
  node_error_count bigint DEFAULT NULL,
  node_warning_count bigint DEFAULT NULL,
  warning_pieces bigint DEFAULT NULL,
  cancelled char(1) DEFAULT 'F',
  deadline_exceeded char(1) DEFAULT 'F',
  limit_exceeded char(1) DEFAULT 'F',
  detail_logs text,
  PRIMARY KEY (log_id)
);

CREATE INDEX f_call_api_log_idx_apilog_top_time ON f_call_api_log (top_unit,run_begin_time);

CREATE INDEX f_call_api_log_idx_apilog_app_time ON f_call_api_log (application_id,run_begin_time);

CREATE INDEX f_call_api_log_idx_apilog_api_time ON f_call_api_log (opt_api_id,run_begin_time);

CREATE INDEX f_call_api_log_idx_apilog_run_id ON f_call_api_log (run_id);

CREATE TABLE f_data_catalog (
  catalog_code varchar(32) NOT NULL,
  catalog_name varchar(64) NOT NULL,
  catalog_style varchar(1) NOT NULL,
  catalog_type varchar(1) NOT NULL,
  catalog_desc varchar(256) DEFAULT NULL,
  field_desc varchar(1024) DEFAULT NULL,
  need_cache varchar(1) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  opt_type varchar(64) DEFAULT NULL,
  create_time date DEFAULT NULL,
  last_update_time date DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (catalog_code)
);

CREATE TABLE f_data_check_rule (
  rule_id varchar(32) NOT NULL,
  top_unit varchar(32) DEFAULT NULL,
  rule_type varchar(10) DEFAULT NULL,
  rule_name varchar(64) DEFAULT NULL,
  rule_formula varchar(1000) DEFAULT NULL,
  rule_param_sum int DEFAULT NULL,
  rule_param_desc varchar(2000) DEFAULT NULL,
  fault_message varchar(50) DEFAULT NULL,
  rule_desc varchar(500) DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (rule_id)
);

CREATE TABLE f_data_dictionary (
  catalog_code varchar(32) NOT NULL,
  data_code varchar(64) NOT NULL,
  parent_code varchar(32) DEFAULT NULL,
  extra_code varchar(64) DEFAULT NULL,
  data_status varchar(1) DEFAULT NULL,
  data_value varchar(2048) DEFAULT NULL,
  data_style varchar(1) DEFAULT NULL,
  data_desc varchar(256) DEFAULT NULL,
  data_order bigint DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (catalog_code,data_code)
);

CREATE TABLE f_data_service (
  service_id varchar(32) NOT NULL,
  service_name varchar(100) DEFAULT NULL,
  top_unit varchar(32) NOT NULL,
  service_type varchar(1) DEFAULT NULL,
  service_url varchar(1000) DEFAULT NULL,
  username varchar(100) DEFAULT NULL,
  password varchar(100) DEFAULT NULL,
  ext_props text,
  service_desc varchar(500) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  PRIMARY KEY (service_id)
);

CREATE TABLE f_dde_job_run (
  run_id varchar(32) NOT NULL,
  opt_api_id varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  application_id varchar(64) DEFAULT NULL,
  business_date timestamp without time zone NOT NULL,
  job_state varchar(16) DEFAULT NULL,
  trigger_type varchar(16) DEFAULT NULL,
  parent_run_id varchar(32) DEFAULT NULL,
  retry_attempt int DEFAULT NULL,
  progress_json text,
  error_message varchar(1024) DEFAULT NULL,
  begin_time timestamp without time zone DEFAULT NULL,
  end_time timestamp without time zone DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  next_retry_time timestamp without time zone DEFAULT NULL,
  dedupe_key varchar(255) DEFAULT NULL,
  progress_version bigint NOT NULL DEFAULT '0',
  PRIMARY KEY (run_id)
);

CREATE UNIQUE INDEX f_dde_job_run_uk_dedupe_key ON f_dde_job_run (dedupe_key);

CREATE INDEX f_dde_job_run_idx_opt_api_state ON f_dde_job_run (opt_api_id,job_state);

CREATE INDEX f_dde_job_run_idx_parent_run ON f_dde_job_run (parent_run_id);

CREATE INDEX f_dde_job_run_idx_top_state ON f_dde_job_run (top_unit,job_state);

CREATE INDEX f_dde_job_run_idx_top_api_state_date ON f_dde_job_run (top_unit,opt_api_id,job_state,business_date,create_time);

CREATE INDEX f_dde_job_run_idx_business_date ON f_dde_job_run (business_date);

CREATE TABLE f_develop_task_info (
  task_id varchar(32) NOT NULL,
  task_title varchar(100) DEFAULT NULL,
  task_content text,
  task_officer varchar(32) DEFAULT NULL,
  task_reporter varchar(32) DEFAULT NULL,
  assign_time timestamp without time zone DEFAULT NULL,
  workload bigint DEFAULT NULL,
  deadline_time timestamp without time zone DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  user_code varchar(32) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  module_id varchar(64) DEFAULT NULL,
  opt_method varchar(64) DEFAULT NULL,
  task_state varchar(1) DEFAULT NULL,
  estimate_workload bigint DEFAULT NULL,
  task_class varchar(1) DEFAULT NULL,
  task_priority varchar(1) DEFAULT NULL,
  PRIMARY KEY (task_id)
);

CREATE TABLE f_develop_task_log (
  log_id varchar(32) NOT NULL,
  task_id varchar(32) NOT NULL,
  application_id varchar(32) DEFAULT NULL,
  log_content text,
  log_type varchar(1) DEFAULT NULL,
  log_time timestamp without time zone DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  user_code varchar(32) DEFAULT NULL,
  workload bigint DEFAULT NULL,
  calc_workload int DEFAULT NULL,
  confirm_workload int DEFAULT NULL,
  PRIMARY KEY (log_id)
);

CREATE TABLE f_file_backup_info (
  backup_id varchar(32) NOT NULL,
  application_id varchar(32) DEFAULT NULL,
  dest_path varchar(300) DEFAULT NULL,
  begin_time timestamp without time zone DEFAULT NULL,
  end_time timestamp without time zone DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  complete_time timestamp without time zone DEFAULT NULL,
  file_count int DEFAULT NULL,
  success_count int DEFAULT NULL,
  error_count int DEFAULT NULL,
  PRIMARY KEY (backup_id)
);

CREATE TABLE f_file_backup_list (
  backup_id varchar(32) NOT NULL,
  file_id varchar(32) NOT NULL,
  backup_status varchar(1) DEFAULT NULL,
  PRIMARY KEY (backup_id,file_id)
);

CREATE TABLE f_file_download_auth (
  file_id varchar(32) NOT NULL,
  user_code varchar(32) NOT NULL,
  auth_time timestamp without time zone NOT NULL,
  author varchar(32) DEFAULT NULL,
  auth_desc varchar(200) DEFAULT NULL,
  PRIMARY KEY (file_id,user_code)
);

CREATE TABLE f_file_folder_info (
  folder_id varchar(32) NOT NULL,
  library_id varchar(32) NOT NULL,
  folder_name varchar(255) NOT NULL,
  parent_folder varchar(32) NOT NULL,
  read_power varchar(4) NOT NULL,
  write_power varchar(4) NOT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (folder_id)
);

CREATE TABLE f_file_info (
  file_id varchar(32) NOT NULL,
  file_md5 varchar(32) DEFAULT NULL,
  file_name varchar(200) DEFAULT NULL,
  top_unit varchar(32) NOT NULL,
  library_id varchar(32) DEFAULT NULL,
  folder_id varchar(32) DEFAULT NULL,
  file_catalog varchar(1) DEFAULT NULL,
  file_type varchar(32) DEFAULT NULL,
  file_desc varchar(200) DEFAULT NULL,
  file_state varchar(1) DEFAULT NULL,
  file_size bigint DEFAULT NULL,
  download_times bigint DEFAULT NULL,
  module_id varchar(64) DEFAULT NULL,
  opt_tag varchar(200) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp(3) without time zone DEFAULT NULL,
  file_owner varchar(32) DEFAULT NULL,
  file_unit varchar(32) DEFAULT NULL,
  preview_file_md5 varchar(36) DEFAULT NULL,
  preview_type varchar(8) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (file_id)
);

CREATE TABLE f_file_library_info (
  library_id varchar(32) NOT NULL,
  library_name varchar(255) DEFAULT NULL,
  library_type varchar(1) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  own_unit varchar(32) DEFAULT NULL,
  own_user varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  is_deleted varchar(1) DEFAULT NULL,
  PRIMARY KEY (library_id)
);

CREATE TABLE f_file_store_info (
  file_md5 varchar(32) NOT NULL,
  file_store_path varchar(200) DEFAULT NULL,
  file_size bigint DEFAULT NULL,
  file_reference_count bigint DEFAULT NULL,
  is_temp varchar(1) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (file_md5)
);

CREATE TABLE f_flow_define (
  flow_code varchar(32) NOT NULL,
  flow_version bigint NOT NULL,
  flow_name varchar(120) DEFAULT NULL,
  flow_class varchar(4) DEFAULT NULL,
  flow_publish_time timestamp without time zone DEFAULT NULL,
  flow_state varchar(1) DEFAULT NULL,
  flow_json_desc text,
  time_limit varchar(200) DEFAULT NULL,
  expire_opt varchar(1) DEFAULT NULL,
  expire_call_api varchar(32) DEFAULT NULL,
  top_unit varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  module_id varchar(32) NOT NULL,
  warning_param varchar(200) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  first_node_id varchar(32) DEFAULT NULL,
  flow_tag varchar(256) DEFAULT NULL,
  flow_desc varchar(500) DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  is_deleted char(1) DEFAULT 'F',
  PRIMARY KEY (flow_code,flow_version)
);

CREATE TABLE f_flow_event_info (
  flow_event_id varchar(32) NOT NULL,
  flow_inst_id varchar(32) NOT NULL,
  sender_user varchar(32) DEFAULT NULL,
  event_name varchar(64) NOT NULL,
  event_param varchar(2000) DEFAULT NULL,
  receive_time timestamp without time zone DEFAULT NULL,
  opt_time timestamp without time zone DEFAULT NULL,
  opt_state varchar(1) NOT NULL,
  opt_result varchar(2000) DEFAULT NULL,
  PRIMARY KEY (flow_event_id)
);

CREATE INDEX f_flow_event_info_idx_flow_event_inst ON f_flow_event_info (flow_inst_id);

CREATE TABLE f_flow_instance (
  flow_inst_id varchar(32) NOT NULL,
  flow_version bigint NOT NULL,
  flow_code varchar(32) NOT NULL,
  flow_opt_name varchar(1000) DEFAULT NULL,
  flow_opt_id varchar(200) DEFAULT NULL,
  flow_opt_tag varchar(500) DEFAULT NULL,
  inst_state varchar(1) DEFAULT NULL,
  is_sub_inst varchar(1) DEFAULT NULL,
  pre_inst_id varchar(32) DEFAULT NULL,
  pre_node_inst_id varchar(32) DEFAULT NULL,
  unit_code varchar(32) DEFAULT NULL,
  user_code varchar(32) DEFAULT NULL,
  flow_group_id varchar(32) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  module_id varchar(32) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  timer_status varchar(1) DEFAULT NULL,
  warning_time timestamp without time zone DEFAULT NULL,
  deadline_time timestamp without time zone DEFAULT NULL,
  pause_time timestamp without time zone DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  archived varchar(1) DEFAULT '0',
  PRIMARY KEY (flow_inst_id)
);

CREATE INDEX f_flow_instance_idx_inst_todo ON f_flow_instance (top_unit,inst_state);

CREATE INDEX f_flow_instance_idx_inst_opt_tag ON f_flow_instance (flow_opt_tag,top_unit);

CREATE TABLE f_flow_node_info (
  node_id varchar(32) NOT NULL,
  flow_code varchar(32) DEFAULT NULL,
  flow_version bigint DEFAULT NULL,
  node_code varchar(64) DEFAULT NULL,
  stage_code varchar(32) DEFAULT NULL,
  node_type varchar(1) DEFAULT NULL,
  node_name varchar(120) DEFAULT NULL,
  opt_type varchar(1) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  module_id varchar(32) DEFAULT NULL,
  opt_code varchar(64) DEFAULT NULL,
  opt_param varchar(2000) DEFAULT NULL,
  sub_flow_code varchar(64) DEFAULT NULL,
  notice_type varchar(16) DEFAULT NULL,
  notice_message varchar(1000) DEFAULT NULL,
  role_type varchar(8) DEFAULT NULL,
  role_code varchar(32) DEFAULT NULL,
  unit_exp varchar(128) DEFAULT NULL,
  power_exp varchar(512) DEFAULT NULL,
  multi_inst_type varchar(1) DEFAULT NULL,
  multi_inst_param varchar(512) DEFAULT NULL,
  converge_type varchar(1) DEFAULT NULL,
  converge_param varchar(64) DEFAULT NULL,
  node_desc varchar(500) DEFAULT NULL,
  limit_type varchar(1) DEFAULT NULL,
  time_limit varchar(200) DEFAULT NULL,
  inherit_type varchar(1) DEFAULT NULL,
  inherit_node_code varchar(20) DEFAULT NULL,
  expire_opt varchar(1) DEFAULT NULL,
  warning_param varchar(200) DEFAULT NULL,
  notice_user_exp varchar(512) DEFAULT NULL,
  expire_call_api varchar(32) DEFAULT NULL,
  PRIMARY KEY (node_id)
);

CREATE TABLE f_flow_node_instance (
  node_inst_id varchar(32) NOT NULL,
  flow_inst_id varchar(32) NOT NULL,
  node_id varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  start_time timestamp without time zone DEFAULT NULL,
  prev_node_inst_id varchar(32) DEFAULT NULL,
  node_state varchar(2) DEFAULT NULL,
  sub_flow_inst_id varchar(32) DEFAULT NULL,
  unit_code varchar(32) DEFAULT NULL,
  stage_code varchar(32) DEFAULT NULL,
  role_type varchar(8) DEFAULT NULL,
  role_code varchar(32) DEFAULT NULL,
  user_code varchar(32) DEFAULT NULL,
  node_param varchar(128) DEFAULT NULL,
  task_assigned varchar(1) DEFAULT NULL,
  run_token varchar(100) DEFAULT NULL,
  grantor varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  trans_path varchar(512) DEFAULT NULL,
  timer_status varchar(1) DEFAULT NULL,
  warning_time timestamp without time zone DEFAULT NULL,
  deadline_time timestamp without time zone DEFAULT NULL,
  pause_time timestamp without time zone DEFAULT NULL,
  node_opt_tag varchar(500) DEFAULT NULL,
  node_opt_desc varchar(1000) DEFAULT NULL,
  PRIMARY KEY (node_inst_id)
);

CREATE INDEX f_flow_node_instance_idx_flow_node_inst ON f_flow_node_instance (flow_inst_id);

CREATE INDEX f_flow_node_instance_idx_node_todo ON f_flow_node_instance (node_state,task_assigned,user_code,create_time);

CREATE INDEX f_flow_node_instance_idx_node_todo_unit ON f_flow_node_instance (node_state,unit_code,role_code);

CREATE TABLE f_flow_organize (
  flow_inst_id varchar(32) NOT NULL,
  unit_code varchar(64) NOT NULL,
  role_code varchar(32) NOT NULL,
  unit_order bigint DEFAULT NULL,
  auth_desc varchar(255) DEFAULT NULL,
  auth_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (flow_inst_id,unit_code,role_code)
);

CREATE TABLE f_flow_organize_define (
  module_id varchar(32) NOT NULL,
  role_code varchar(32) NOT NULL,
  role_name varchar(100) NOT NULL,
  role_order bigint DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  PRIMARY KEY (module_id,role_code)
);

CREATE TABLE f_flow_role_define (
  module_id varchar(32) NOT NULL,
  role_code varchar(100) NOT NULL,
  role_name varchar(100) DEFAULT NULL,
  formula_code varchar(100) DEFAULT NULL,
  role_order bigint DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (module_id,role_code)
);

CREATE TABLE f_flow_runtime_warning (
  warning_id varchar(32) NOT NULL,
  flow_inst_id varchar(32) NOT NULL,
  node_inst_id varchar(32) DEFAULT NULL,
  module_id varchar(32) DEFAULT NULL,
  stage_code varchar(32) DEFAULT NULL,
  obj_type varchar(1) DEFAULT NULL,
  warning_type varchar(1) DEFAULT NULL,
  warning_time timestamp without time zone DEFAULT NULL,
  send_users varchar(1000) DEFAULT NULL,
  warning_msg varchar(500) DEFAULT NULL,
  PRIMARY KEY (warning_id)
);

CREATE INDEX f_flow_runtime_warning_idx_flow_warning_inst ON f_flow_runtime_warning (flow_inst_id);

CREATE TABLE f_flow_stage (
  flow_inst_id varchar(32) NOT NULL,
  stage_code varchar(32) NOT NULL,
  module_id varchar(32) NOT NULL,
  begin_time timestamp without time zone DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  timer_status varchar(1) NOT NULL,
  warning_time timestamp without time zone DEFAULT NULL,
  deadline_time timestamp without time zone DEFAULT NULL,
  pause_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (flow_inst_id,stage_code)
);

CREATE TABLE f_flow_stage_define (
  module_id varchar(32) NOT NULL,
  stage_code varchar(32) NOT NULL,
  stage_name varchar(60) NOT NULL,
  time_limit varchar(200) DEFAULT NULL,
  expire_opt varchar(1) DEFAULT NULL,
  stage_order bigint DEFAULT NULL,
  expire_call_api varchar(32) DEFAULT NULL,
  warning_param varchar(200) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (module_id,stage_code)
);

CREATE TABLE f_flow_transition (
  trans_id varchar(32) NOT NULL,
  flow_version bigint DEFAULT NULL,
  flow_code varchar(32) DEFAULT NULL,
  trans_name varchar(120) DEFAULT NULL,
  start_node_id varchar(32) DEFAULT NULL,
  end_node_id varchar(32) DEFAULT NULL,
  trans_condition varchar(500) DEFAULT NULL,
  trans_desc varchar(500) DEFAULT NULL,
  limit_type varchar(1) DEFAULT NULL,
  time_limit varchar(20) DEFAULT NULL,
  can_ignore varchar(1) DEFAULT NULL,
  PRIMARY KEY (trans_id)
);

CREATE TABLE f_flow_variable (
  flow_inst_id varchar(32) NOT NULL,
  run_token varchar(100) NOT NULL,
  var_name varchar(50) NOT NULL,
  var_value varchar(1024) NOT NULL,
  var_type varchar(1) DEFAULT NULL,
  PRIMARY KEY (flow_inst_id,run_token,var_name)
);

CREATE TABLE f_flow_variable_define (
  module_id varchar(32) NOT NULL,
  var_name varchar(100) NOT NULL,
  var_desc varchar(100) NOT NULL,
  var_type varchar(100) DEFAULT NULL,
  default_value varchar(256) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  PRIMARY KEY (module_id,var_name)
);

CREATE TABLE f_flow_work_team (
  flow_inst_id varchar(32) NOT NULL,
  role_code varchar(32) NOT NULL,
  user_code varchar(32) NOT NULL,
  user_order bigint DEFAULT NULL,
  auth_desc varchar(255) DEFAULT NULL,
  auth_time timestamp without time zone DEFAULT NULL,
  run_token varchar(100) NOT NULL,
  PRIMARY KEY (flow_inst_id,role_code,run_token,user_code)
);

CREATE TABLE f_help_doc (
  doc_id varchar(32) NOT NULL,
  doc_title varchar(500) DEFAULT NULL,
  parent_doc_id varchar(32) DEFAULT NULL,
  doc_file text,
  top_unit varchar(32) NOT NULL,
  application_id varchar(64) NOT NULL,
  module_id varchar(64) DEFAULT NULL,
  owner_user varchar(32) DEFAULT NULL,
  open_edit varchar(1) DEFAULT NULL,
  doc_order int NOT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (doc_id)
);

CREATE TABLE f_i18n_messages (
  application_id varchar(32) NOT NULL,
  msg_key varchar(100) NOT NULL,
  msg_value varchar(2000) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  PRIMARY KEY (application_id,msg_key)
);

CREATE TABLE f_im_conversation (
  user_code varchar(32) NOT NULL,
  conversation_type varchar(1) NOT NULL,
  target_id varchar(64) NOT NULL,
  target_name varchar(64) DEFAULT NULL,
  last_msg_time timestamp without time zone NOT NULL,
  last_msg_type varchar(16) DEFAULT NULL,
  last_msg_content varchar(1000) DEFAULT NULL,
  unread_count int DEFAULT NULL,
  PRIMARY KEY (user_code,conversation_type,target_id)
);

CREATE TABLE f_im_group (
  group_id varchar(32) NOT NULL,
  top_unit varchar(32) DEFAULT NULL,
  group_type varchar(1) DEFAULT NULL,
  group_name varchar(100) NOT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  group_notice varchar(1000) DEFAULT NULL,
  is_deleted varchar(1) DEFAULT 'F',
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (group_id)
);

CREATE TABLE f_im_group_member (
  group_id varchar(32) NOT NULL,
  user_code varchar(32) NOT NULL,
  group_memo varchar(1000) DEFAULT NULL,
  group_alias varchar(100) DEFAULT NULL,
  join_time timestamp without time zone DEFAULT NULL,
  last_read_time timestamp without time zone DEFAULT NULL,
  role_code varchar(8) DEFAULT NULL,
  PRIMARY KEY (group_id,user_code)
);

CREATE TABLE f_im_message (
  msg_id varchar(32) NOT NULL,
  msg_type varchar(1) DEFAULT NULL,
  group_id varchar(32) DEFAULT NULL,
  sender varchar(32) DEFAULT NULL,
  sender_name varchar(100) DEFAULT NULL,
  receiver varchar(32) DEFAULT NULL,
  send_time timestamp without time zone DEFAULT NULL,
  msg_state varchar(1) DEFAULT NULL,
  read_time timestamp without time zone DEFAULT NULL,
  content_type varchar(16) DEFAULT NULL,
  content varchar(1000) DEFAULT NULL,
  extra_params varchar(400) DEFAULT NULL,
  PRIMARY KEY (msg_id)
);

CREATE TABLE f_login_info (
  user_code varchar(32) NOT NULL,
  login_source varchar(48) NOT NULL,
  login_type varchar(1) DEFAULT NULL,
  login_time timestamp without time zone NOT NULL,
  access_token varchar(48) DEFAULT NULL,
  auth_level int NOT NULL,
  login_ip varchar(32) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  auto_login varchar(1) DEFAULT 'F',
  application_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (user_code,login_source)
);

CREATE TABLE f_meta_column (
  table_id varchar(64) NOT NULL,
  column_name varchar(64) NOT NULL,
  field_label_name varchar(200) DEFAULT NULL,
  column_length bigint DEFAULT NULL,
  scale bigint DEFAULT NULL,
  access_type varchar(1) DEFAULT NULL,
  column_type varchar(32) DEFAULT NULL,
  field_type varchar(32) DEFAULT NULL,
  primary_key varchar(1) DEFAULT NULL,
  mandatory varchar(1) DEFAULT NULL,
  default_value varchar(200) DEFAULT NULL,
  lazy_fetch varchar(1) DEFAULT NULL,
  column_comment varchar(1024) DEFAULT NULL,
  column_order bigint DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  reference_type varchar(1) DEFAULT NULL,
  reference_data varchar(256) DEFAULT NULL,
  check_rule_id varchar(64) DEFAULT NULL,
  check_rule_params varchar(512) DEFAULT NULL,
  auto_create_rule varchar(1) DEFAULT NULL,
  auto_create_param varchar(200) DEFAULT NULL,
  auto_create_condition varchar(1) DEFAULT NULL,
  sensitive_type varchar(16) DEFAULT NULL,
  PRIMARY KEY (table_id,column_name)
);

CREATE TABLE f_meta_relation (
  relation_id varchar(64) NOT NULL,
  parent_table_id varchar(64) NOT NULL,
  child_table_id varchar(64) NOT NULL,
  relation_name varchar(64) NOT NULL,
  relation_detail varchar(2000) DEFAULT NULL,
  relation_comment varchar(256) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  PRIMARY KEY (relation_id)
);

CREATE TABLE f_meta_table (
  table_id varchar(64) NOT NULL,
  table_label_name varchar(200) DEFAULT NULL,
  service_id varchar(32) DEFAULT NULL,
  table_name varchar(64) DEFAULT NULL,
  table_type varchar(1) DEFAULT NULL,
  access_type varchar(1) DEFAULT NULL,
  table_comment varchar(256) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  fulltext_search varchar(1) DEFAULT NULL,
  write_opt_log varchar(1) DEFAULT NULL,
  object_title varchar(200) DEFAULT NULL,
  table_state varchar(1) DEFAULT 'S',
  delete_tag_field varchar(100) DEFAULT NULL,
  check_version_field varchar(100) DEFAULT NULL,
  table_summary varchar(2000) DEFAULT NULL,
  PRIMARY KEY (table_id)
);

CREATE TABLE f_mobile_apk_info (
  apk_id varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  apk_type varchar(32) NOT NULL,
  apk_version varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  publish_date timestamp without time zone DEFAULT NULL,
  publish_desc varchar(1000) DEFAULT NULL,
  apk_file_name varchar(80) DEFAULT NULL,
  apk_file_id varchar(32) DEFAULT NULL,
  apk_file_size bigint DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (apk_id)
);

CREATE TABLE f_module_info (
  module_id varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  pre_module_id varchar(32) DEFAULT NULL,
  module_name varchar(100) NOT NULL,
  module_type varchar(32) DEFAULT NULL,
  page_code varchar(32) DEFAULT NULL,
  is_in_toolbar varchar(1) DEFAULT NULL,
  order_ind bigint DEFAULT NULL,
  icon_uri varchar(512) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  module_config varchar(500) DEFAULT NULL,
  module_desc varchar(200) DEFAULT NULL,
  PRIMARY KEY (module_id)
);

CREATE TABLE f_msg_push_device (
  user_code varchar(32) NOT NULL,
  device_id varchar(32) NOT NULL,
  last_activity_time timestamp without time zone NOT NULL,
  device_type varchar(64) DEFAULT NULL,
  device_name varchar(200) DEFAULT NULL,
  PRIMARY KEY (user_code,device_id)
);

CREATE TABLE f_one_time_page (
  page_id varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  rel_msg_id varchar(32) NOT NULL,
  rel_entity_id varchar(32) NOT NULL,
  page_name varchar(200) DEFAULT NULL,
  page_content text NOT NULL,
  page_desc varchar(500) DEFAULT NULL,
  create_time timestamp without time zone NOT NULL,
  creator varchar(32) NOT NULL,
  is_accept varchar(1) DEFAULT 'F',
  page_type varchar(1) NOT NULL,
  PRIMARY KEY (page_id)
);

CREATE TABLE f_ontology_define (
  ontology_id varchar(64) NOT NULL,
  version int NOT NULL,
  top_unit varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  module_id varchar(32) NOT NULL,
  publish_state varchar(16) NOT NULL DEFAULT 'published',
  definition_json text NOT NULL,
  dependency_hash varchar(64) DEFAULT NULL,
  source_draft_id varchar(32) DEFAULT NULL,
  published_by varchar(32) DEFAULT NULL,
  publish_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (ontology_id,version)
);

CREATE INDEX f_ontology_define_ind_app_module ON f_ontology_define (application_id,module_id);

CREATE INDEX f_ontology_define_ind_top_unit ON f_ontology_define (top_unit);

CREATE TABLE f_ontology_dependency (
  ontology_id varchar(64) NOT NULL,
  version int NOT NULL,
  from_type varchar(16) NOT NULL,
  from_id varchar(192) NOT NULL,
  to_type varchar(16) NOT NULL,
  to_id varchar(192) NOT NULL,
  dependency_kind varchar(24) NOT NULL,
  required_version varchar(64) DEFAULT NULL,
  verification_state varchar(16) NOT NULL DEFAULT 'verified',
  PRIMARY KEY (ontology_id,version,from_type,from_id,to_type,to_id,dependency_kind)
);

CREATE INDEX f_ontology_dependency_ind_to ON f_ontology_dependency (to_type,to_id);

CREATE INDEX f_ontology_dependency_ind_from ON f_ontology_dependency (from_type,from_id);

CREATE TABLE f_operation_log (
  log_id varchar(32) NOT NULL,
  log_level varchar(2) DEFAULT NULL,
  user_code varchar(32) DEFAULT NULL,
  unit_code varchar(32) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  correlation_id varchar(64) DEFAULT NULL,
  opt_time bigint NOT NULL,
  application_id varchar(64) DEFAULT NULL,
  module_id varchar(64) DEFAULT NULL,
  opt_method varchar(32) DEFAULT NULL,
  opt_tag varchar(500) DEFAULT NULL,
  login_ip varchar(64) DEFAULT NULL,
  opt_content text,
  new_value text,
  old_value text,
  PRIMARY KEY (log_id)
);

CREATE INDEX f_operation_log_idx_oplog_top_time ON f_operation_log (top_unit,opt_time);

CREATE INDEX f_operation_log_idx_oplog_time ON f_operation_log (opt_time);

CREATE INDEX f_operation_log_idx_oplog_user ON f_operation_log (user_code);

CREATE INDEX f_operation_log_idx_oplog_correlation ON f_operation_log (correlation_id);

CREATE INDEX f_operation_log_idx_oplog_module ON f_operation_log (module_id);

CREATE TABLE f_opt_api_draft (
  opt_api_id varchar(32) NOT NULL,
  opt_name varchar(100) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  application_id varchar(64) DEFAULT NULL,
  module_id varchar(32) DEFAULT NULL,
  opt_desc varchar(256) DEFAULT NULL,
  route_url varchar(256) DEFAULT NULL,
  opt_order bigint DEFAULT NULL,
  data_opt_desc_json text,
  ext_props text,
  schema_props text,
  task_type varchar(1) DEFAULT NULL,
  task_cron varchar(100) DEFAULT NULL,
  last_run_time timestamp without time zone DEFAULT NULL,
  next_run_time timestamp without time zone DEFAULT NULL,
  opt_status varchar(1) DEFAULT NULL,
  publish_time timestamp without time zone DEFAULT NULL,
  exit_when_error varchar(1) DEFAULT NULL,
  buffer_fresh_period int DEFAULT NULL,
  buffer_fresh_period_type int DEFAULT NULL,
  log_level int DEFAULT NULL,
  is_deleted varchar(1) DEFAULT NULL,
  request_body_type varchar(5) DEFAULT NULL,
  fall_back_level varchar(1) DEFAULT NULL,
  api_tag varchar(200) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  fake_data text,
  async_run varchar(1) DEFAULT 'F',
  PRIMARY KEY (opt_api_id)
);

CREATE TABLE f_opt_api_info (
  opt_api_id varchar(32) NOT NULL,
  opt_name varchar(100) NOT NULL,
  top_unit varchar(32) DEFAULT NULL,
  application_id varchar(64) NOT NULL,
  module_id varchar(32) NOT NULL,
  opt_desc varchar(256) DEFAULT NULL,
  route_url varchar(256) DEFAULT NULL,
  opt_order bigint DEFAULT NULL,
  data_opt_desc_json text,
  schema_props text,
  ext_props text,
  task_type varchar(1) NOT NULL,
  task_cron varchar(100) DEFAULT NULL,
  last_run_time timestamp without time zone DEFAULT NULL,
  next_run_time timestamp without time zone DEFAULT NULL,
  opt_status varchar(1) DEFAULT NULL,
  publish_time timestamp without time zone DEFAULT NULL,
  exit_when_error varchar(1) DEFAULT NULL,
  buffer_fresh_period int DEFAULT NULL,
  buffer_fresh_period_type int DEFAULT NULL,
  log_level int DEFAULT NULL,
  is_deleted varchar(1) DEFAULT NULL,
  request_body_type varchar(5) DEFAULT NULL,
  fall_back_level varchar(1) DEFAULT NULL,
  api_tag varchar(200) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  fake_data text,
  async_run varchar(1) DEFAULT 'F',
  PRIMARY KEY (opt_api_id)
);

CREATE TABLE f_opt_data_scope (
  opt_scope_code varchar(32) NOT NULL,
  scope_name varchar(64) DEFAULT NULL,
  module_id varchar(32) NOT NULL,
  filter_condition varchar(1024) NOT NULL,
  scope_memo varchar(1024) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (opt_scope_code)
);

CREATE TABLE f_opt_flow_no_info (
  owner_code varchar(80) NOT NULL,
  code_code varchar(32) NOT NULL,
  code_date date NOT NULL,
  cur_no bigint NOT NULL,
  last_code_time timestamp without time zone DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (owner_code,code_code,code_date)
);

CREATE TABLE f_opt_flow_no_pool (
  owner_code varchar(80) NOT NULL,
  code_code varchar(32) NOT NULL,
  code_date date NOT NULL,
  cur_no bigint NOT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (owner_code,code_code,code_date,cur_no)
);

CREATE TABLE f_page_define (
  page_id varchar(64) NOT NULL,
  page_name varchar(64) DEFAULT NULL,
  module_id varchar(64) DEFAULT NULL,
  application_id varchar(64) DEFAULT NULL,
  model_comment varchar(1024) DEFAULT NULL,
  app_page_definition text,
  page_definition text,
  data_structure text,
  publish_time timestamp without time zone DEFAULT NULL,
  page_tag varchar(64) DEFAULT NULL,
  is_deleted varchar(1) DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  PRIMARY KEY (page_id)
);

CREATE TABLE f_page_draft (
  page_id varchar(64) NOT NULL,
  page_name varchar(64) DEFAULT NULL,
  module_id varchar(64) DEFAULT NULL,
  application_id varchar(64) DEFAULT NULL,
  model_comment varchar(1024) DEFAULT NULL,
  app_page_definition text,
  page_definition text,
  data_structure text,
  publish_time timestamp without time zone DEFAULT NULL,
  page_tag varchar(64) DEFAULT NULL,
  is_deleted varchar(1) DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  PRIMARY KEY (page_id)
);

CREATE TABLE f_role_formula (
  formula_code varchar(32) NOT NULL,
  formula_name varchar(200) DEFAULT NULL,
  role_formula varchar(500) DEFAULT NULL,
  role_type varchar(1) DEFAULT NULL,
  top_unit varchar(64) DEFAULT NULL,
  formula_desc varchar(255) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (formula_code)
);

CREATE TABLE f_role_info (
  role_code varchar(32) NOT NULL,
  role_name varchar(64) DEFAULT NULL,
  role_type varchar(1) NOT NULL,
  top_unit varchar(32) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  role_desc varchar(256) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (role_code)
);

CREATE TABLE f_role_power (
  role_code varchar(32) NOT NULL,
  opt_api_id varchar(32) NOT NULL,
  power_type varchar(1) NOT NULL DEFAULT 'A',
  last_updator varchar(32) DEFAULT NULL,
  opt_scope_codes varchar(1000) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (role_code,opt_api_id)
);

CREATE TABLE f_role_relegate (
  relegate_id varchar(32) NOT NULL,
  grantor varchar(32) DEFAULT NULL,
  grantee varchar(32) DEFAULT NULL,
  relegate_status varchar(1) DEFAULT NULL,
  relegate_time timestamp without time zone DEFAULT NULL,
  expire_time timestamp without time zone DEFAULT NULL,
  unit_code varchar(32) DEFAULT NULL,
  role_type varchar(8) DEFAULT NULL,
  role_code varchar(32) DEFAULT NULL,
  grant_desc varchar(256) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  module_id varchar(32) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (relegate_id)
);

CREATE INDEX f_role_relegate_idx_relegate_grantor ON f_role_relegate (grantor,top_unit);

CREATE TABLE f_system_notice (
  notice_id varchar(32) NOT NULL,
  user_code varchar(32) NOT NULL,
  extra_params varchar(500) DEFAULT NULL,
  send_type varchar(32) DEFAULT NULL,
  notice_status varchar(1) DEFAULT NULL,
  notice_time timestamp without time zone NOT NULL,
  content_type varchar(16) DEFAULT NULL,
  msg_subject varchar(32) NOT NULL,
  msg_content varchar(2000) DEFAULT NULL,
  top_unit varchar(32) NOT NULL,
  application_id varchar(32) DEFAULT NULL,
  module_id varchar(32) DEFAULT NULL,
  opt_tag varchar(200) DEFAULT NULL,
  opt_method varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  PRIMARY KEY (notice_id,user_code)
);

CREATE TABLE f_table_publish_log (
  publish_id varchar(64) NOT NULL,
  service_id varchar(32) DEFAULT NULL,
  table_id varchar(64) DEFAULT NULL,
  change_script text,
  publish_comment text,
  publisher varchar(64) DEFAULT NULL,
  publish_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (publish_id)
);

CREATE TABLE f_table_struct (
  table_id varchar(32) NOT NULL,
  service_id varchar(32) NOT NULL,
  column_field_json text,
  table_comment varchar(500) DEFAULT NULL,
  table_label_name varchar(200) DEFAULT NULL,
  table_name varchar(100) DEFAULT NULL,
  table_type varchar(1) DEFAULT NULL,
  view_sql varchar(4000) DEFAULT NULL,
  publish_status varchar(1) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  source_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (table_id)
);

CREATE TABLE f_tenant_info (
  top_unit varchar(32) NOT NULL,
  tenant_name varchar(200) DEFAULT NULL,
  own_user varchar(32) DEFAULT NULL,
  tenant_status varchar(1) DEFAULT NULL,
  tenant_desc varchar(500) DEFAULT NULL,
  use_limit_time timestamp without time zone DEFAULT NULL,
  tenant_fee bigint DEFAULT NULL,
  service_number_limit bigint DEFAULT NULL,
  app_number_limit bigint DEFAULT NULL,
  file_space_limit bigint DEFAULT NULL,
  data_space_limit bigint DEFAULT NULL,
  user_number_limit bigint DEFAULT NULL,
  unit_number_limit bigint DEFAULT NULL,
  gateway_url varchar(200) DEFAULT NULL,
  logo_file_id varchar(64) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  tenant_route varchar(64) DEFAULT NULL,
  file_space_size bigint DEFAULT NULL,
  file_space_stat_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (top_unit)
);

CREATE TABLE f_tenant_member_apply (
  user_code varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  inviter_user_code varchar(64) DEFAULT NULL,
  apply_type varchar(1) DEFAULT NULL,
  apply_time timestamp without time zone DEFAULT NULL,
  apply_state varchar(1) DEFAULT NULL,
  apply_remark varchar(500) DEFAULT NULL,
  approve_remark varchar(500) DEFAULT NULL,
  unit_code varchar(32) DEFAULT NULL,
  user_station varchar(32) DEFAULT NULL,
  user_rank varchar(16) DEFAULT NULL,
  post_rank varchar(8) DEFAULT NULL,
  PRIMARY KEY (user_code,top_unit)
);

CREATE TABLE f_tenant_transfer_log (
  transfer_id varchar(255) NOT NULL,
  top_unit varchar(255) DEFAULT NULL,
  assignor_user_code varchar(255) DEFAULT NULL,
  assignor_user_name varchar(255) DEFAULT NULL,
  assignee_user_code varchar(255) DEFAULT NULL,
  assignee_user_name varchar(255) DEFAULT NULL,
  business_reason varchar(255) DEFAULT NULL,
  transfer_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (transfer_id)
);

CREATE TABLE f_tenant_user_directory (
  directory_id varchar(32) NOT NULL,
  directory_name varchar(32) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  directory_type varchar(32) DEFAULT NULL,
  directory_url varchar(128) DEFAULT NULL,
  can_login varchar(1) DEFAULT NULL,
  user_name varchar(64) DEFAULT NULL,
  user_pwd varchar(64) DEFAULT NULL,
  ext_props text,
  default_rank varchar(32) DEFAULT NULL,
  default_station varchar(32) DEFAULT NULL,
  default_user_role varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  PRIMARY KEY (directory_id)
);

CREATE TABLE f_third_auth_state (
  state_id varchar(64) NOT NULL,
  auth_type varchar(8) DEFAULT NULL,
  auth_action varchar(8) DEFAULT NULL,
  user_code varchar(32) DEFAULT NULL,
  client_type varchar(8) DEFAULT NULL,
  redirect_uri varchar(512) DEFAULT NULL,
  auth_status varchar(8) DEFAULT NULL,
  third_user_id varchar(128) DEFAULT NULL,
  third_user_info text,
  session_id varchar(64) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  expire_time timestamp without time zone DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  application_id varchar(32) DEFAULT NULL,
  PRIMARY KEY (state_id)
);

CREATE TABLE f_unit_info (
  unit_code varchar(32) NOT NULL,
  top_unit varchar(32) DEFAULT NULL,
  parent_unit varchar(32) DEFAULT NULL,
  unit_path varchar(1000) DEFAULT NULL,
  unit_type varchar(1) DEFAULT NULL,
  unit_status varchar(1) NOT NULL,
  unit_name varchar(300) NOT NULL,
  social_credit_id varchar(32) DEFAULT NULL,
  english_name varchar(300) DEFAULT NULL,
  unit_short_name varchar(32) DEFAULT NULL,
  unit_word varchar(100) DEFAULT NULL,
  unit_tag varchar(100) DEFAULT NULL,
  unit_order bigint DEFAULT NULL,
  unit_grade bigint DEFAULT NULL,
  dep_no varchar(100) DEFAULT NULL,
  unit_desc varchar(256) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (unit_code)
);

CREATE TABLE f_user_app_set_up (
  user_code varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  user_set_up text,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (user_code,application_id)
);

CREATE TABLE f_user_bind_info (
  user_code varchar(32) NOT NULL,
  info_type varchar(4) NOT NULL,
  bind_id varchar(100) NOT NULL,
  bind_time timestamp without time zone DEFAULT NULL,
  public_key varchar(1024) DEFAULT NULL,
  PRIMARY KEY (user_code,info_type)
);

CREATE UNIQUE INDEX f_user_bind_info_uk_user_bind_info_type_id ON f_user_bind_info (info_type,bind_id);

CREATE TABLE f_user_info (
  user_code varchar(32) NOT NULL,
  user_name varchar(64) NOT NULL,
  login_name varchar(64) NOT NULL,
  english_name varchar(50) DEFAULT NULL,
  user_type varchar(1) NOT NULL,
  user_status varchar(1) NOT NULL,
  user_pin varchar(80) DEFAULT NULL,
  user_sex varchar(32) DEFAULT NULL,
  avatar_image varchar(32) DEFAULT NULL,
  user_birthday date DEFAULT NULL,
  phone_number varchar(32) DEFAULT NULL,
  pwd_expired_time timestamp without time zone DEFAULT NULL,
  email_id varchar(120) DEFAULT NULL,
  id_card_no varchar(20) DEFAULT NULL,
  user_word varchar(100) DEFAULT NULL,
  user_tag varchar(200) DEFAULT NULL,
  user_order int DEFAULT NULL,
  user_desc varchar(256) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  job_number varchar(32) DEFAULT NULL,
  PRIMARY KEY (user_code)
);

CREATE INDEX f_user_info_ind_login_name ON f_user_info (login_name);

CREATE INDEX f_user_info_ind_phone_number ON f_user_info (phone_number);

CREATE TABLE f_user_role (
  user_code varchar(32) NOT NULL,
  role_code varchar(32) NOT NULL,
  change_desc varchar(256) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  PRIMARY KEY (user_code,role_code)
);

CREATE TABLE f_user_unit (
  user_unit_id varchar(32) NOT NULL,
  unit_code varchar(32) NOT NULL,
  user_code varchar(32) NOT NULL,
  top_unit varchar(32) NOT NULL,
  user_station varchar(16) NOT NULL,
  user_rank varchar(16) NOT NULL,
  post_rank varchar(8) DEFAULT NULL,
  rel_type varchar(1) NOT NULL DEFAULT 'T',
  user_order bigint DEFAULT NULL,
  rank_memo varchar(256) DEFAULT NULL,
  last_updator varchar(32) DEFAULT NULL,
  last_update_time timestamp without time zone DEFAULT NULL,
  PRIMARY KEY (user_unit_id)
);

CREATE TABLE f_verify_code (
  verify_id varchar(100) NOT NULL,
  rand_code varchar(100) NOT NULL,
  send_time timestamp without time zone DEFAULT NULL,
  send_params varchar(400) DEFAULT NULL,
  PRIMARY KEY (verify_id)
);

CREATE TABLE f_work_calendar (
  work_day varchar(8) NOT NULL,
  day_type varchar(1) NOT NULL,
  work_time_type varchar(20) DEFAULT NULL,
  work_day_desc varchar(255) DEFAULT NULL,
  top_unit varchar(32) NOT NULL,
  PRIMARY KEY (work_day,top_unit)
);

CREATE TABLE f_work_group (
  group_id varchar(32) NOT NULL,
  user_code varchar(32) NOT NULL,
  role_code varchar(32) NOT NULL,
  user_order bigint DEFAULT NULL,
  auth_desc varchar(255) DEFAULT NULL,
  creator varchar(32) DEFAULT NULL,
  create_time timestamp without time zone DEFAULT NULL,
  top_unit varchar(32) DEFAULT NULL,
  auth_params varchar(200) DEFAULT NULL,
  PRIMARY KEY (group_id,user_code)
);

CREATE TABLE f_application_import_session (
  SESSION_ID varchar(22) NOT NULL,
  TOP_UNIT varchar(32) NOT NULL,
  APPLICATION_ID varchar(32) NOT NULL,
  PROJECT_IDENTITY varchar(22) NOT NULL,
  CREATOR varchar(32) NOT NULL,
  IDEMPOTENCY_KEY varchar(64) NOT NULL,
  REQUEST_FINGERPRINT varchar(64) NOT NULL,
  SESSION_STATE varchar(32) NOT NULL,
  SESSION_REVISION bigint NOT NULL,
  CONTENT_DIGEST varchar(64) NOT NULL,
  ARTIFACT_KEY varchar(255) NOT NULL,
  CONTEXT_JSON text NOT NULL,
  PLAN_JSON text,
  RESULT_JSON text,
  CREATE_TIME timestamp without time zone NOT NULL,
  LAST_UPDATE_TIME timestamp without time zone NOT NULL,
  PRIMARY KEY (SESSION_ID)
);

CREATE UNIQUE INDEX f_application_import_session_uk_import_session_key ON f_application_import_session (APPLICATION_ID,PROJECT_IDENTITY,CREATOR,IDEMPOTENCY_KEY);

CREATE INDEX f_application_import_session_idx_import_session_scope ON f_application_import_session (TOP_UNIT,APPLICATION_ID,CREATOR,CREATE_TIME);

COMMENT ON COLUMN f_application_document.doc_id IS '文档ID';

COMMENT ON COLUMN f_application_document.application_id IS '业务系统ID';

COMMENT ON COLUMN f_application_document.doc_type IS '文档类型: requirement/tableDesign/workspace/applicationMap，后续扩展';

COMMENT ON COLUMN f_application_document.doc_name IS '文档名称，可变更；单例类型为 NULL';

COMMENT ON COLUMN f_application_document.doc_summary IS '文档摘要';

COMMENT ON COLUMN f_application_document.doc_content IS '文档内容';

COMMENT ON COLUMN f_application_document.last_updator IS '最后更新人';

COMMENT ON COLUMN f_application_document.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_application_document.is_deleted IS '是否逻辑删除';

COMMENT ON COLUMN f_application_document.creator IS '创建人';

COMMENT ON COLUMN f_application_document.create_time IS '创建时间';

COMMENT ON COLUMN f_application_info.application_id IS '业务系统ID';

COMMENT ON COLUMN f_application_info.app_name IS '应用名';

COMMENT ON COLUMN f_application_info.top_unit IS '租户(顶级)机构';

COMMENT ON COLUMN f_application_info.app_status IS '应用状态';

COMMENT ON COLUMN f_application_info.app_type IS '应用类型';

COMMENT ON COLUMN f_application_info.git_config IS 'Git专用配置，凭据仅密文';

COMMENT ON COLUMN f_application_info.im_group_id IS '即时消息用户组';

COMMENT ON COLUMN f_application_info.logo_file_id IS 'LOGO文件';

COMMENT ON COLUMN f_application_info.app_set_up IS '应用设置';

COMMENT ON COLUMN f_application_info.creator IS '创建人';

COMMENT ON COLUMN f_application_info.create_time IS '创建时间';

COMMENT ON COLUMN f_application_info.last_updator IS '最后修改人';

COMMENT ON COLUMN f_application_info.last_update_time IS '修改时间';

COMMENT ON COLUMN f_application_info.project_identity IS '不可变项目身份UUID22';

COMMENT ON COLUMN f_application_resources.application_id IS '业务系统ID';

COMMENT ON COLUMN f_application_resources.resource_id IS '资源代码';

COMMENT ON COLUMN f_application_resources.top_unit IS '归属租户';

COMMENT ON COLUMN f_application_resources.resource_type IS '资源类别';

COMMENT ON COLUMN f_application_resources.association_type IS '关联类型';

COMMENT ON COLUMN f_application_resources.allot_time IS '分配时间';

COMMENT ON COLUMN f_application_resources.allot_user IS '分配人';

COMMENT ON COLUMN f_application_resources.as_default IS '是否为默认关系数据库';

COMMENT ON COLUMN f_application_template.template_id IS '模版ID';

COMMENT ON COLUMN f_application_template.template_name IS '模版名称';

COMMENT ON COLUMN f_application_template.template_type IS '模版类型';

COMMENT ON COLUMN f_application_template.template_tags IS '模版标签';

COMMENT ON COLUMN f_application_template.template_memo IS '模版说明';

COMMENT ON COLUMN f_application_template.picture_file_id IS '模板封面文件ID';

COMMENT ON COLUMN f_application_template.template_status IS '模版状态';

COMMENT ON COLUMN f_application_template.creator IS '创建人';

COMMENT ON COLUMN f_application_template.last_updator IS '最后编辑人员/申请人';

COMMENT ON COLUMN f_application_template.last_update_time IS '上次成功同步时间';

COMMENT ON COLUMN f_application_version.app_version_id IS '版本id';

COMMENT ON COLUMN f_application_version.application_id IS '关联的应用';

COMMENT ON COLUMN f_application_version.note_info IS '备注信息';

COMMENT ON COLUMN f_application_version.create_time IS '创建日期';

COMMENT ON COLUMN f_application_version.creator IS '创建人';

COMMENT ON COLUMN f_call_api_log.log_id IS '日志ID';

COMMENT ON COLUMN f_call_api_log.opt_api_id IS 'API接口ID';

COMMENT ON COLUMN f_call_api_log.module_id IS '模块ID';

COMMENT ON COLUMN f_call_api_log.application_id IS '应用ID';

COMMENT ON COLUMN f_call_api_log.top_unit IS '所属租户';

COMMENT ON COLUMN f_call_api_log.request_ip IS '请求方地址';

COMMENT ON COLUMN f_call_api_log.request_params IS '请求参数';

COMMENT ON COLUMN f_call_api_log.run_begin_time IS '执行开始时间（本地时间，不做UTC转换）';

COMMENT ON COLUMN f_call_api_log.run_during_time IS '执行时长（毫秒）';

COMMENT ON COLUMN f_call_api_log.run_type IS '执行方式';

COMMENT ON COLUMN f_call_api_log.runner IS '执行人员';

COMMENT ON COLUMN f_call_api_log.other_message IS '其他提示信息（写入前截断10240）';

COMMENT ON COLUMN f_call_api_log.error_pieces IS '失败条数';

COMMENT ON COLUMN f_call_api_log.success_pieces IS '成功条数';

COMMENT ON COLUMN f_call_api_log.api_type IS 'API类别：0草稿 1正式';

COMMENT ON COLUMN f_call_api_log.run_id IS '执行关联ID（=工作流correlationId/作业jobRunId）';

COMMENT ON COLUMN f_call_api_log.node_count IS '引擎访问节点次数';

COMMENT ON COLUMN f_call_api_log.node_outcome_count IS '产生结构化结果的节点次数';

COMMENT ON COLUMN f_call_api_log.node_success_pieces IS '节点报告的成功数据条数';

COMMENT ON COLUMN f_call_api_log.node_error_pieces IS '节点报告的失败数据条数';

COMMENT ON COLUMN f_call_api_log.node_success_count IS '节点成功执行次数';

COMMENT ON COLUMN f_call_api_log.node_error_count IS '节点失败执行次数';

COMMENT ON COLUMN f_call_api_log.node_warning_count IS '节点警告次数';

COMMENT ON COLUMN f_call_api_log.warning_pieces IS '节点报告的警告数据条数';

COMMENT ON COLUMN f_call_api_log.cancelled IS '是否取消（ORM 布尔惯例 T/F，tinyint 会写入失败）';

COMMENT ON COLUMN f_call_api_log.deadline_exceeded IS '是否超过截止时间（T/F）';

COMMENT ON COLUMN f_call_api_log.limit_exceeded IS '是否超过执行限额（T/F）';

COMMENT ON COLUMN f_call_api_log.detail_logs IS '执行明细JSON数组（CallApiLogDetail列表，超100条保留前90+后10）';

COMMENT ON COLUMN f_data_catalog.catalog_code IS '类别代码';

COMMENT ON COLUMN f_data_catalog.catalog_name IS '类别名称';

COMMENT ON COLUMN f_data_catalog.catalog_style IS '类别状态';

COMMENT ON COLUMN f_data_catalog.catalog_type IS '类别形式';

COMMENT ON COLUMN f_data_catalog.catalog_desc IS '类别描述';

COMMENT ON COLUMN f_data_catalog.field_desc IS '字典字段描述';

COMMENT ON COLUMN f_data_catalog.need_cache IS '是否需要缓存';

COMMENT ON COLUMN f_data_catalog.top_unit IS '顶级机构';

COMMENT ON COLUMN f_data_catalog.opt_type IS '业务分类';

COMMENT ON COLUMN f_data_catalog.create_time IS '创建时间';

COMMENT ON COLUMN f_data_catalog.last_update_time IS '更新时间';

COMMENT ON COLUMN f_data_catalog.creator IS '创建人';

COMMENT ON COLUMN f_data_catalog.last_updator IS '更新人';

COMMENT ON COLUMN f_data_check_rule.rule_id IS '规则ID';

COMMENT ON COLUMN f_data_check_rule.top_unit IS '所属租户';

COMMENT ON COLUMN f_data_check_rule.rule_type IS '规则类别';

COMMENT ON COLUMN f_data_check_rule.rule_name IS '规则名称';

COMMENT ON COLUMN f_data_check_rule.rule_formula IS '规则脚本';

COMMENT ON COLUMN f_data_check_rule.rule_param_sum IS '规则参数个数';

COMMENT ON COLUMN f_data_check_rule.rule_param_desc IS '规则参数说明，名称、类型 json';

COMMENT ON COLUMN f_data_check_rule.fault_message IS '不符合提示信息';

COMMENT ON COLUMN f_data_check_rule.rule_desc IS '规则使用说明';

COMMENT ON COLUMN f_data_check_rule.source_id IS '源头 ID';

COMMENT ON COLUMN f_data_dictionary.catalog_code IS '类别代码';

COMMENT ON COLUMN f_data_dictionary.data_code IS '数据代码';

COMMENT ON COLUMN f_data_dictionary.parent_code IS '附加代码';

COMMENT ON COLUMN f_data_dictionary.extra_code IS '附加代码2';

COMMENT ON COLUMN f_data_dictionary.data_status IS '标志符';

COMMENT ON COLUMN f_data_dictionary.data_value IS '数据值';

COMMENT ON COLUMN f_data_dictionary.data_style IS '属性';

COMMENT ON COLUMN f_data_dictionary.data_desc IS '备注';

COMMENT ON COLUMN f_data_dictionary.data_order IS '数据排序';

COMMENT ON COLUMN f_data_dictionary.last_update_time IS '最后修改时间';

COMMENT ON COLUMN f_data_service.service_id IS '服务代码';

COMMENT ON COLUMN f_data_service.service_name IS '服务名称';

COMMENT ON COLUMN f_data_service.top_unit IS '所属租户';

COMMENT ON COLUMN f_data_service.service_type IS '服务类别';

COMMENT ON COLUMN f_data_service.service_url IS '服务url';

COMMENT ON COLUMN f_data_service.username IS '用户名';

COMMENT ON COLUMN f_data_service.password IS '密码';

COMMENT ON COLUMN f_data_service.ext_props IS '扩展属性';

COMMENT ON COLUMN f_data_service.service_desc IS '服务描述';

COMMENT ON COLUMN f_data_service.create_time IS '创建时间';

COMMENT ON COLUMN f_data_service.creator IS '创建人';

COMMENT ON COLUMN f_dde_job_run.run_id IS '作业运行实例ID（= CallApiLog.runId）';

COMMENT ON COLUMN f_dde_job_run.opt_api_id IS '作业API ID（关联 f_opt_api_info.OPT_API_ID）';

COMMENT ON COLUMN f_dde_job_run.top_unit IS '所属租户';

COMMENT ON COLUMN f_dde_job_run.application_id IS '关联应用ID';

COMMENT ON COLUMN f_dde_job_run.business_date IS '业务日期（补数据/依赖对齐用）';

COMMENT ON COLUMN f_dde_job_run.job_state IS '作业状态：PENDING/RUNNING/SUCCESS/FAILED/CANCELLED';

COMMENT ON COLUMN f_dde_job_run.trigger_type IS '触发类型：CRON/MANUAL/UPSTREAM/BACKFILL';

COMMENT ON COLUMN f_dde_job_run.parent_run_id IS '触发本作业的上游运行实例ID（DAG依赖链）';

COMMENT ON COLUMN f_dde_job_run.retry_attempt IS '重试次数（0=首次执行）';

COMMENT ON COLUMN f_dde_job_run.progress_json IS '进度/水位/自定义变量（JSON，供 jobContext 算子读写）';

COMMENT ON COLUMN f_dde_job_run.error_message IS '错误信息';

COMMENT ON COLUMN f_dde_job_run.begin_time IS '开始时间';

COMMENT ON COLUMN f_dde_job_run.end_time IS '结束时间';

COMMENT ON COLUMN f_dde_job_run.creator IS '创建人';

COMMENT ON COLUMN f_dde_job_run.last_updator IS '更新人';

COMMENT ON COLUMN f_dde_job_run.create_time IS '创建时间';

COMMENT ON COLUMN f_dde_job_run.last_update_time IS '更新时间';

COMMENT ON COLUMN f_dde_job_run.next_retry_time IS '下次重试到点时间（RETRY PENDING 用；null=立即可消费）';

COMMENT ON COLUMN f_dde_job_run.dedupe_key IS '一次逻辑触发的幂等键';

COMMENT ON COLUMN f_dde_job_run.progress_version IS '进度乐观锁版本号';

COMMENT ON COLUMN f_develop_task_info.task_id IS '任务编号';

COMMENT ON COLUMN f_develop_task_info.task_title IS '任务标题';

COMMENT ON COLUMN f_develop_task_info.task_content IS '任务内容';

COMMENT ON COLUMN f_develop_task_info.task_officer IS '任务分配人';

COMMENT ON COLUMN f_develop_task_info.task_reporter IS '任务报告人';

COMMENT ON COLUMN f_develop_task_info.assign_time IS '分配时间';

COMMENT ON COLUMN f_develop_task_info.workload IS '工作实际使用时间，单位分钟';

COMMENT ON COLUMN f_develop_task_info.deadline_time IS '最后期限';

COMMENT ON COLUMN f_develop_task_info.top_unit IS '所属租户';

COMMENT ON COLUMN f_develop_task_info.user_code IS '操作用户';

COMMENT ON COLUMN f_develop_task_info.application_id IS '业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id';

COMMENT ON COLUMN f_develop_task_info.module_id IS '业务模块:对应工作流中的流程代码，考勤系统中的功能';

COMMENT ON COLUMN f_develop_task_info.opt_method IS '操作方法:对应工作流中的节点';

COMMENT ON COLUMN f_develop_task_info.task_state IS '任务状态 A:未开始 B:处理中 C:已完成 D:已关闭';

COMMENT ON COLUMN f_develop_task_info.estimate_workload IS '评估 工作量，单位分钟';

COMMENT ON COLUMN f_develop_task_info.task_class IS '任务类别 A:任务 B:问题';

COMMENT ON COLUMN f_develop_task_info.task_priority IS '优先级 A:细微 B:次要 C:一般 D:严重 E:致命';

COMMENT ON COLUMN f_develop_task_log.log_id IS '任务日志编号';

COMMENT ON COLUMN f_develop_task_log.task_id IS '任务编号';

COMMENT ON COLUMN f_develop_task_log.application_id IS '业务系统id:等同于APPLICATION_ID,对应应用系统，比如工作流引擎workflow、考勤系统id';

COMMENT ON COLUMN f_develop_task_log.log_content IS '日志内容';

COMMENT ON COLUMN f_develop_task_log.log_type IS '日志类型 日志类型，M:备注，R:日志';

COMMENT ON COLUMN f_develop_task_log.log_time IS '记录时间';

COMMENT ON COLUMN f_develop_task_log.top_unit IS '所属租户';

COMMENT ON COLUMN f_develop_task_log.user_code IS '操作用户';

COMMENT ON COLUMN f_develop_task_log.workload IS '自评工作量，小時';

COMMENT ON COLUMN f_develop_task_log.calc_workload IS '自动计算工作量，小時';

COMMENT ON COLUMN f_develop_task_log.confirm_workload IS '确认工作量';

COMMENT ON COLUMN f_file_backup_info.backup_id IS '备份ID';

COMMENT ON COLUMN f_file_backup_info.application_id IS '应用系统';

COMMENT ON COLUMN f_file_backup_info.dest_path IS '目标地址';

COMMENT ON COLUMN f_file_backup_info.begin_time IS '数据开始时间';

COMMENT ON COLUMN f_file_backup_info.end_time IS '数据结束时间';

COMMENT ON COLUMN f_file_backup_info.create_time IS '任务创建时间';

COMMENT ON COLUMN f_file_backup_info.complete_time IS '任务完成时间';

COMMENT ON COLUMN f_file_backup_info.file_count IS '备份文件数';

COMMENT ON COLUMN f_file_backup_info.success_count IS '成功备份数量';

COMMENT ON COLUMN f_file_backup_info.error_count IS '备份失败数量';

COMMENT ON COLUMN f_file_backup_list.backup_id IS '备份ID';

COMMENT ON COLUMN f_file_backup_list.file_id IS '文件ID';

COMMENT ON COLUMN f_file_backup_list.backup_status IS '状态';

COMMENT ON COLUMN f_file_download_auth.file_id IS '文件ID';

COMMENT ON COLUMN f_file_download_auth.user_code IS '用户id';

COMMENT ON COLUMN f_file_download_auth.auth_time IS '授权时间';

COMMENT ON COLUMN f_file_download_auth.author IS '授权人';

COMMENT ON COLUMN f_file_download_auth.auth_desc IS '授权说明';

COMMENT ON COLUMN f_file_folder_info.folder_id IS '文件夹id';

COMMENT ON COLUMN f_file_folder_info.library_id IS '库id';

COMMENT ON COLUMN f_file_folder_info.folder_name IS '文件夹名称';

COMMENT ON COLUMN f_file_folder_info.parent_folder IS '上级文件夹';

COMMENT ON COLUMN f_file_folder_info.read_power IS '读文件权限';

COMMENT ON COLUMN f_file_folder_info.write_power IS '写文件权限';

COMMENT ON COLUMN f_file_folder_info.creator IS '创建人';

COMMENT ON COLUMN f_file_folder_info.create_time IS '创建时间';

COMMENT ON COLUMN f_file_folder_info.last_updator IS '修改人';

COMMENT ON COLUMN f_file_folder_info.last_update_time IS '修改时间';

COMMENT ON COLUMN f_file_info.file_id IS '文件ID';

COMMENT ON COLUMN f_file_info.file_md5 IS '文件MD5编码';

COMMENT ON COLUMN f_file_info.file_name IS '原始文件名称';

COMMENT ON COLUMN f_file_info.top_unit IS '所属租户';

COMMENT ON COLUMN f_file_info.library_id IS '库id';

COMMENT ON COLUMN f_file_info.folder_id IS '文件夹id';

COMMENT ON COLUMN f_file_info.file_catalog IS 'A:应用B:组件C:运行';

COMMENT ON COLUMN f_file_info.file_type IS '文件后缀名';

COMMENT ON COLUMN f_file_info.file_desc IS '文件内容描述';

COMMENT ON COLUMN f_file_info.file_state IS 'C : 正在上传  N : 正常 Z:空文件 F:文件上传失败';

COMMENT ON COLUMN f_file_info.file_size IS '文件大小';

COMMENT ON COLUMN f_file_info.download_times IS '下载次数';

COMMENT ON COLUMN f_file_info.module_id IS '模块，或者表';

COMMENT ON COLUMN f_file_info.opt_tag IS '一般用于关联到业务主体';

COMMENT ON COLUMN f_file_info.last_updator IS '最近更新人';

COMMENT ON COLUMN f_file_info.last_update_time IS '最近更新时间';

COMMENT ON COLUMN f_file_info.file_owner IS '文件属主';

COMMENT ON COLUMN f_file_info.file_unit IS '文件所属机构';

COMMENT ON COLUMN f_file_info.preview_file_md5 IS '预览文件MD5';

COMMENT ON COLUMN f_file_info.preview_type IS '预览文件类别：N :   没有  T：缩略图  P： pdf只读文件';

COMMENT ON COLUMN f_file_info.application_id IS '关联应用ID';

COMMENT ON COLUMN f_file_library_info.library_id IS '库id';

COMMENT ON COLUMN f_file_library_info.library_name IS '库名称';

COMMENT ON COLUMN f_file_library_info.library_type IS '类别(个人、组织、项目)';

COMMENT ON COLUMN f_file_library_info.top_unit IS '所属租户';

COMMENT ON COLUMN f_file_library_info.creator IS '创建人';

COMMENT ON COLUMN f_file_library_info.create_time IS '创建时间';

COMMENT ON COLUMN f_file_library_info.own_unit IS '所属机构';

COMMENT ON COLUMN f_file_library_info.own_user IS '所属人员';

COMMENT ON COLUMN f_file_library_info.last_updator IS '修改人';

COMMENT ON COLUMN f_file_library_info.last_update_time IS '修改时间';

COMMENT ON COLUMN f_file_library_info.is_deleted IS '是否已删除';

COMMENT ON COLUMN f_file_store_info.file_md5 IS '文件MD5编码';

COMMENT ON COLUMN f_file_store_info.file_store_path IS '文件存储位置';

COMMENT ON COLUMN f_file_store_info.file_size IS '文件大小';

COMMENT ON COLUMN f_file_store_info.file_reference_count IS '文件引用次数';

COMMENT ON COLUMN f_file_store_info.is_temp IS '是否临时文件';

COMMENT ON COLUMN f_file_store_info.create_time IS '创建时间';

COMMENT ON COLUMN f_flow_define.flow_code IS '流程代码';

COMMENT ON COLUMN f_flow_define.flow_version IS '版本';

COMMENT ON COLUMN f_flow_define.flow_name IS '流程名称';

COMMENT ON COLUMN f_flow_define.flow_class IS '流程类别';

COMMENT ON COLUMN f_flow_define.flow_publish_time IS '流程发布时间';

COMMENT ON COLUMN f_flow_define.flow_state IS '流程状态';

COMMENT ON COLUMN f_flow_define.flow_json_desc IS '流程图描述json';

COMMENT ON COLUMN f_flow_define.time_limit IS '时间限制';

COMMENT ON COLUMN f_flow_define.expire_opt IS '超时操作类别';

COMMENT ON COLUMN f_flow_define.expire_call_api IS '超时操作API';

COMMENT ON COLUMN f_flow_define.top_unit IS '所属租户';

COMMENT ON COLUMN f_flow_define.application_id IS '关联应用';

COMMENT ON COLUMN f_flow_define.module_id IS '模块代码';

COMMENT ON COLUMN f_flow_define.warning_param IS '预警参数';

COMMENT ON COLUMN f_flow_define.last_update_time IS '定时发布时间';

COMMENT ON COLUMN f_flow_define.first_node_id IS '首节点ID';

COMMENT ON COLUMN f_flow_define.flow_tag IS '流程标签';

COMMENT ON COLUMN f_flow_define.flow_desc IS '流程描述';

COMMENT ON COLUMN f_flow_define.source_id IS '源头追踪ID-用于备份';

COMMENT ON COLUMN f_flow_event_info.flow_event_id IS '事件ID';

COMMENT ON COLUMN f_flow_event_info.flow_inst_id IS '流程ID';

COMMENT ON COLUMN f_flow_event_info.sender_user IS '发送人';

COMMENT ON COLUMN f_flow_event_info.event_name IS '事件名称';

COMMENT ON COLUMN f_flow_event_info.event_param IS '事件参数';

COMMENT ON COLUMN f_flow_event_info.receive_time IS '接收时间';

COMMENT ON COLUMN f_flow_event_info.opt_time IS '操作时间';

COMMENT ON COLUMN f_flow_event_info.opt_state IS '操作状态';

COMMENT ON COLUMN f_flow_event_info.opt_result IS '操作结果';

COMMENT ON COLUMN f_flow_instance.flow_inst_id IS '流程实例代码';

COMMENT ON COLUMN f_flow_instance.flow_version IS '版本';

COMMENT ON COLUMN f_flow_instance.flow_code IS '流程代码';

COMMENT ON COLUMN f_flow_instance.flow_opt_name IS '流程业务名称-标题';

COMMENT ON COLUMN f_flow_instance.flow_opt_id IS '流程业务主键';

COMMENT ON COLUMN f_flow_instance.flow_opt_tag IS '流程业务标签';

COMMENT ON COLUMN f_flow_instance.inst_state IS '实例状态';

COMMENT ON COLUMN f_flow_instance.is_sub_inst IS '是否是子实例';

COMMENT ON COLUMN f_flow_instance.pre_inst_id IS '父实例代码';

COMMENT ON COLUMN f_flow_instance.pre_node_inst_id IS '父实例节点代码';

COMMENT ON COLUMN f_flow_instance.unit_code IS '所属机构代码';

COMMENT ON COLUMN f_flow_instance.user_code IS '用户代码-发起人';

COMMENT ON COLUMN f_flow_instance.flow_group_id IS '流程分组id - 保留';

COMMENT ON COLUMN f_flow_instance.application_id IS '应用ID';

COMMENT ON COLUMN f_flow_instance.module_id IS '模块ID';

COMMENT ON COLUMN f_flow_instance.top_unit IS '租户代码';

COMMENT ON COLUMN f_flow_instance.timer_status IS '计时状态';

COMMENT ON COLUMN f_flow_instance.warning_time IS '预警时间';

COMMENT ON COLUMN f_flow_instance.deadline_time IS '最后期限时间';

COMMENT ON COLUMN f_flow_instance.pause_time IS '计时暂停时间';

COMMENT ON COLUMN f_flow_instance.create_time IS '创建时间';

COMMENT ON COLUMN f_flow_instance.last_updator IS '更新人';

COMMENT ON COLUMN f_flow_instance.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_flow_node_info.node_id IS '节点ID';

COMMENT ON COLUMN f_flow_node_info.flow_code IS '流程代码';

COMMENT ON COLUMN f_flow_node_info.flow_version IS '版本';

COMMENT ON COLUMN f_flow_node_info.node_code IS '节点代码';

COMMENT ON COLUMN f_flow_node_info.stage_code IS '阶段代码';

COMMENT ON COLUMN f_flow_node_info.node_type IS '节点类型';

COMMENT ON COLUMN f_flow_node_info.node_name IS '节点名';

COMMENT ON COLUMN f_flow_node_info.opt_type IS '操作类型';

COMMENT ON COLUMN f_flow_node_info.application_id IS '所属业务系统';

COMMENT ON COLUMN f_flow_node_info.module_id IS '所属业务模块';

COMMENT ON COLUMN f_flow_node_info.opt_code IS '操作方法';

COMMENT ON COLUMN f_flow_node_info.opt_param IS '操作参数';

COMMENT ON COLUMN f_flow_node_info.sub_flow_code IS '子流程代码';

COMMENT ON COLUMN f_flow_node_info.notice_type IS '通知了行';

COMMENT ON COLUMN f_flow_node_info.notice_message IS '通知消息';

COMMENT ON COLUMN f_flow_node_info.role_type IS '角色类别';

COMMENT ON COLUMN f_flow_node_info.role_code IS '角色代码';

COMMENT ON COLUMN f_flow_node_info.unit_exp IS '结构表达式';

COMMENT ON COLUMN f_flow_node_info.power_exp IS '权限表达式';

COMMENT ON COLUMN f_flow_node_info.multi_inst_type IS '多实例类型';

COMMENT ON COLUMN f_flow_node_info.multi_inst_param IS '多实例参数';

COMMENT ON COLUMN f_flow_node_info.converge_type IS '汇聚类型';

COMMENT ON COLUMN f_flow_node_info.converge_param IS '汇聚参数';

COMMENT ON COLUMN f_flow_node_info.node_desc IS '节点描述';

COMMENT ON COLUMN f_flow_node_info.limit_type IS '时间约束类型';

COMMENT ON COLUMN f_flow_node_info.time_limit IS '时间约束参数';

COMMENT ON COLUMN f_flow_node_info.inherit_type IS '继承类别';

COMMENT ON COLUMN f_flow_node_info.inherit_node_code IS '继承节点代码';

COMMENT ON COLUMN f_flow_node_info.expire_opt IS '超时操作类别';

COMMENT ON COLUMN f_flow_node_info.warning_param IS '预警参数';

COMMENT ON COLUMN f_flow_node_info.notice_user_exp IS '通知用户表达式';

COMMENT ON COLUMN f_flow_node_info.expire_call_api IS '超时操作API';

COMMENT ON COLUMN f_flow_node_instance.node_inst_id IS '节点实例ID';

COMMENT ON COLUMN f_flow_node_instance.flow_inst_id IS '流程实例ID';

COMMENT ON COLUMN f_flow_node_instance.node_id IS '节点ID';

COMMENT ON COLUMN f_flow_node_instance.create_time IS '创建时间按';

COMMENT ON COLUMN f_flow_node_instance.start_time IS '开始时间';

COMMENT ON COLUMN f_flow_node_instance.prev_node_inst_id IS '前一个节点实例ID';

COMMENT ON COLUMN f_flow_node_instance.node_state IS '节点状态';

COMMENT ON COLUMN f_flow_node_instance.sub_flow_inst_id IS '子流程实例ID';

COMMENT ON COLUMN f_flow_node_instance.unit_code IS '机构代码';

COMMENT ON COLUMN f_flow_node_instance.stage_code IS '阶段代码';

COMMENT ON COLUMN f_flow_node_instance.role_type IS '角色类别';

COMMENT ON COLUMN f_flow_node_instance.role_code IS '角色代码';

COMMENT ON COLUMN f_flow_node_instance.user_code IS '用户代码-执行人';

COMMENT ON COLUMN f_flow_node_instance.node_param IS '节点参数';

COMMENT ON COLUMN f_flow_node_instance.task_assigned IS '任务分配类别';

COMMENT ON COLUMN f_flow_node_instance.run_token IS '运行令牌';

COMMENT ON COLUMN f_flow_node_instance.grantor IS '委托人';

COMMENT ON COLUMN f_flow_node_instance.last_updator IS '最后更新人';

COMMENT ON COLUMN f_flow_node_instance.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_flow_node_instance.trans_path IS '流转路径';

COMMENT ON COLUMN f_flow_node_instance.timer_status IS '计时状态';

COMMENT ON COLUMN f_flow_node_instance.warning_time IS '预警时间';

COMMENT ON COLUMN f_flow_node_instance.deadline_time IS '最后期限';

COMMENT ON COLUMN f_flow_node_instance.pause_time IS '暂停时间';

COMMENT ON COLUMN f_flow_organize.flow_inst_id IS '流程实例ID';

COMMENT ON COLUMN f_flow_organize.unit_code IS '机构代码';

COMMENT ON COLUMN f_flow_organize.role_code IS '角色代码';

COMMENT ON COLUMN f_flow_organize.unit_order IS '机构顺序';

COMMENT ON COLUMN f_flow_organize.auth_desc IS '授权描述';

COMMENT ON COLUMN f_flow_organize.auth_time IS '授权时间';

COMMENT ON COLUMN f_flow_organize_define.module_id IS '业务模块ID';

COMMENT ON COLUMN f_flow_organize_define.role_code IS '角色代码';

COMMENT ON COLUMN f_flow_organize_define.role_name IS '角色名称';

COMMENT ON COLUMN f_flow_organize_define.role_order IS '角色顺序';

COMMENT ON COLUMN f_flow_organize_define.last_update_time IS '更新时间';

COMMENT ON COLUMN f_flow_organize_define.last_updator IS '更新人';

COMMENT ON COLUMN f_flow_role_define.module_id IS '业务模块ID';

COMMENT ON COLUMN f_flow_role_define.role_code IS '办件角色code';

COMMENT ON COLUMN f_flow_role_define.role_name IS '办件角色名称';

COMMENT ON COLUMN f_flow_role_define.formula_code IS '办件角色的约束范围';

COMMENT ON COLUMN f_flow_role_define.role_order IS '办件角色排序';

COMMENT ON COLUMN f_flow_role_define.last_updator IS '修改人';

COMMENT ON COLUMN f_flow_role_define.last_update_time IS '修改时间';

COMMENT ON COLUMN f_flow_runtime_warning.warning_id IS '预警ID';

COMMENT ON COLUMN f_flow_runtime_warning.flow_inst_id IS '流程实例ID';

COMMENT ON COLUMN f_flow_runtime_warning.node_inst_id IS '节点实例ID';

COMMENT ON COLUMN f_flow_runtime_warning.module_id IS '模块代码';

COMMENT ON COLUMN f_flow_runtime_warning.stage_code IS '流程代码';

COMMENT ON COLUMN f_flow_runtime_warning.obj_type IS '预警对象类型';

COMMENT ON COLUMN f_flow_runtime_warning.warning_type IS '预警类型';

COMMENT ON COLUMN f_flow_runtime_warning.warning_time IS '预警时间';

COMMENT ON COLUMN f_flow_runtime_warning.send_users IS '发送用户';

COMMENT ON COLUMN f_flow_runtime_warning.warning_msg IS '预警消息';

COMMENT ON COLUMN f_flow_stage.flow_inst_id IS '流程实例ID';

COMMENT ON COLUMN f_flow_stage.stage_code IS '阶段代码';

COMMENT ON COLUMN f_flow_stage.module_id IS '模块ID';

COMMENT ON COLUMN f_flow_stage.begin_time IS '阶段开始时间';

COMMENT ON COLUMN f_flow_stage.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_flow_stage.timer_status IS '计时状态';

COMMENT ON COLUMN f_flow_stage.warning_time IS '预警时间';

COMMENT ON COLUMN f_flow_stage.deadline_time IS '最后期限时间';

COMMENT ON COLUMN f_flow_stage.pause_time IS '暂停时间';

COMMENT ON COLUMN f_flow_stage_define.module_id IS '业务模块ID';

COMMENT ON COLUMN f_flow_stage_define.stage_code IS '阶段代码';

COMMENT ON COLUMN f_flow_stage_define.stage_name IS '阶段名称';

COMMENT ON COLUMN f_flow_stage_define.time_limit IS '时间限制';

COMMENT ON COLUMN f_flow_stage_define.expire_opt IS '超时操作';

COMMENT ON COLUMN f_flow_stage_define.stage_order IS '阶段排序';

COMMENT ON COLUMN f_flow_stage_define.expire_call_api IS '超时调用API';

COMMENT ON COLUMN f_flow_stage_define.warning_param IS '预警参数';

COMMENT ON COLUMN f_flow_transition.trans_id IS '流转ID';

COMMENT ON COLUMN f_flow_transition.flow_version IS '版本';

COMMENT ON COLUMN f_flow_transition.flow_code IS '流程代码';

COMMENT ON COLUMN f_flow_transition.trans_name IS '流转名称';

COMMENT ON COLUMN f_flow_transition.start_node_id IS '开始节点';

COMMENT ON COLUMN f_flow_transition.end_node_id IS '结束节点';

COMMENT ON COLUMN f_flow_transition.trans_condition IS '流转条件';

COMMENT ON COLUMN f_flow_transition.trans_desc IS '流转说明';

COMMENT ON COLUMN f_flow_transition.limit_type IS '时间限制类型';

COMMENT ON COLUMN f_flow_transition.time_limit IS '时间限制';

COMMENT ON COLUMN f_flow_transition.can_ignore IS '是否可以忽略';

COMMENT ON COLUMN f_flow_variable.flow_inst_id IS '流程实例ID';

COMMENT ON COLUMN f_flow_variable.run_token IS '运行令牌';

COMMENT ON COLUMN f_flow_variable.var_name IS '变量名';

COMMENT ON COLUMN f_flow_variable.var_value IS '变量值';

COMMENT ON COLUMN f_flow_variable.var_type IS '变量类型';

COMMENT ON COLUMN f_flow_variable_define.module_id IS '业务模块ID';

COMMENT ON COLUMN f_flow_variable_define.var_name IS '变量名';

COMMENT ON COLUMN f_flow_variable_define.var_desc IS '变量中文描述';

COMMENT ON COLUMN f_flow_variable_define.var_type IS '变量类型：E:集合 S:单值';

COMMENT ON COLUMN f_flow_variable_define.default_value IS '变量默认值';

COMMENT ON COLUMN f_flow_variable_define.last_update_time IS '修改时间';

COMMENT ON COLUMN f_flow_work_team.flow_inst_id IS '流程实例ID';

COMMENT ON COLUMN f_flow_work_team.role_code IS '角色代码';

COMMENT ON COLUMN f_flow_work_team.user_code IS '用户代码';

COMMENT ON COLUMN f_flow_work_team.user_order IS '用户顺序';

COMMENT ON COLUMN f_flow_work_team.auth_desc IS '授权描述';

COMMENT ON COLUMN f_flow_work_team.auth_time IS '授权时间';

COMMENT ON COLUMN f_flow_work_team.run_token IS '运行令牌';

COMMENT ON COLUMN f_help_doc.doc_id IS '文档ID';

COMMENT ON COLUMN f_help_doc.doc_title IS '文档标题';

COMMENT ON COLUMN f_help_doc.parent_doc_id IS '上级文档';

COMMENT ON COLUMN f_help_doc.doc_file IS '富文本 CLOB';

COMMENT ON COLUMN f_help_doc.top_unit IS '所属租户';

COMMENT ON COLUMN f_help_doc.application_id IS '业务系统ID';

COMMENT ON COLUMN f_help_doc.module_id IS '模块，或者表';

COMMENT ON COLUMN f_help_doc.owner_user IS '归属人员 null， 他有管理权';

COMMENT ON COLUMN f_help_doc.open_edit IS '是否开放编辑，默认为true';

COMMENT ON COLUMN f_help_doc.doc_order IS '顺序ID';

COMMENT ON COLUMN f_help_doc.last_updator IS '编辑人员';

COMMENT ON COLUMN f_help_doc.last_update_time IS '编辑时间';

COMMENT ON COLUMN f_i18n_messages.application_id IS '应用ID';

COMMENT ON COLUMN f_i18n_messages.msg_key IS '标签ID';

COMMENT ON COLUMN f_i18n_messages.msg_value IS '标签文本';

COMMENT ON COLUMN f_i18n_messages.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_i18n_messages.last_updator IS '更新人员';

COMMENT ON COLUMN f_im_conversation.user_code IS '会话归属用户';

COMMENT ON COLUMN f_im_conversation.conversation_type IS '会话类型';

COMMENT ON COLUMN f_im_conversation.target_id IS '对方ID';

COMMENT ON COLUMN f_im_conversation.target_name IS '对方名称';

COMMENT ON COLUMN f_im_conversation.last_msg_time IS '最后消息时间';

COMMENT ON COLUMN f_im_conversation.last_msg_type IS '最后消息类型';

COMMENT ON COLUMN f_im_conversation.last_msg_content IS '最后消息内容';

COMMENT ON COLUMN f_im_conversation.unread_count IS '未读信息数量';

COMMENT ON COLUMN f_im_group.group_id IS '群ID';

COMMENT ON COLUMN f_im_group.top_unit IS '所属租户';

COMMENT ON COLUMN f_im_group.group_type IS '群类别';

COMMENT ON COLUMN f_im_group.group_name IS '群名称';

COMMENT ON COLUMN f_im_group.creator IS '创建人';

COMMENT ON COLUMN f_im_group.create_time IS '创建时间';

COMMENT ON COLUMN f_im_group.group_notice IS '群描述';

COMMENT ON COLUMN f_im_group.is_deleted IS '是否已删除';

COMMENT ON COLUMN f_im_group_member.group_id IS '群组ID';

COMMENT ON COLUMN f_im_group_member.user_code IS '群成员';

COMMENT ON COLUMN f_im_group_member.group_memo IS '用户对群的备注';

COMMENT ON COLUMN f_im_group_member.group_alias IS '用户在群中的昵称';

COMMENT ON COLUMN f_im_group_member.join_time IS '用户加入时间';

COMMENT ON COLUMN f_im_group_member.last_read_time IS '最后阅读时间';

COMMENT ON COLUMN f_im_message.msg_id IS '消息ID';

COMMENT ON COLUMN f_im_message.msg_type IS '消息类别';

COMMENT ON COLUMN f_im_message.group_id IS '群ID';

COMMENT ON COLUMN f_im_message.sender IS '发送人';

COMMENT ON COLUMN f_im_message.sender_name IS '发送人名称';

COMMENT ON COLUMN f_im_message.receiver IS '接收人';

COMMENT ON COLUMN f_im_message.send_time IS '发送时间';

COMMENT ON COLUMN f_im_message.msg_state IS '阅读状态';

COMMENT ON COLUMN f_im_message.read_time IS '阅读（送达）时间';

COMMENT ON COLUMN f_im_message.content_type IS '消息类型';

COMMENT ON COLUMN f_im_message.content IS '消息内容';

COMMENT ON COLUMN f_im_message.extra_params IS '扩展参数';

COMMENT ON COLUMN f_login_info.user_code IS '用户ID';

COMMENT ON COLUMN f_login_info.login_source IS '登录源';

COMMENT ON COLUMN f_login_info.login_type IS '登录方式';

COMMENT ON COLUMN f_login_info.login_time IS '登录时间';

COMMENT ON COLUMN f_login_info.access_token IS '有效令牌';

COMMENT ON COLUMN f_login_info.auth_level IS '授权等级';

COMMENT ON COLUMN f_login_info.login_ip IS '登录IP';

COMMENT ON COLUMN f_login_info.top_unit IS '登录租户';

COMMENT ON COLUMN f_meta_column.table_id IS '表ID';

COMMENT ON COLUMN f_meta_column.column_name IS '字段名';

COMMENT ON COLUMN f_meta_column.field_label_name IS '字段展示名称';

COMMENT ON COLUMN f_meta_column.column_length IS '字段长度';

COMMENT ON COLUMN f_meta_column.scale IS '字段精度';

COMMENT ON COLUMN f_meta_column.access_type IS '存储类别';

COMMENT ON COLUMN f_meta_column.column_type IS '字段类型';

COMMENT ON COLUMN f_meta_column.field_type IS '属性类型';

COMMENT ON COLUMN f_meta_column.primary_key IS '是否主键';

COMMENT ON COLUMN f_meta_column.mandatory IS '是否必填';

COMMENT ON COLUMN f_meta_column.default_value IS '字段默认值';

COMMENT ON COLUMN f_meta_column.lazy_fetch IS '是否懒加载';

COMMENT ON COLUMN f_meta_column.column_comment IS '字段备注';

COMMENT ON COLUMN f_meta_column.column_order IS '字段排序';

COMMENT ON COLUMN f_meta_column.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_meta_column.last_updator IS '更新人';

COMMENT ON COLUMN f_meta_column.reference_type IS '引用类型';

COMMENT ON COLUMN f_meta_column.reference_data IS '引用数据';

COMMENT ON COLUMN f_meta_column.check_rule_id IS '校验规则ID';

COMMENT ON COLUMN f_meta_column.check_rule_params IS '校验规则参数';

COMMENT ON COLUMN f_meta_column.auto_create_rule IS '自动创建规则';

COMMENT ON COLUMN f_meta_column.auto_create_param IS '自动创建参数';

COMMENT ON COLUMN f_meta_column.auto_create_condition IS '自动创建条件';

COMMENT ON COLUMN f_meta_column.sensitive_type IS '脱敏规则';

COMMENT ON COLUMN f_meta_relation.relation_id IS '关联ID';

COMMENT ON COLUMN f_meta_relation.parent_table_id IS '父表ID';

COMMENT ON COLUMN f_meta_relation.child_table_id IS '子表ID';

COMMENT ON COLUMN f_meta_relation.relation_name IS '关联名称';

COMMENT ON COLUMN f_meta_relation.relation_detail IS '关联明细';

COMMENT ON COLUMN f_meta_relation.relation_comment IS '关联备注';

COMMENT ON COLUMN f_meta_relation.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_meta_relation.last_updator IS '更新人';

COMMENT ON COLUMN f_meta_table.table_id IS '表ID';

COMMENT ON COLUMN f_meta_table.table_label_name IS '表名称';

COMMENT ON COLUMN f_meta_table.service_id IS '数据库代码';

COMMENT ON COLUMN f_meta_table.table_name IS '数据表面名';

COMMENT ON COLUMN f_meta_table.table_type IS '表/视图 目前只能是表';

COMMENT ON COLUMN f_meta_table.access_type IS '系统 S / R 查询(只读)/ N 新建(读写)';

COMMENT ON COLUMN f_meta_table.table_comment IS '表备注信息';

COMMENT ON COLUMN f_meta_table.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_meta_table.last_updator IS '更新人';

COMMENT ON COLUMN f_meta_table.fulltext_search IS '全文检索文字';

COMMENT ON COLUMN f_meta_table.write_opt_log IS '是否修改日志';

COMMENT ON COLUMN f_meta_table.object_title IS '对象名称';

COMMENT ON COLUMN f_meta_table.table_state IS '待发布W、已发布S';

COMMENT ON COLUMN f_meta_table.delete_tag_field IS '删除标志字段名';

COMMENT ON COLUMN f_meta_table.check_version_field IS '校验版本字段';

COMMENT ON COLUMN f_mobile_apk_info.apk_id IS '应用安装包id';

COMMENT ON COLUMN f_mobile_apk_info.application_id IS '关联应用';

COMMENT ON COLUMN f_mobile_apk_info.apk_type IS '设备类别';

COMMENT ON COLUMN f_mobile_apk_info.apk_version IS '发行版本号';

COMMENT ON COLUMN f_mobile_apk_info.top_unit IS '所属租户';

COMMENT ON COLUMN f_mobile_apk_info.publish_date IS '发型日期';

COMMENT ON COLUMN f_mobile_apk_info.publish_desc IS '发行版本描述';

COMMENT ON COLUMN f_mobile_apk_info.apk_file_name IS '安装包文件名';

COMMENT ON COLUMN f_mobile_apk_info.apk_file_id IS '文件id';

COMMENT ON COLUMN f_mobile_apk_info.apk_file_size IS '文件大小';

COMMENT ON COLUMN f_mobile_apk_info.creator IS '上传人员';

COMMENT ON COLUMN f_mobile_apk_info.create_time IS '上传时间';

COMMENT ON COLUMN f_module_info.module_id IS '业务模块ID';

COMMENT ON COLUMN f_module_info.application_id IS '归属业务系统';

COMMENT ON COLUMN f_module_info.pre_module_id IS '上级业务模块';

COMMENT ON COLUMN f_module_info.module_name IS '业务名称';

COMMENT ON COLUMN f_module_info.module_type IS '模块类别';

COMMENT ON COLUMN f_module_info.page_code IS '入口页面代码';

COMMENT ON COLUMN f_module_info.is_in_toolbar IS '是否放入工具栏';

COMMENT ON COLUMN f_module_info.order_ind IS '业务顺序';

COMMENT ON COLUMN f_module_info.icon_uri IS '图标uri';

COMMENT ON COLUMN f_module_info.create_time IS '创建时间';

COMMENT ON COLUMN f_module_info.creator IS '创建人';

COMMENT ON COLUMN f_module_info.last_updator IS '更新人';

COMMENT ON COLUMN f_module_info.last_update_time IS '更新时间';

COMMENT ON COLUMN f_msg_push_device.user_code IS '用户代码';

COMMENT ON COLUMN f_msg_push_device.device_id IS '设备ID';

COMMENT ON COLUMN f_msg_push_device.last_activity_time IS '最后活跃时间';

COMMENT ON COLUMN f_msg_push_device.device_type IS '设备类别';

COMMENT ON COLUMN f_msg_push_device.device_name IS '设备名称';

COMMENT ON COLUMN f_one_time_page.page_id IS '页面ID';

COMMENT ON COLUMN f_one_time_page.top_unit IS '租户';

COMMENT ON COLUMN f_one_time_page.rel_msg_id IS '关联消息';

COMMENT ON COLUMN f_one_time_page.rel_entity_id IS '关联主体（人员/群）';

COMMENT ON COLUMN f_one_time_page.page_name IS '页面名称';

COMMENT ON COLUMN f_one_time_page.page_content IS '页面内容';

COMMENT ON COLUMN f_one_time_page.page_desc IS '页面描述';

COMMENT ON COLUMN f_one_time_page.create_time IS '生成时间';

COMMENT ON COLUMN f_one_time_page.creator IS '生成人员';

COMMENT ON COLUMN f_ontology_define.ontology_id IS '本体ID（语义 slug，模块内唯一）';

COMMENT ON COLUMN f_ontology_define.version IS '发布版本号，从 1 递增';

COMMENT ON COLUMN f_ontology_define.top_unit IS '租户ID';

COMMENT ON COLUMN f_ontology_define.application_id IS '业务系统ID';

COMMENT ON COLUMN f_ontology_define.module_id IS '业务模块ID（应用级共享本体等于 APPLICATION_ID）';

COMMENT ON COLUMN f_ontology_define.publish_state IS '发布状态: published/deprecated';

COMMENT ON COLUMN f_ontology_define.definition_json IS '合并后的完整本体定义 JSON（locode.business-ontology/v1）';

COMMENT ON COLUMN f_ontology_define.dependency_hash IS '发布时来源工件版本依赖 hash';

COMMENT ON COLUMN f_ontology_define.source_draft_id IS '来源草稿主文档 DOC_ID（顶层定义文档）';

COMMENT ON COLUMN f_ontology_define.published_by IS '发布人';

COMMENT ON COLUMN f_ontology_define.publish_time IS '发布时间';

COMMENT ON COLUMN f_ontology_dependency.ontology_id IS '本体ID';

COMMENT ON COLUMN f_ontology_dependency.version IS '发布版本号';

COMMENT ON COLUMN f_ontology_dependency.from_type IS '依赖方类型: object/property/link/action/lifecycle/policy/projection';

COMMENT ON COLUMN f_ontology_dependency.from_id IS '依赖方ID（属性用 objectId.propertyId）';

COMMENT ON COLUMN f_ontology_dependency.to_type IS '被依赖方类型: table/column/relation/dde-api/workflow/page/valueType/object/action/function';

COMMENT ON COLUMN f_ontology_dependency.to_id IS '被依赖方ID（平台真实ID或本体内语义ID）';

COMMENT ON COLUMN f_ontology_dependency.dependency_kind IS '依赖种类: source/implementation/reference/policy/projection';

COMMENT ON COLUMN f_ontology_dependency.required_version IS '要求的来源版本或内容 hash';

COMMENT ON COLUMN f_ontology_dependency.verification_state IS '验证状态: verified/stale/broken';

COMMENT ON COLUMN f_operation_log.log_id IS '日志ID';

COMMENT ON COLUMN f_operation_log.log_level IS '日志级别：0操作 1错误 2警告 3调试 4本机构 5本人';

COMMENT ON COLUMN f_operation_log.user_code IS '操作用户';

COMMENT ON COLUMN f_operation_log.unit_code IS '操作用户所属机构';

COMMENT ON COLUMN f_operation_log.top_unit IS '所属租户';

COMMENT ON COLUMN f_operation_log.correlation_id IS '请求协作号（调试跟踪）';

COMMENT ON COLUMN f_operation_log.opt_time IS '操作时间（epoch 毫秒，与 OperationLog.optTime 一致）';

COMMENT ON COLUMN f_operation_log.application_id IS '业务系统编号';

COMMENT ON COLUMN f_operation_log.module_id IS '业务模块编号';

COMMENT ON COLUMN f_operation_log.opt_method IS '业务操作方法 create/update/delete';

COMMENT ON COLUMN f_operation_log.opt_tag IS '业务对象组件，复合主键用&连接';

COMMENT ON COLUMN f_operation_log.login_ip IS '登录IP';

COMMENT ON COLUMN f_operation_log.opt_content IS '日志内容描述，可以是json';

COMMENT ON COLUMN f_operation_log.new_value IS '更新后新值，json格式';

COMMENT ON COLUMN f_operation_log.old_value IS '更新前旧值，json格式';

COMMENT ON COLUMN f_opt_api_draft.opt_api_id IS '接口ID（操作代码）';

COMMENT ON COLUMN f_opt_api_draft.opt_name IS '操作名称';

COMMENT ON COLUMN f_opt_api_draft.top_unit IS '所属租户';

COMMENT ON COLUMN f_opt_api_draft.application_id IS '关联应用ID';

COMMENT ON COLUMN f_opt_api_draft.module_id IS '业务模块编号';

COMMENT ON COLUMN f_opt_api_draft.opt_desc IS '操作说明';

COMMENT ON COLUMN f_opt_api_draft.route_url IS '路由 URL';

COMMENT ON COLUMN f_opt_api_draft.opt_order IS '方法排序';

COMMENT ON COLUMN f_opt_api_draft.data_opt_desc_json IS '操作流程图';

COMMENT ON COLUMN f_opt_api_draft.ext_props IS '保存kafka消息队列配置信息，独有的，公共的在资源管理界面配置';

COMMENT ON COLUMN f_opt_api_draft.schema_props IS '模式信息';

COMMENT ON COLUMN f_opt_api_draft.task_type IS '接口任务类型';

COMMENT ON COLUMN f_opt_api_draft.task_cron IS '定时任务定时器';

COMMENT ON COLUMN f_opt_api_draft.last_run_time IS '定时任务运行时间';

COMMENT ON COLUMN f_opt_api_draft.next_run_time IS '下次运行时间';

COMMENT ON COLUMN f_opt_api_draft.opt_status IS '业务状态';

COMMENT ON COLUMN f_opt_api_draft.publish_time IS '发布时间';

COMMENT ON COLUMN f_opt_api_draft.exit_when_error IS '需要回滚';

COMMENT ON COLUMN f_opt_api_draft.buffer_fresh_period IS '缓存时间';

COMMENT ON COLUMN f_opt_api_draft.buffer_fresh_period_type IS '缓存单位  1:分 2:时 3:日  -1:不缓存';

COMMENT ON COLUMN f_opt_api_draft.log_level IS '日志记录级别，1=ERROR,3=INFO,7=DEBUG';

COMMENT ON COLUMN f_opt_api_draft.is_deleted IS '是否禁用（是否逻辑删除），T：禁用，F：启用（默认）';

COMMENT ON COLUMN f_opt_api_draft.request_body_type IS 'api请求体数据类型  obj:对象，file:文件';

COMMENT ON COLUMN f_opt_api_draft.fall_back_level IS '熔断等级';

COMMENT ON COLUMN f_opt_api_draft.api_tag IS '标签';

COMMENT ON COLUMN f_opt_api_draft.creator IS '创建人';

COMMENT ON COLUMN f_opt_api_draft.last_updator IS '更新人';

COMMENT ON COLUMN f_opt_api_draft.create_time IS '创建时间';

COMMENT ON COLUMN f_opt_api_draft.last_update_time IS '更新时间';

COMMENT ON COLUMN f_opt_api_draft.fake_data IS '桩数据';

COMMENT ON COLUMN f_opt_api_info.opt_api_id IS '接口ID（操作代码）';

COMMENT ON COLUMN f_opt_api_info.opt_name IS '操作名称';

COMMENT ON COLUMN f_opt_api_info.top_unit IS '所属租户';

COMMENT ON COLUMN f_opt_api_info.application_id IS '关联应用ID';

COMMENT ON COLUMN f_opt_api_info.module_id IS '业务模块编号';

COMMENT ON COLUMN f_opt_api_info.opt_desc IS '操作说明';

COMMENT ON COLUMN f_opt_api_info.route_url IS '路由 URL';

COMMENT ON COLUMN f_opt_api_info.opt_order IS '方法排序';

COMMENT ON COLUMN f_opt_api_info.data_opt_desc_json IS '操作流程图';

COMMENT ON COLUMN f_opt_api_info.schema_props IS '模式信息';

COMMENT ON COLUMN f_opt_api_info.ext_props IS '保存kafka消息队列配置信息，独有的，公共的在资源管理界面配置';

COMMENT ON COLUMN f_opt_api_info.task_type IS '接口任务类别';

COMMENT ON COLUMN f_opt_api_info.task_cron IS '定时任务定时器';

COMMENT ON COLUMN f_opt_api_info.last_run_time IS '定时任务运行时间';

COMMENT ON COLUMN f_opt_api_info.next_run_time IS '下次运行时间';

COMMENT ON COLUMN f_opt_api_info.opt_status IS '业务状态（是否禁用）';

COMMENT ON COLUMN f_opt_api_info.publish_time IS '发布时间';

COMMENT ON COLUMN f_opt_api_info.exit_when_error IS '需要回滚';

COMMENT ON COLUMN f_opt_api_info.buffer_fresh_period IS '缓存时间';

COMMENT ON COLUMN f_opt_api_info.buffer_fresh_period_type IS '缓存单位  1:分 2:时 3:日  -1:不缓存';

COMMENT ON COLUMN f_opt_api_info.log_level IS '日志记录级别，1=ERROR,3=INFO,7=DEBUG';

COMMENT ON COLUMN f_opt_api_info.is_deleted IS '是否删除（是否逻辑删除），T：禁用，F：启用（默认）';

COMMENT ON COLUMN f_opt_api_info.request_body_type IS 'api请求体数据类型  obj:对象，file:文件';

COMMENT ON COLUMN f_opt_api_info.fall_back_level IS '熔断等级';

COMMENT ON COLUMN f_opt_api_info.api_tag IS '标签';

COMMENT ON COLUMN f_opt_api_info.creator IS '创建人';

COMMENT ON COLUMN f_opt_api_info.last_updator IS '更新人';

COMMENT ON COLUMN f_opt_api_info.create_time IS '创建时间';

COMMENT ON COLUMN f_opt_api_info.last_update_time IS '更新时间';

COMMENT ON COLUMN f_opt_api_info.fake_data IS '桩数据';

COMMENT ON COLUMN f_opt_data_scope.opt_scope_code IS '数据权限';

COMMENT ON COLUMN f_opt_data_scope.scope_name IS '数据权限名称';

COMMENT ON COLUMN f_opt_data_scope.module_id IS '业务模块ID';

COMMENT ON COLUMN f_opt_data_scope.filter_condition IS '过滤条件';

COMMENT ON COLUMN f_opt_data_scope.scope_memo IS '数据权限说明';

COMMENT ON COLUMN f_opt_data_scope.last_updator IS '更新人员';

COMMENT ON COLUMN f_opt_data_scope.last_update_time IS '更新时间';

COMMENT ON COLUMN f_opt_flow_no_info.owner_code IS '属主代码';

COMMENT ON COLUMN f_opt_flow_no_info.code_code IS '编码代码';

COMMENT ON COLUMN f_opt_flow_no_info.code_date IS '编码基础日期';

COMMENT ON COLUMN f_opt_flow_no_info.cur_no IS '当前序号';

COMMENT ON COLUMN f_opt_flow_no_info.last_code_time IS '最后编码日期';

COMMENT ON COLUMN f_opt_flow_no_info.create_time IS '创建时间';

COMMENT ON COLUMN f_opt_flow_no_pool.owner_code IS '属主编码';

COMMENT ON COLUMN f_opt_flow_no_pool.code_code IS '编码代码';

COMMENT ON COLUMN f_opt_flow_no_pool.code_date IS '编码基础日期';

COMMENT ON COLUMN f_opt_flow_no_pool.cur_no IS '缓存序号';

COMMENT ON COLUMN f_opt_flow_no_pool.create_time IS '创建时间';

COMMENT ON COLUMN f_page_define.page_id IS '页面id';

COMMENT ON COLUMN f_page_define.page_name IS '页面名称';

COMMENT ON COLUMN f_page_define.module_id IS '所属业务ID';

COMMENT ON COLUMN f_page_define.application_id IS '应用id';

COMMENT ON COLUMN f_page_define.model_comment IS '注释';

COMMENT ON COLUMN f_page_define.app_page_definition IS '移动页面json';

COMMENT ON COLUMN f_page_define.page_definition IS '页面定义json';

COMMENT ON COLUMN f_page_define.data_structure IS '数据结构';

COMMENT ON COLUMN f_page_define.publish_time IS '发布时间';

COMMENT ON COLUMN f_page_define.page_tag IS '页面标签';

COMMENT ON COLUMN f_page_define.is_deleted IS '是否逻辑删除，T：禁用，F：启用（默认）';

COMMENT ON COLUMN f_page_define.source_id IS '源追溯ID';

COMMENT ON COLUMN f_page_define.last_updator IS '更新人';

COMMENT ON COLUMN f_page_define.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_page_draft.page_id IS '页面id';

COMMENT ON COLUMN f_page_draft.page_name IS '页面名称';

COMMENT ON COLUMN f_page_draft.module_id IS '所属业务ID';

COMMENT ON COLUMN f_page_draft.application_id IS '应用id';

COMMENT ON COLUMN f_page_draft.model_comment IS '注释';

COMMENT ON COLUMN f_page_draft.app_page_definition IS '移动页面json';

COMMENT ON COLUMN f_page_draft.page_definition IS '页面定义json';

COMMENT ON COLUMN f_page_draft.data_structure IS '数据结构';

COMMENT ON COLUMN f_page_draft.publish_time IS '发布时间';

COMMENT ON COLUMN f_page_draft.page_tag IS '页面标签';

COMMENT ON COLUMN f_page_draft.is_deleted IS '是否逻辑删除，T：禁用，F：启用（默认）';

COMMENT ON COLUMN f_page_draft.source_id IS '源追溯ID';

COMMENT ON COLUMN f_page_draft.last_updator IS '更新人';

COMMENT ON COLUMN f_page_draft.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_role_formula.formula_code IS '表达式代码';

COMMENT ON COLUMN f_role_formula.formula_name IS '表达式名称';

COMMENT ON COLUMN f_role_formula.role_formula IS '权限表达式';

COMMENT ON COLUMN f_role_formula.role_type IS '表达式类别';

COMMENT ON COLUMN f_role_formula.top_unit IS '所属租户';

COMMENT ON COLUMN f_role_formula.formula_desc IS '表达式描述';

COMMENT ON COLUMN f_role_formula.last_updator IS '更新人';

COMMENT ON COLUMN f_role_formula.last_update_time IS '更新时间';

COMMENT ON COLUMN f_role_info.role_code IS '角色代码';

COMMENT ON COLUMN f_role_info.role_name IS '角色名称';

COMMENT ON COLUMN f_role_info.role_type IS '角色类别';

COMMENT ON COLUMN f_role_info.top_unit IS '所属租户';

COMMENT ON COLUMN f_role_info.application_id IS '业务系统ID';

COMMENT ON COLUMN f_role_info.role_desc IS '角色说明';

COMMENT ON COLUMN f_role_info.creator IS '创建人';

COMMENT ON COLUMN f_role_info.create_time IS '创建时间';

COMMENT ON COLUMN f_role_info.last_updator IS '最后更新人';

COMMENT ON COLUMN f_role_info.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_role_power.role_code IS '角色代码';

COMMENT ON COLUMN f_role_power.opt_api_id IS '操作代码';

COMMENT ON COLUMN f_role_power.power_type IS 'A: API, M: Module';

COMMENT ON COLUMN f_role_power.last_updator IS '更新人';

COMMENT ON COLUMN f_role_power.opt_scope_codes IS '数据权限[集合]';

COMMENT ON COLUMN f_role_power.last_update_time IS '更新时间';

COMMENT ON COLUMN f_role_relegate.relegate_id IS '委托ID';

COMMENT ON COLUMN f_role_relegate.grantor IS '委托人';

COMMENT ON COLUMN f_role_relegate.grantee IS '被委托人';

COMMENT ON COLUMN f_role_relegate.relegate_status IS '委托状态';

COMMENT ON COLUMN f_role_relegate.relegate_time IS '委托时间';

COMMENT ON COLUMN f_role_relegate.expire_time IS '过期时间';

COMMENT ON COLUMN f_role_relegate.unit_code IS '机构代码';

COMMENT ON COLUMN f_role_relegate.role_type IS '角色类型';

COMMENT ON COLUMN f_role_relegate.role_code IS '角色代码';

COMMENT ON COLUMN f_role_relegate.grant_desc IS '委托描述';

COMMENT ON COLUMN f_role_relegate.top_unit IS '租户代码';

COMMENT ON COLUMN f_role_relegate.application_id IS '应用ID';

COMMENT ON COLUMN f_role_relegate.module_id IS '业务模块';

COMMENT ON COLUMN f_role_relegate.last_updator IS '最后更新人';

COMMENT ON COLUMN f_role_relegate.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_system_notice.notice_id IS '通知ID';

COMMENT ON COLUMN f_system_notice.user_code IS '接收用户代码';

COMMENT ON COLUMN f_system_notice.extra_params IS '扩展属性';

COMMENT ON COLUMN f_system_notice.send_type IS '发送类别';

COMMENT ON COLUMN f_system_notice.notice_status IS '发送状态';

COMMENT ON COLUMN f_system_notice.notice_time IS '送达时间（阅读时间）';

COMMENT ON COLUMN f_system_notice.content_type IS '消息内容类别';

COMMENT ON COLUMN f_system_notice.msg_subject IS '主题';

COMMENT ON COLUMN f_system_notice.msg_content IS '正文';

COMMENT ON COLUMN f_system_notice.top_unit IS '所属租户';

COMMENT ON COLUMN f_system_notice.application_id IS '所属应用';

COMMENT ON COLUMN f_system_notice.module_id IS '关联业务类别';

COMMENT ON COLUMN f_system_notice.opt_tag IS '关联业务主键';

COMMENT ON COLUMN f_system_notice.opt_method IS '接口方法';

COMMENT ON COLUMN f_system_notice.create_time IS '创建时间';

COMMENT ON COLUMN f_system_notice.creator IS '创建人、发送人';

COMMENT ON COLUMN f_table_publish_log.publish_id IS '发布id';

COMMENT ON COLUMN f_table_publish_log.service_id IS '资源代码';

COMMENT ON COLUMN f_table_publish_log.table_id IS '表单主键';

COMMENT ON COLUMN f_table_publish_log.change_script IS '变更脚本';

COMMENT ON COLUMN f_table_publish_log.publish_comment IS '发布备注';

COMMENT ON COLUMN f_table_publish_log.publisher IS '发布人';

COMMENT ON COLUMN f_table_publish_log.publish_time IS '发布时间';

COMMENT ON COLUMN f_table_struct.table_id IS '表ID';

COMMENT ON COLUMN f_table_struct.service_id IS '资源代码';

COMMENT ON COLUMN f_table_struct.column_field_json IS '字段信息JSON';

COMMENT ON COLUMN f_table_struct.table_comment IS '表描述';

COMMENT ON COLUMN f_table_struct.table_label_name IS '表中文名';

COMMENT ON COLUMN f_table_struct.table_name IS '表名';

COMMENT ON COLUMN f_table_struct.table_type IS '表类别';

COMMENT ON COLUMN f_table_struct.view_sql IS '试图select语句';

COMMENT ON COLUMN f_table_struct.publish_status IS '发布状态';

COMMENT ON COLUMN f_table_struct.last_updator IS '更新人';

COMMENT ON COLUMN f_table_struct.last_update_time IS '最新更新时间';

COMMENT ON COLUMN f_table_struct.source_id IS '源头追踪ID-用于备份';

COMMENT ON COLUMN f_tenant_info.top_unit IS '租户机构代码';

COMMENT ON COLUMN f_tenant_info.tenant_name IS '租户名称';

COMMENT ON COLUMN f_tenant_info.own_user IS '租户所有人';

COMMENT ON COLUMN f_tenant_info.tenant_status IS '租户状态';

COMMENT ON COLUMN f_tenant_info.tenant_desc IS '租户描述';

COMMENT ON COLUMN f_tenant_info.use_limit_time IS '使用时间限制';

COMMENT ON COLUMN f_tenant_info.tenant_fee IS '剩余费用';

COMMENT ON COLUMN f_tenant_info.service_number_limit IS '数据库数量限制';

COMMENT ON COLUMN f_tenant_info.app_number_limit IS '应用数量限制';

COMMENT ON COLUMN f_tenant_info.file_space_limit IS '文件空间限制';

COMMENT ON COLUMN f_tenant_info.data_space_limit IS '数据空间限制';

COMMENT ON COLUMN f_tenant_info.user_number_limit IS '用户数量限制';

COMMENT ON COLUMN f_tenant_info.unit_number_limit IS '机构数量限制';

COMMENT ON COLUMN f_tenant_info.gateway_url IS '租户门户入口';

COMMENT ON COLUMN f_tenant_info.logo_file_id IS '租户logo文件';

COMMENT ON COLUMN f_tenant_info.creator IS '创建人';

COMMENT ON COLUMN f_tenant_info.create_time IS '创建时间';

COMMENT ON COLUMN f_tenant_info.last_updator IS '更新人';

COMMENT ON COLUMN f_tenant_info.last_update_time IS '更新时间';

COMMENT ON COLUMN f_tenant_member_apply.user_code IS '用户代码';

COMMENT ON COLUMN f_tenant_member_apply.top_unit IS '租户代码';

COMMENT ON COLUMN f_tenant_member_apply.inviter_user_code IS '申请人';

COMMENT ON COLUMN f_tenant_member_apply.apply_type IS '申请类型';

COMMENT ON COLUMN f_tenant_member_apply.apply_time IS '申请时间';

COMMENT ON COLUMN f_tenant_member_apply.apply_state IS '申请状态';

COMMENT ON COLUMN f_tenant_member_apply.apply_remark IS '申请说明';

COMMENT ON COLUMN f_tenant_member_apply.approve_remark IS '答复说明';

COMMENT ON COLUMN f_tenant_member_apply.unit_code IS '加入机构';

COMMENT ON COLUMN f_tenant_member_apply.user_station IS '加入的岗位';

COMMENT ON COLUMN f_tenant_member_apply.user_rank IS '加入的职务';

COMMENT ON COLUMN f_tenant_member_apply.post_rank IS '职级';

COMMENT ON COLUMN f_tenant_user_directory.directory_id IS '目录ID';

COMMENT ON COLUMN f_tenant_user_directory.directory_name IS '目录名称';

COMMENT ON COLUMN f_tenant_user_directory.top_unit IS '所属租户';

COMMENT ON COLUMN f_tenant_user_directory.directory_type IS '目录类型';

COMMENT ON COLUMN f_tenant_user_directory.directory_url IS '目录地址';

COMMENT ON COLUMN f_tenant_user_directory.can_login IS '是否可用与登录';

COMMENT ON COLUMN f_tenant_user_directory.user_name IS '用户名';

COMMENT ON COLUMN f_tenant_user_directory.user_pwd IS '密码';

COMMENT ON COLUMN f_tenant_user_directory.ext_props IS '扩展参数';

COMMENT ON COLUMN f_tenant_user_directory.default_rank IS '默认职务';

COMMENT ON COLUMN f_tenant_user_directory.default_station IS '默认岗位';

COMMENT ON COLUMN f_tenant_user_directory.default_user_role IS '默认角色代码';

COMMENT ON COLUMN f_tenant_user_directory.last_update_time IS '最后修改时间';

COMMENT ON COLUMN f_tenant_user_directory.last_updator IS '修改人员';

COMMENT ON COLUMN f_third_auth_state.state_id IS '状态ID';

COMMENT ON COLUMN f_third_auth_state.auth_type IS '认证类型: WX/DD/QQ/FS/SCAN';

COMMENT ON COLUMN f_third_auth_state.auth_action IS '操作类型: BIND/LOGIN';

COMMENT ON COLUMN f_third_auth_state.user_code IS '用户ID(绑定时必填)';

COMMENT ON COLUMN f_third_auth_state.client_type IS '客户端类型: WEB/APP/H5';

COMMENT ON COLUMN f_third_auth_state.redirect_uri IS '前端回调地址';

COMMENT ON COLUMN f_third_auth_state.auth_status IS '状态: P(待处理)/S(已扫描)/C(已确认)/E(过期)/F(失败)';

COMMENT ON COLUMN f_third_auth_state.third_user_id IS '第三方用户ID';

COMMENT ON COLUMN f_third_auth_state.third_user_info IS '第三方用户信息JSON';

COMMENT ON COLUMN f_third_auth_state.session_id IS '关联会话ID';

COMMENT ON COLUMN f_third_auth_state.create_time IS '创建时间';

COMMENT ON COLUMN f_third_auth_state.expire_time IS '失效时间';

COMMENT ON COLUMN f_third_auth_state.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_third_auth_state.top_unit IS '租户代码';

COMMENT ON COLUMN f_third_auth_state.application_id IS '登录的应用代码';

COMMENT ON COLUMN f_unit_info.unit_code IS '机构代码';

COMMENT ON COLUMN f_unit_info.top_unit IS '租户顶级机构';

COMMENT ON COLUMN f_unit_info.parent_unit IS '上级机构';

COMMENT ON COLUMN f_unit_info.unit_path IS '机构层级关系树';

COMMENT ON COLUMN f_unit_info.unit_type IS '机构类别';

COMMENT ON COLUMN f_unit_info.unit_status IS '机构状态';

COMMENT ON COLUMN f_unit_info.unit_name IS '机构名称';

COMMENT ON COLUMN f_unit_info.social_credit_id IS '统一社会信用代码';

COMMENT ON COLUMN f_unit_info.english_name IS '英文名(外文名）';

COMMENT ON COLUMN f_unit_info.unit_short_name IS '机构简称';

COMMENT ON COLUMN f_unit_info.unit_word IS '机构自定义编码';

COMMENT ON COLUMN f_unit_info.unit_tag IS '机构标记';

COMMENT ON COLUMN f_unit_info.unit_order IS '机构排序';

COMMENT ON COLUMN f_unit_info.unit_grade IS '机构等级';

COMMENT ON COLUMN f_unit_info.dep_no IS '机构编码';

COMMENT ON COLUMN f_unit_info.unit_desc IS '机购描述';

COMMENT ON COLUMN f_unit_info.creator IS '创建人';

COMMENT ON COLUMN f_unit_info.create_time IS '创建时间';

COMMENT ON COLUMN f_unit_info.last_updator IS '最后更新人员';

COMMENT ON COLUMN f_unit_info.last_update_time IS '更新时间';

COMMENT ON COLUMN f_user_app_set_up.user_code IS '用户id';

COMMENT ON COLUMN f_user_app_set_up.application_id IS '业务系统ID';

COMMENT ON COLUMN f_user_app_set_up.user_set_up IS '用户设置';

COMMENT ON COLUMN f_user_app_set_up.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_user_bind_info.user_code IS '用户ID';

COMMENT ON COLUMN f_user_bind_info.info_type IS '信息类别';

COMMENT ON COLUMN f_user_bind_info.bind_id IS '绑定设备账号ID';

COMMENT ON COLUMN f_user_bind_info.bind_time IS '绑定时间';

COMMENT ON COLUMN f_user_bind_info.public_key IS '仅 UK 类型使用：Base64 编码的 X.509 SubjectPublicKeyInfo';

COMMENT ON COLUMN f_user_info.user_code IS '用户id';

COMMENT ON COLUMN f_user_info.user_name IS '用户姓名';

COMMENT ON COLUMN f_user_info.login_name IS '用户昵称用户登录名';

COMMENT ON COLUMN f_user_info.english_name IS '英文名（外文名）';

COMMENT ON COLUMN f_user_info.user_type IS '用户类别';

COMMENT ON COLUMN f_user_info.user_status IS '用户状态';

COMMENT ON COLUMN f_user_info.user_pin IS '用户密码';

COMMENT ON COLUMN f_user_info.user_sex IS '性别';

COMMENT ON COLUMN f_user_info.avatar_image IS '用户头像';

COMMENT ON COLUMN f_user_info.user_birthday IS '生日';

COMMENT ON COLUMN f_user_info.phone_number IS '注册手机号';

COMMENT ON COLUMN f_user_info.pwd_expired_time IS '密码有效期';

COMMENT ON COLUMN f_user_info.email_id IS 'email';

COMMENT ON COLUMN f_user_info.id_card_no IS '身份证';

COMMENT ON COLUMN f_user_info.user_word IS '用户自定义编码';

COMMENT ON COLUMN f_user_info.user_tag IS '用户标签';

COMMENT ON COLUMN f_user_info.user_order IS '用户排序号';

COMMENT ON COLUMN f_user_info.user_desc IS '描述';

COMMENT ON COLUMN f_user_info.creator IS '创建人';

COMMENT ON COLUMN f_user_info.create_time IS '创建日期';

COMMENT ON COLUMN f_user_info.last_updator IS '最后更新人';

COMMENT ON COLUMN f_user_info.last_update_time IS '最后更新时间';

COMMENT ON COLUMN f_user_info.job_number IS '用户工号';

COMMENT ON COLUMN f_user_role.user_code IS '用户代码';

COMMENT ON COLUMN f_user_role.role_code IS '角色代码';

COMMENT ON COLUMN f_user_role.change_desc IS '授予说明';

COMMENT ON COLUMN f_user_role.create_time IS '创建时间';

COMMENT ON COLUMN f_user_role.creator IS '创建人';

COMMENT ON COLUMN f_user_unit.user_unit_id IS '用户机构编码';

COMMENT ON COLUMN f_user_unit.unit_code IS '机构代码';

COMMENT ON COLUMN f_user_unit.user_code IS '用户代码';

COMMENT ON COLUMN f_user_unit.top_unit IS '顶级机构';

COMMENT ON COLUMN f_user_unit.user_station IS '岗位';

COMMENT ON COLUMN f_user_unit.user_rank IS '职务';

COMMENT ON COLUMN f_user_unit.post_rank IS '职级';

COMMENT ON COLUMN f_user_unit.rel_type IS '关联类型';

COMMENT ON COLUMN f_user_unit.user_order IS '用户排序';

COMMENT ON COLUMN f_user_unit.rank_memo IS '备注';

COMMENT ON COLUMN f_user_unit.last_updator IS '更新人';

COMMENT ON COLUMN f_user_unit.last_update_time IS '更新时间';

COMMENT ON COLUMN f_verify_code.verify_id IS 'ID（手机号或者邮箱）';

COMMENT ON COLUMN f_verify_code.rand_code IS '随机码';

COMMENT ON COLUMN f_verify_code.send_time IS '发送时间';

COMMENT ON COLUMN f_verify_code.send_params IS '发送参数';

COMMENT ON COLUMN f_work_calendar.work_day IS '工作日期';

COMMENT ON COLUMN f_work_calendar.day_type IS 'A:工作日放假，B:周末调休成工作时间 C 正常上班 D正常休假';

COMMENT ON COLUMN f_work_calendar.work_time_type IS '工作时间范围类别';

COMMENT ON COLUMN f_work_calendar.work_day_desc IS '工作日描述';

COMMENT ON COLUMN f_work_calendar.top_unit IS '所属租户';

COMMENT ON COLUMN f_work_group.group_id IS '组id';

COMMENT ON COLUMN f_work_group.user_code IS '用户代码';

COMMENT ON COLUMN f_work_group.role_code IS '角色';

COMMENT ON COLUMN f_work_group.user_order IS '排序号';

COMMENT ON COLUMN f_work_group.auth_desc IS '授权说明';

COMMENT ON COLUMN f_work_group.creator IS '创建人';

COMMENT ON COLUMN f_work_group.create_time IS '创建时间';

CREATE OR REPLACE VIEW v_flow_inst_state AS
SELECT aa.flow_inst_id AS flow_inst_id,
       string_agg(DISTINCT bb.node_name, ',') AS node_name
FROM f_flow_node_instance cc
JOIN f_flow_instance aa ON aa.flow_inst_id = cc.flow_inst_id
JOIN f_flow_node_info bb ON cc.node_id = bb.node_id
GROUP BY aa.flow_inst_id;
