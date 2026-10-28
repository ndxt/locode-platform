-- S09 MySQL 8 explicit release migration. No application startup DDL and no legacy-version promotion.
-- Back up F_APPLICATION_VERSION first. Existing historical rows/unused physical columns are preserved.
-- Old rows keep RELEASE_STATE/FORMAT_VERSION NULL and are excluded from the new release API.
-- For JDBC execution omit DELIMITER and execute CREATE PROCEDURE as one complete statement.
DROP PROCEDURE IF EXISTS locode_s09_release_schema;
DELIMITER $$
CREATE PROCEDURE locode_s09_release_schema()
BEGIN
    DECLARE expected_columns JSON;
    CREATE TABLE IF NOT EXISTS F_APPLICATION_VERSION (
        APP_VERSION_ID VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        APPLICATION_ID VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        TOP_UNIT VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        PROJECT_IDENTITY CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
        VERSION_LABEL VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        FORMAT_VERSION INT NULL,
        CONTENT_DIGEST CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        REPOSITORY_KEY CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        GIT_COMMIT_ID VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        TAG_NAME VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        TAG_OBJECT_ID VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
        RELEASE_STATE VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
        OPERATION_ID CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
        NOTE_INFO VARCHAR(2000) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        CREATE_TIME DATETIME NULL,
        CREATOR VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        RELEASE_TIME DATETIME NULL,
        PRIMARY KEY (APP_VERSION_ID)
    ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

    -- Audit existing columns before widening or adding. Never drop/rename real user data.
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION'
        AND column_name NOT IN ('APP_VERSION_ID','APPLICATION_ID','TOP_UNIT','PROJECT_IDENTITY','VERSION_LABEL','FORMAT_VERSION',
            'CONTENT_DIGEST','REPOSITORY_KEY','GIT_COMMIT_ID','TAG_NAME','TAG_OBJECT_ID','RELEASE_STATE','OPERATION_ID',
            'NOTE_INFO','CREATE_TIME','CREATOR','RELEASE_TIME','SOURCE_TYPE','VERSION_TYPE','BACKUP_FILE_PATH','MERGE_STATUS','MERGE_TIME')) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 unexpected existing version columns; classify real data before migration';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='TOP_UNIT') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD TOP_UNIT VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='PROJECT_IDENTITY') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD PROJECT_IDENTITY CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='FORMAT_VERSION') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD FORMAT_VERSION INT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='CONTENT_DIGEST') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD CONTENT_DIGEST CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='REPOSITORY_KEY') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD REPOSITORY_KEY CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='TAG_NAME') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD TAG_NAME VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='TAG_OBJECT_ID') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD TAG_OBJECT_ID VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='RELEASE_STATE') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD RELEASE_STATE VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='OPERATION_ID') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD OPERATION_ID CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='RELEASE_TIME') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD RELEASE_TIME DATETIME NULL;
    END IF;

    -- Known original mapped columns are widened/re-collated without truncation.
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='GIT_COMMIT_ID'
            AND data_type='varchar' AND character_maximum_length=48 AND is_nullable='YES') THEN
        ALTER TABLE F_APPLICATION_VERSION MODIFY GIT_COMMIT_ID VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND column_name='VERSION_LABEL'
            AND data_type='varchar' AND character_maximum_length=200 AND is_nullable='YES' AND collation_name<>'utf8mb4_bin') THEN
        ALTER TABLE F_APPLICATION_VERSION MODIFY VERSION_LABEL VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL;
    END IF;

    SET expected_columns=JSON_ARRAY(
        JSON_ARRAY('APP_VERSION_ID','varchar',32,'NO'),
        JSON_ARRAY('APPLICATION_ID','varchar',32,'YES'),
        JSON_ARRAY('TOP_UNIT','varchar',32,'YES'),
        JSON_ARRAY('PROJECT_IDENTITY','char',32,'YES'),
        JSON_ARRAY('VERSION_LABEL','varchar',200,'YES'),
        JSON_ARRAY('FORMAT_VERSION','int',NULL,'YES'),
        JSON_ARRAY('CONTENT_DIGEST','char',64,'YES'),
        JSON_ARRAY('REPOSITORY_KEY','char',64,'YES'),
        JSON_ARRAY('GIT_COMMIT_ID','varchar',64,'YES'),
        JSON_ARRAY('TAG_NAME','varchar',255,'YES'),
        JSON_ARRAY('TAG_OBJECT_ID','varchar',64,'YES'),
        JSON_ARRAY('RELEASE_STATE','varchar',16,'YES'),
        JSON_ARRAY('OPERATION_ID','char',32,'YES'),
        JSON_ARRAY('NOTE_INFO','varchar',2000,'YES'),
        JSON_ARRAY('CREATE_TIME','datetime',NULL,'YES'),
        JSON_ARRAY('CREATOR','varchar',32,'YES'),
        JSON_ARRAY('RELEASE_TIME','datetime',NULL,'YES'));
    IF EXISTS (SELECT 1 FROM JSON_TABLE(expected_columns,'$[*]' COLUMNS(
        expected_name VARCHAR(64) PATH '$[0]', expected_type VARCHAR(32) PATH '$[1]', expected_length INT PATH '$[2]', expected_nullable VARCHAR(3) PATH '$[3]')) e
        LEFT JOIN information_schema.columns c ON c.table_schema=DATABASE() AND c.table_name='F_APPLICATION_VERSION' AND c.column_name=e.expected_name
        WHERE c.column_name IS NULL OR c.data_type<>e.expected_type OR NOT(c.character_maximum_length <=> e.expected_length) OR c.is_nullable<>e.expected_nullable) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 mapped version column type/length/nullability mismatch; no silent coercion';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION'
        AND column_name IN ('PROJECT_IDENTITY','CONTENT_DIGEST','REPOSITORY_KEY','GIT_COMMIT_ID','TAG_OBJECT_ID','RELEASE_STATE','OPERATION_ID')
        AND (character_set_name<>'ascii' OR collation_name<>'ascii_bin'))
        OR EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION'
            AND column_name IN ('TOP_UNIT','VERSION_LABEL','TAG_NAME') AND (character_set_name<>'utf8mb4' OR collation_name<>'utf8mb4_bin')) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 release identity/tag/digest collation mismatch';
    END IF;
    IF EXISTS (SELECT 1 FROM F_APPLICATION_VERSION WHERE RELEASE_STATE IS NOT NULL
        AND (RELEASE_STATE NOT IN ('PREPARING','SYNC_PENDING','RELEASED','FAILED') OR FORMAT_VERSION IS NULL OR FORMAT_VERSION<>2
            OR TOP_UNIT IS NULL OR APPLICATION_ID IS NULL OR PROJECT_IDENTITY IS NULL OR VERSION_LABEL IS NULL
            OR CONTENT_DIGEST IS NULL OR REPOSITORY_KEY IS NULL OR TAG_NAME IS NULL OR OPERATION_ID IS NULL
            OR CREATE_TIME IS NULL OR CREATOR IS NULL
            OR RELEASE_STATE='RELEASED' AND (GIT_COMMIT_ID IS NULL OR TAG_OBJECT_ID IS NULL OR RELEASE_TIME IS NULL))) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 invalid release facts; reconcile explicitly, never promote historical rows';
    END IF;
    IF EXISTS (SELECT 1 FROM F_APPLICATION_VERSION WHERE TOP_UNIT IS NOT NULL AND APPLICATION_ID IS NOT NULL AND VERSION_LABEL IS NOT NULL GROUP BY TOP_UNIT,APPLICATION_ID,VERSION_LABEL HAVING COUNT(*)>1)
        OR EXISTS (SELECT 1 FROM F_APPLICATION_VERSION WHERE OPERATION_ID IS NOT NULL GROUP BY OPERATION_ID HAVING COUNT(*)>1)
        OR EXISTS (SELECT 1 FROM F_APPLICATION_VERSION WHERE PROJECT_IDENTITY IS NOT NULL AND TAG_NAME IS NOT NULL GROUP BY PROJECT_IDENTITY,TAG_NAME HAVING COUNT(*)>1) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 duplicate label/operation/repository tag; resolve before unique indexes';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='uk_version_label') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD UNIQUE KEY uk_version_label(TOP_UNIT,APPLICATION_ID,VERSION_LABEL);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='uk_version_operation') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD UNIQUE KEY uk_version_operation(OPERATION_ID);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='uk_version_tag') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD UNIQUE KEY uk_version_tag(PROJECT_IDENTITY,TAG_NAME);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='idx_version_project_state') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD KEY idx_version_project_state(TOP_UNIT,APPLICATION_ID,RELEASE_STATE,CREATE_TIME);
    END IF;
    IF NOT ((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='PRIMARY') <=> 'APP_VERSION_ID')
        OR NOT ((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='uk_version_label' AND non_unique=0 AND sub_part IS NULL) <=> 'TOP_UNIT,APPLICATION_ID,VERSION_LABEL')
        OR NOT ((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='uk_version_operation' AND non_unique=0 AND sub_part IS NULL) <=> 'OPERATION_ID')
        OR NOT ((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='uk_version_tag' AND non_unique=0 AND sub_part IS NULL) <=> 'PROJECT_IDENTITY,TAG_NAME')
        OR NOT ((SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND index_name='idx_version_project_state' AND non_unique=1 AND sub_part IS NULL) <=> 'TOP_UNIT,APPLICATION_ID,RELEASE_STATE,CREATE_TIME') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 existing release index definition mismatch';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND constraint_name='ck_version_release_state' AND constraint_type='CHECK') THEN
        ALTER TABLE F_APPLICATION_VERSION ADD CONSTRAINT ck_version_release_state CHECK (RELEASE_STATE IS NULL OR RELEASE_STATE IN ('PREPARING','SYNC_PENDING','RELEASED','FAILED'));
    END IF;
    -- Existing constraint must be enforced. Exact expression is reviewed rather than replaced blindly.
    IF NOT EXISTS (SELECT 1 FROM information_schema.table_constraints WHERE constraint_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND constraint_name='ck_version_release_state' AND constraint_type='CHECK' AND enforced='YES') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 release-state constraint is not enforced';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='F_APPLICATION_VERSION' AND engine='InnoDB')
        OR NOT ((SELECT REGEXP_REPLACE(LOWER(REPLACE(
                REPLACE(check_clause,CONCAT(CHAR(92),CHAR(39)),CHAR(39)),'`','')),'_utf8mb4|_ascii|[[:space:]()]+','')
            FROM information_schema.check_constraints WHERE constraint_schema=DATABASE() AND constraint_name='ck_version_release_state')
            <=> 'release_stateisnullorrelease_statein''preparing'',''sync_pending'',''released'',''failed''') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S09 storage engine or existing release-state expression mismatch';
    END IF;

    SELECT APP_VERSION_ID,APPLICATION_ID,VERSION_LABEL,CREATE_TIME FROM F_APPLICATION_VERSION WHERE RELEASE_STATE IS NULL;
    -- The result above is an audit list, not a migration to PREPARING or RELEASED.
END$$
DELIMITER ;
CALL locode_s09_release_schema();
DROP PROCEDURE locode_s09_release_schema;
