-- MySQL 8 explicit capacity migration. Execute against the platform metadata database.
-- Back up first and suspend design writes while applying. No application startup DDL.
-- Only widen existing VARCHAR columns; preserve IDs, rows, nullability, defaults,
-- comments, character sets, collations and indexes. Already wider columns are unchanged.
-- Missing optional domain tables are not created. Missing columns in existing tables abort.
-- For JDBC omit DELIMITER and execute CREATE PROCEDURE as one complete statement.
DROP PROCEDURE IF EXISTS locode_module_identity_capacity;
DELIMITER $$
CREATE PROCEDURE locode_module_identity_capacity()
BEGIN
    DECLARE targets JSON;
    DECLARE finished BOOLEAN DEFAULT FALSE;
    DECLARE native_table VARCHAR(64);
    DECLARE native_column VARCHAR(64);
    DECLARE target_length INT;
    DECLARE native_charset VARCHAR(64);
    DECLARE native_collation VARCHAR(64);
    DECLARE native_nullable VARCHAR(3);
    DECLARE native_default TEXT;
    DECLARE native_comment TEXT;
    DECLARE columns_to_widen CURSOR FOR
        SELECT c.table_name, c.column_name, e.target_length, c.character_set_name,
               c.collation_name, c.is_nullable, c.column_default, c.column_comment
        FROM JSON_TABLE(targets, '$[*]' COLUMNS(
            table_name VARCHAR(64) PATH '$[0]', column_name VARCHAR(64) PATH '$[1]',
            target_length INT PATH '$[2]')) e
        JOIN information_schema.columns c ON c.table_schema=DATABASE()
            AND UPPER(c.table_name)=e.table_name AND UPPER(c.column_name)=e.column_name
        WHERE c.character_maximum_length < e.target_length
        ORDER BY e.table_name, e.column_name;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET finished=TRUE;

    SET targets=JSON_ARRAY(JSON_ARRAY('F_MODULE_INFO','APPLICATION_ID',32));

    IF DATABASE() IS NULL OR NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema=DATABASE() AND UPPER(table_name)='F_MODULE_INFO') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Select an existing platform metadata database first';
    END IF;
    -- Validate the complete set before the first ALTER. Do not coerce unexpected types
    -- or lose generated/default expression attributes by reconstructing their definitions.
    IF EXISTS (
        SELECT 1 FROM JSON_TABLE(targets, '$[*]' COLUMNS(
            table_name VARCHAR(64) PATH '$[0]', column_name VARCHAR(64) PATH '$[1]',
            target_length INT PATH '$[2]')) e
        JOIN information_schema.tables t ON t.table_schema=DATABASE() AND UPPER(t.table_name)=e.table_name
        LEFT JOIN information_schema.columns c ON c.table_schema=t.table_schema
            AND c.table_name=t.table_name AND UPPER(c.column_name)=e.column_name
        WHERE c.column_name IS NULL OR c.data_type<>'varchar' OR c.extra<>''
            OR c.character_set_name IS NULL OR c.collation_name IS NULL) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Unexpected module identity column contract; review before capacity migration';
    END IF;

    OPEN columns_to_widen;
    widen_columns: LOOP
        FETCH columns_to_widen INTO native_table, native_column, target_length,
            native_charset, native_collation, native_nullable, native_default, native_comment;
        IF finished THEN LEAVE widen_columns; END IF;
        -- Quote text with doubled quotes; additionally escape backslashes only when
        -- the current SQL mode interprets them. This preserves arbitrary native comments/defaults.
        SET @capacity_default=IF(native_default IS NULL,
            IF(native_nullable='YES',' DEFAULT NULL',''),
            CONCAT(' DEFAULT ''',REPLACE(IF(FIND_IN_SET('NO_BACKSLASH_ESCAPES',@@sql_mode)>0,
                native_default,REPLACE(native_default,CHAR(92),CONCAT(CHAR(92),CHAR(92)))),'''',''''''),''''));
        SET @capacity_comment=CONCAT(' COMMENT ''',REPLACE(IF(FIND_IN_SET('NO_BACKSLASH_ESCAPES',@@sql_mode)>0,
            native_comment,REPLACE(native_comment,CHAR(92),CONCAT(CHAR(92),CHAR(92)))),'''',''''''),'''');
        SET @capacity_ddl=CONCAT('ALTER TABLE `',REPLACE(native_table,'`','``'),'` MODIFY COLUMN `',
            REPLACE(native_column,'`','``'),'` VARCHAR(',target_length,') CHARACTER SET ',native_charset,
            ' COLLATE ',native_collation,IF(native_nullable='YES',' NULL',' NOT NULL'),
            @capacity_default,@capacity_comment);
        PREPARE capacity_statement FROM @capacity_ddl;
        EXECUTE capacity_statement;
        DEALLOCATE PREPARE capacity_statement;
    END LOOP;
    CLOSE columns_to_widen;

    SELECT c.table_name, c.column_name, c.character_maximum_length, c.is_nullable,
           c.column_default, c.character_set_name, c.collation_name, c.column_comment
    FROM JSON_TABLE(targets, '$[*]' COLUMNS(
        table_name VARCHAR(64) PATH '$[0]', column_name VARCHAR(64) PATH '$[1]')) e
    JOIN information_schema.columns c ON c.table_schema=DATABASE()
        AND UPPER(c.table_name)=e.table_name AND UPPER(c.column_name)=e.column_name
    ORDER BY e.table_name,e.column_name;
END$$
DELIMITER ;
CALL locode_module_identity_capacity();
DROP PROCEDURE locode_module_identity_capacity;
