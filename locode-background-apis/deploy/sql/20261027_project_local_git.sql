-- Explicit MySQL 8 migration: project-local tags and durable manual Git synchronization.
-- Authorized pre-release test records may be reset separately. DDL commits independently.
DROP PROCEDURE IF EXISTS locode_project_local_git;
DELIMITER $$
CREATE PROCEDURE locode_project_local_git()
BEGIN
    DECLARE type_clause TEXT;
    DECLARE type_enforced VARCHAR(3);
    DECLARE tag_columns TEXT;
    SELECT checks.check_clause,tables.enforced INTO type_clause,type_enforced
      FROM information_schema.check_constraints checks
      JOIN information_schema.table_constraints tables
        ON tables.constraint_schema=checks.constraint_schema AND tables.constraint_name=checks.constraint_name
     WHERE tables.constraint_schema=DATABASE() AND tables.table_name='f_application_version_operation'
       AND tables.constraint_type='CHECK' AND tables.constraint_name='ck_operation_type';
    SET type_clause=REPLACE(REPLACE(REPLACE(LOWER(REGEXP_REPLACE(
        REPLACE(type_clause,CONCAT(CHAR(92),CHAR(39)),CHAR(39)),
        '[[:space:]`()]+','')),'_ascii',''),'_utf8mb4',''),'_utf8','');
    IF type_clause IS NULL OR type_enforced<>'YES' OR type_clause NOT IN (
        'operation_typein''snapshot'',''restore'',''release'',''import''',
        'operation_typein''snapshot'',''restore'',''release'',''import'',''git_sync''') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unexpected operation type check; preserve and audit before migration';
    END IF;
    SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) INTO tag_columns
      FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='f_application_version'
        AND index_name='uk_version_tag' AND non_unique=0 AND sub_part IS NULL;
    IF tag_columns IS NULL OR tag_columns NOT IN ('REPOSITORY_KEY,TAG_NAME','PROJECT_IDENTITY,TAG_NAME') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unexpected version tag index; preserve and audit before migration';
    END IF;
    IF EXISTS (SELECT 1 FROM f_application_version WHERE PROJECT_IDENTITY IS NULL OR TAG_NAME IS NULL)
       OR EXISTS (SELECT 1 FROM f_application_version GROUP BY PROJECT_IDENTITY,TAG_NAME HAVING COUNT(*)>1) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing identity or duplicate project tag; audit version rows before migration';
    END IF;
    IF type_clause='operation_typein''snapshot'',''restore'',''release'',''import''' THEN
        ALTER TABLE f_application_version_operation DROP CHECK ck_operation_type,
            ADD CONSTRAINT ck_operation_type CHECK (OPERATION_TYPE IN ('SNAPSHOT','RESTORE','RELEASE','IMPORT','GIT_SYNC'));
    END IF;
    IF tag_columns='REPOSITORY_KEY,TAG_NAME' THEN
        ALTER TABLE f_application_version DROP INDEX uk_version_tag,
            ADD UNIQUE KEY uk_version_tag(PROJECT_IDENTITY,TAG_NAME);
    END IF;
END$$
DELIMITER ;
CALL locode_project_local_git();
DROP PROCEDURE locode_project_local_git;
