-- Explicit MySQL 8 migration for the RESTORE Git-sync abandonment terminal state.
-- Does not update rows or Git/database business facts. Back up and inspect before applying.
-- MySQL ALTER TABLE commits DDL independently; this is not an application transaction.
-- Use the exact lowercase bootstrap table name, including on lower_case_table_names=0.
DROP PROCEDURE IF EXISTS locode_restore_git_abandonment;
DELIMITER $$
CREATE PROCEDURE locode_restore_git_abandonment()
BEGIN
    DECLARE state_clause TEXT;
    DECLARE state_enforced VARCHAR(3);
    IF (SELECT COUNT(*) FROM information_schema.table_constraints
        WHERE constraint_schema=DATABASE() AND table_name='f_application_version_operation'
          AND constraint_name='ck_operation_state' AND constraint_type='CHECK') <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Missing operation state check; audit the existing journal schema first';
    END IF;
    SELECT checks.check_clause,tables.enforced INTO state_clause,state_enforced
      FROM information_schema.check_constraints checks
      JOIN information_schema.table_constraints tables
        ON tables.constraint_schema=checks.constraint_schema AND tables.constraint_name=checks.constraint_name
     WHERE tables.constraint_schema=DATABASE() AND tables.table_name='f_application_version_operation'
       AND tables.constraint_type='CHECK' AND tables.constraint_name='ck_operation_state';
    SET state_clause=REPLACE(REPLACE(REPLACE(LOWER(REGEXP_REPLACE(
        REPLACE(state_clause,CONCAT(CHAR(92),CHAR(39)),CHAR(39)),
        '[[:space:]`()]+','')),'_ascii',''),'_utf8mb4',''),'_utf8','');
    IF state_enforced<>'YES' OR state_clause NOT IN (
        'operation_statein''running'',''needs_review'',''failed'',''succeeded''',
        'operation_statein''running'',''needs_review'',''failed'',''succeeded'',''abandoned''') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Conflicting operation state check; preserve and audit before alteration';
    END IF;
    IF EXISTS (SELECT 1 FROM f_application_version_operation
        WHERE OPERATION_STATE NOT IN ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED')) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Invalid journal states; preserve and audit existing rows';
    END IF;
    IF state_clause='operation_statein''running'',''needs_review'',''failed'',''succeeded''' THEN
        ALTER TABLE f_application_version_operation DROP CHECK ck_operation_state,
            ADD CONSTRAINT ck_operation_state CHECK (OPERATION_STATE IN ('RUNNING','NEEDS_REVIEW','FAILED','SUCCEEDED','ABANDONED'));
    END IF;
END$$
DELIMITER ;
CALL locode_restore_git_abandonment();
DROP PROCEDURE locode_restore_git_abandonment;
