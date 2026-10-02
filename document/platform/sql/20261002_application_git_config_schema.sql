-- S02 MySQL 8 显式结构迁移。先备份 f_application_info；本脚本不改配置JSON，不写Token，不自动回填身份。
-- existing项目的PROJECT_IDENTITY暂可NULL；随后手动调用configuration-migrations preflight/apply。
-- CLI可直接source；JDBC/Python执行时去掉DELIMITER行，将CREATE PROCEDURE完整段作为一个语句执行。
DROP PROCEDURE IF EXISTS locode_s02_application_configuration_schema;
DELIMITER $$
CREATE PROCEDURE locode_s02_application_configuration_schema()
BEGIN
    DECLARE counter_name varchar(32);
    DECLARE counters_done boolean DEFAULT FALSE;
    DECLARE column_count int;
    DECLARE actual_type varchar(64);
    DECLARE actual_nullable varchar(3);
    DECLARE actual_default varchar(64);
    DECLARE actual_charset varchar(64);
    DECLARE actual_collation varchar(64);
    DECLARE actual_length bigint;
    DECLARE counter_cursor CURSOR FOR
        SELECT 'GIT_CONFIG_REVISION' UNION ALL SELECT 'PROJECT_REVISION' UNION ALL SELECT 'GENERATION';
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET counters_done = TRUE;

    IF (SELECT COUNT(*) FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'f_application_info') <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'S02 application table missing';
    END IF;

    SELECT COUNT(*), MAX(DATA_TYPE), MAX(IS_NULLABLE), MAX(CHARACTER_SET_NAME), MAX(COLLATION_NAME)
    INTO column_count, actual_type, actual_nullable, actual_charset, actual_collation
    FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_application_info' AND column_name = 'git_config';
    IF column_count <> 1 OR actual_type NOT IN ('varchar', 'text') OR actual_nullable <> 'YES'
        OR actual_charset <> 'utf8mb4' OR actual_collation <> 'utf8mb4_0900_ai_ci' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'S02 unexpected git_config definition';
    END IF;
    IF actual_type = 'varchar' THEN
        ALTER TABLE f_application_info MODIFY COLUMN git_config
            TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NULL COMMENT 'Git专用配置，凭据仅密文';
    END IF;

    SELECT COUNT(*) INTO column_count FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_application_info' AND column_name = 'PROJECT_IDENTITY';
    IF column_count = 0 THEN
        ALTER TABLE f_application_info ADD COLUMN PROJECT_IDENTITY CHAR(22)
            CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '不可变项目身份UUID22';
    ELSE
        SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH, CHARACTER_SET_NAME, COLLATION_NAME
        INTO actual_type, actual_length, actual_charset, actual_collation
        FROM information_schema.columns WHERE table_schema = DATABASE()
            AND table_name = 'f_application_info' AND column_name = 'PROJECT_IDENTITY';
        IF actual_type <> 'char' OR actual_length <> 22 OR actual_charset <> 'ascii' OR actual_collation <> 'ascii_bin' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'S02 unexpected PROJECT_IDENTITY definition';
        END IF;
    END IF;

    OPEN counter_cursor;
    counter_loop: LOOP
        FETCH counter_cursor INTO counter_name;
        IF counters_done THEN LEAVE counter_loop; END IF;
        SELECT COUNT(*) INTO column_count FROM information_schema.columns WHERE table_schema = DATABASE()
            AND table_name = 'f_application_info' AND column_name = counter_name;
        IF column_count = 0 THEN
            SET @s02_schema_ddl = CONCAT('ALTER TABLE f_application_info ADD COLUMN `', counter_name, '` BIGINT NOT NULL DEFAULT 0');
            PREPARE s02_schema_statement FROM @s02_schema_ddl;
            EXECUTE s02_schema_statement;
            DEALLOCATE PREPARE s02_schema_statement;
        END IF;
        SELECT COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT INTO actual_type, actual_nullable, actual_default
        FROM information_schema.columns WHERE table_schema = DATABASE()
            AND table_name = 'f_application_info' AND column_name = counter_name;
        IF actual_type <> 'bigint' OR actual_nullable <> 'NO' OR NOT (actual_default <=> '0') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'S02 unexpected revision/generation definition';
        END IF;
    END LOOP;
    CLOSE counter_cursor;

    SELECT COUNT(*) INTO column_count FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_application_info' AND index_name = 'uk_application_project_identity';
    IF column_count = 0 THEN
        ALTER TABLE f_application_info ADD UNIQUE KEY uk_application_project_identity (PROJECT_IDENTITY);
    ELSEIF column_count <> 1 OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_application_info' AND index_name = 'uk_application_project_identity'
        AND non_unique = 0 AND seq_in_index = 1 AND column_name = 'PROJECT_IDENTITY' AND sub_part IS NULL) <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'S02 unexpected project identity unique index';
    END IF;
END$$
DELIMITER ;
CALL locode_s02_application_configuration_schema();
DROP PROCEDURE locode_s02_application_configuration_schema;

-- 核验只输出结构，不输出配置值。迁移工具完成所有历史identity后另行审核收紧NOT NULL。
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, CHARACTER_SET_NAME, COLLATION_NAME
FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'f_application_info'
    AND column_name IN ('git_config','PROJECT_IDENTITY','GIT_CONFIG_REVISION','PROJECT_REVISION','GENERATION')
ORDER BY ORDINAL_POSITION;
SELECT INDEX_NAME, NON_UNIQUE, COLUMN_NAME, SEQ_IN_INDEX, SUB_PART
FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'f_application_info'
    AND index_name = 'uk_application_project_identity';
