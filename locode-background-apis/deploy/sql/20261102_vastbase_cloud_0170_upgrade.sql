-- Vastbase G100 / PostgreSQL mode. Apply only after a coordinated backup and schema audit.
-- No application records or business database tables are created, updated or deleted.
BEGIN;
SET LOCAL statement_timeout = '30s';

DO $$
DECLARE
  column_count integer;
BEGIN
  SELECT count(*) INTO column_count FROM information_schema.columns
  WHERE table_schema='public'
    AND table_name IN ('f_application_version','f_application_version_operation')
    AND column_name IN ('project_identity','operation_id')
    AND character_maximum_length IN (22,32);
  IF column_count <> 4 THEN
    RAISE EXCEPTION 'Unexpected version identity schema; audit before migration';
  END IF;
  IF EXISTS (SELECT 1 FROM f_application_version WHERE project_identity IS NULL OR tag_name IS NULL)
     OR EXISTS (SELECT 1 FROM f_application_version GROUP BY project_identity,tag_name HAVING count(*)>1) THEN
    RAISE EXCEPTION 'Unresolved release identity or duplicate tag; preserve original records';
  END IF;
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid='f_application_version_operation'::regclass
      AND conname IN ('f_application_version_operation_ck_operation_state',
                      'f_application_version_operation_ck_operation_type')) <> 2 THEN
    RAISE EXCEPTION 'Unexpected version-operation checks; audit before migration';
  END IF;
END $$;

-- VARCHAR avoids PostgreSQL CHAR padding changing the observable UUID22 values.
ALTER TABLE f_application_version
  ALTER COLUMN project_identity TYPE varchar(32),
  ALTER COLUMN operation_id TYPE varchar(32);
ALTER TABLE f_application_version_operation
  ALTER COLUMN project_identity TYPE varchar(32),
  ALTER COLUMN operation_id TYPE varchar(32);

ALTER TABLE f_application_version_operation
  DROP CONSTRAINT f_application_version_operation_ck_operation_state,
  ADD CONSTRAINT f_application_version_operation_ck_operation_state
    CHECK (operation_state IN ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED')),
  DROP CONSTRAINT f_application_version_operation_ck_operation_type,
  ADD CONSTRAINT f_application_version_operation_ck_operation_type
    CHECK (operation_type IN ('SNAPSHOT','RESTORE','RELEASE','IMPORT','GIT_SYNC'));

DROP INDEX f_application_version_uk_version_tag;
CREATE UNIQUE INDEX f_application_version_uk_version_tag
  ON f_application_version(project_identity,tag_name);

CREATE TABLE IF NOT EXISTS f_application_import_session (
  session_id varchar(22) NOT NULL PRIMARY KEY,
  top_unit varchar(32) NOT NULL,
  application_id varchar(32) NOT NULL,
  project_identity varchar(22) NOT NULL,
  creator varchar(32) NOT NULL,
  idempotency_key varchar(64) NOT NULL,
  request_fingerprint varchar(64) NOT NULL,
  session_state varchar(32) NOT NULL,
  session_revision bigint NOT NULL,
  content_digest varchar(64) NOT NULL,
  artifact_key varchar(255) NOT NULL,
  context_json text NOT NULL,
  plan_json text,
  result_json text,
  create_time timestamp NOT NULL,
  last_update_time timestamp NOT NULL,
  CONSTRAINT uk_import_session_key UNIQUE
    (application_id,project_identity,creator,idempotency_key)
);
DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema='public' AND table_name='f_application_import_session') <> 16 THEN
    RAISE EXCEPTION 'Unexpected import session schema; preserve existing table';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public'
                 AND indexname='idx_import_session_scope') THEN
    CREATE INDEX idx_import_session_scope
      ON f_application_import_session(top_unit,application_id,creator,create_time);
  END IF;
END $$;
ALTER TABLE f_application_import_session OWNER TO locode_app;
COMMIT;
