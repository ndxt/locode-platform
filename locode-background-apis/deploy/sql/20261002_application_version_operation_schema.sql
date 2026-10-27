-- S05 MySQL 8 explicit migration. Creates only the operation journal, never schedules/resumes work.
-- Back up an existing table first. A conflicting existing schema or invalid row blocks this script.
-- For JDBC execution omit DELIMITER and send CREATE PROCEDURE as a complete statement.
DROP PROCEDURE IF EXISTS locode_s05_operation_schema;
DELIMITER $$
CREATE PROCEDURE locode_s05_operation_schema()
BEGIN
    DECLARE expected_columns JSON;
    CREATE TABLE IF NOT EXISTS F_APPLICATION_VERSION_OPERATION (
        OPERATION_ID CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        TOP_UNIT VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        APPLICATION_ID VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        PROJECT_IDENTITY CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        OPERATION_TYPE VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        IDEMPOTENCY_KEY VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        REQUEST_FINGERPRINT CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        OPERATION_STATE VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        OPERATION_PHASE VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        EXPECTED_REVISION BIGINT NOT NULL,
        EXPECTED_GENERATION BIGINT NOT NULL,
        EXPECTED_HEAD VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        CONTENT_DIGEST CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        ARTIFACT_KEY VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        PROTECTION_ARTIFACT_KEY VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        FROZEN_INPUT_JSON LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        CHECKPOINT_JSON LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        RESULT_JSON LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        ERROR_CODE VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        ERROR_DETAIL VARCHAR(2000) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        CREATE_TIME DATETIME NOT NULL,
        LAST_UPDATE_TIME DATETIME NOT NULL,
        CREATOR VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        LAST_OPERATOR VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        PRIMARY KEY (OPERATION_ID),
        UNIQUE KEY uk_operation_idempotency (TOP_UNIT, APPLICATION_ID, IDEMPOTENCY_KEY),
        KEY idx_operation_project_state (TOP_UNIT, APPLICATION_ID, OPERATION_STATE, CREATE_TIME),
        CONSTRAINT ck_operation_revision CHECK (EXPECTED_REVISION >= 0 AND EXPECTED_GENERATION >= 0),
        CONSTRAINT ck_operation_type CHECK (OPERATION_TYPE IN ('SNAPSHOT','RESTORE','RELEASE','IMPORT','GIT_SYNC')),
        CONSTRAINT ck_operation_state CHECK (OPERATION_STATE IN ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED')),
        CONSTRAINT ck_operation_phase CHECK (OPERATION_PHASE IN ('PREPARED','ARTIFACT_READY','DB_APPLIED','LOCAL_COMMITTED','TAG_CREATED','BRANCH_PUSHED','TAG_PUSHED','REMOTE_VERIFIED','COMPLETED'))
    ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

    SET expected_columns = JSON_ARRAY(
        JSON_ARRAY('OPERATION_ID','char',22,'NO','ascii','ascii_bin'),
        JSON_ARRAY('TOP_UNIT','varchar',32,'NO','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('APPLICATION_ID','varchar',32,'NO','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('PROJECT_IDENTITY','char',22,'NO','ascii','ascii_bin'),
        JSON_ARRAY('OPERATION_TYPE','varchar',16,'NO','ascii','ascii_bin'),
        JSON_ARRAY('IDEMPOTENCY_KEY','varchar',64,'NO','ascii','ascii_bin'),
        JSON_ARRAY('REQUEST_FINGERPRINT','char',64,'NO','ascii','ascii_bin'),
        JSON_ARRAY('OPERATION_STATE','varchar',16,'NO','ascii','ascii_bin'),
        JSON_ARRAY('OPERATION_PHASE','varchar',32,'NO','ascii','ascii_bin'),
        JSON_ARRAY('EXPECTED_REVISION','bigint',NULL,'NO',NULL,NULL),
        JSON_ARRAY('EXPECTED_GENERATION','bigint',NULL,'NO',NULL,NULL),
        JSON_ARRAY('EXPECTED_HEAD','varchar',64,'YES','ascii','ascii_bin'),
        JSON_ARRAY('CONTENT_DIGEST','char',64,'YES','ascii','ascii_bin'),
        JSON_ARRAY('ARTIFACT_KEY','varchar',255,'YES','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('PROTECTION_ARTIFACT_KEY','varchar',255,'YES','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('FROZEN_INPUT_JSON','longtext',NULL,'YES','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('CHECKPOINT_JSON','longtext',NULL,'YES','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('RESULT_JSON','longtext',NULL,'YES','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('ERROR_CODE','varchar',64,'YES','ascii','ascii_bin'),
        JSON_ARRAY('ERROR_DETAIL','varchar',2000,'YES','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('CREATE_TIME','datetime',NULL,'NO',NULL,NULL),
        JSON_ARRAY('LAST_UPDATE_TIME','datetime',NULL,'NO',NULL,NULL),
        JSON_ARRAY('CREATOR','varchar',32,'NO','utf8mb4','utf8mb4_bin'),
        JSON_ARRAY('LAST_OPERATOR','varchar',32,'NO','utf8mb4','utf8mb4_bin'));
    IF (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION') <> 24
        OR EXISTS (SELECT 1 FROM JSON_TABLE(expected_columns,'$[*]' COLUMNS(
            column_name VARCHAR(64) PATH '$[0]', data_type VARCHAR(32) PATH '$[1]', maximum_length BIGINT PATH '$[2]',
            nullable VARCHAR(3) PATH '$[3]', charset_name VARCHAR(32) PATH '$[4]', collation_name VARCHAR(64) PATH '$[5]')) expected
            LEFT JOIN information_schema.columns actual ON actual.table_schema=DATABASE() AND actual.table_name='F_APPLICATION_VERSION_OPERATION'
                AND actual.column_name=expected.column_name
            WHERE actual.column_name IS NULL OR actual.data_type<>expected.data_type OR actual.is_nullable<>expected.nullable
                OR (expected.data_type<>'longtext' AND NOT (actual.character_maximum_length <=> expected.maximum_length))
                OR (expected.data_type='longtext' AND actual.character_octet_length<>4294967295)
                OR NOT (actual.character_set_name <=> expected.charset_name) OR NOT (actual.collation_name <=> expected.collation_name)
                OR actual.column_default IS NOT NULL OR actual.extra<>''
                OR (expected.data_type='bigint' AND actual.column_type<>'bigint')
                OR (expected.data_type='datetime' AND actual.datetime_precision<>0)) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 conflicting operation columns; audit before changing existing data';
    END IF;
    IF (SELECT ENGINE FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION') <> 'InnoDB' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 operation table requires InnoDB';
    END IF;
    IF (SELECT COUNT(DISTINCT index_name) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION') <> 3
        OR (SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION' AND constraint_type='FOREIGN KEY') <> 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 unexpected journal indexes or cascading foreign keys';
    END IF;
    IF COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') FROM information_schema.statistics
        WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION' AND index_name='PRIMARY' AND non_unique=0 AND sub_part IS NULL) <> 'OPERATION_ID'
        , TRUE)
        OR COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') FROM information_schema.statistics
        WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION' AND index_name='uk_operation_idempotency' AND non_unique=0 AND sub_part IS NULL) <> 'TOP_UNIT,APPLICATION_ID,IDEMPOTENCY_KEY', TRUE)
        OR COALESCE((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',') FROM information_schema.statistics
        WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION' AND index_name='idx_operation_project_state' AND non_unique=1 AND sub_part IS NULL) <> 'TOP_UNIT,APPLICATION_ID,OPERATION_STATE,CREATE_TIME', TRUE) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 conflicting operation indexes';
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='F_APPLICATION_VERSION_OPERATION'
        AND constraint_type='CHECK' AND constraint_name IN ('ck_operation_revision','ck_operation_type','ck_operation_state','ck_operation_phase') AND enforced='YES') <> 4 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 required enforced operation checks are missing';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.check_constraints checks
        JOIN information_schema.table_constraints tables ON tables.constraint_schema=checks.constraint_schema
            AND tables.constraint_name=checks.constraint_name
        WHERE tables.constraint_schema=DATABASE() AND tables.table_name='F_APPLICATION_VERSION_OPERATION' AND tables.constraint_type='CHECK'
            -- MySQL 8.0.30 information_schema renders literal quotes as backslash-quote.
            -- Decode only that presentation escape; other backslashes/expressions remain unequal.
            AND REPLACE(REPLACE(REPLACE(LOWER(REGEXP_REPLACE(
                REPLACE(checks.check_clause,CONCAT(CHAR(92),CHAR(39)),CHAR(39)),
                '[[:space:]`()]+','')),'_ascii',''),'_utf8mb4',''),'_utf8','')
            <> CASE tables.constraint_name
                WHEN 'ck_operation_revision' THEN 'expected_revision>=0andexpected_generation>=0'
                WHEN 'ck_operation_type' THEN 'operation_typein''snapshot'',''restore'',''release'',''import'',''git_sync'''
                WHEN 'ck_operation_state' THEN 'operation_statein''running'',''needs_review'',''failed'',''succeeded'',''abandoned'''
                WHEN 'ck_operation_phase' THEN 'operation_phasein''prepared'',''artifact_ready'',''db_applied'',''local_committed'',''tag_created'',''branch_pushed'',''tag_pushed'',''remote_verified'',''completed'''
                ELSE '' END) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 conflicting operation check expressions';
    END IF;
    IF EXISTS (SELECT 1 FROM F_APPLICATION_VERSION_OPERATION WHERE EXPECTED_REVISION<0 OR EXPECTED_GENERATION<0
        OR OPERATION_ID NOT REGEXP '^[A-Za-z0-9_-]{22}$' OR PROJECT_IDENTITY NOT REGEXP '^[A-Za-z0-9_-]{22}$'
        OR IDEMPOTENCY_KEY NOT REGEXP '^[!-~]{1,64}$' OR REQUEST_FINGERPRINT NOT REGEXP '^[0-9a-f]{64}$'
        OR (CONTENT_DIGEST IS NOT NULL AND CONTENT_DIGEST NOT REGEXP '^[0-9a-f]{64}$')
        OR (EXPECTED_HEAD IS NOT NULL AND EXPECTED_HEAD NOT REGEXP '^([0-9a-f]{40}|[0-9a-f]{64})$')
        OR OPERATION_TYPE NOT IN ('SNAPSHOT','RESTORE','RELEASE','IMPORT','GIT_SYNC') OR OPERATION_STATE NOT IN ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED')
        OR OPERATION_PHASE NOT IN ('PREPARED','ARTIFACT_READY','DB_APPLIED','LOCAL_COMMITTED','TAG_CREATED','BRANCH_PUSHED','TAG_PUSHED','REMOTE_VERIFIED','COMPLETED')
        OR (FROZEN_INPUT_JSON IS NOT NULL AND NOT JSON_VALID(FROZEN_INPUT_JSON))
        OR (CHECKPOINT_JSON IS NOT NULL AND NOT JSON_VALID(CHECKPOINT_JSON)) OR (RESULT_JSON IS NOT NULL AND NOT JSON_VALID(RESULT_JSON))) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S05 invalid existing journal rows; preserve and audit them';
    END IF;
END$$
DELIMITER ;
CALL locode_s05_operation_schema();
DROP PROCEDURE locode_s05_operation_schema;
