-- Explicit migration only. This file does not publish or modify business database structures.
CREATE TABLE IF NOT EXISTS f_application_import_session (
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
  CONTEXT_JSON longtext NOT NULL,
  PLAN_JSON longtext,
  RESULT_JSON longtext,
  CREATE_TIME datetime NOT NULL,
  LAST_UPDATE_TIME datetime NOT NULL,
  PRIMARY KEY (SESSION_ID),
  UNIQUE KEY uk_import_session_key (APPLICATION_ID,PROJECT_IDENTITY,CREATOR,IDEMPOTENCY_KEY),
  KEY idx_import_session_scope (TOP_UNIT,APPLICATION_ID,CREATOR,CREATE_TIME)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
