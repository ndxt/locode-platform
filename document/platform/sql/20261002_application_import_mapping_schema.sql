-- S06 MySQL 8 显式来源映射结构迁移。仅建独立映射表，不读取/回填旧sourceId，不写项目或业务数据。
-- 先备份、审计实际information_schema；显式执行后再次核验。服务启动不自动执行此脚本。
-- TARGET租户/应用引用列沿用真实主表字符集/排序规则；完整typed键使用二进制比较。
DROP PROCEDURE IF EXISTS locode_s06_application_import_mapping_schema;
DELIMITER $$
CREATE PROCEDURE locode_s06_application_import_mapping_schema()
BEGIN
    DECLARE application_charset varchar(64);
    DECLARE application_collation varchar(64);
    DECLARE tenant_charset varchar(64);
    DECLARE tenant_collation varchar(64);
    DECLARE mapping_exists int;

    IF (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
        AND table_name='f_application_info' AND column_name IN ('APPLICATION_ID','TOP_UNIT')
        AND data_type='varchar' AND character_maximum_length=32) <> 2 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 unexpected application identity columns';
    END IF;
    SELECT character_set_name,collation_name INTO application_charset,application_collation
        FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='f_application_info' AND column_name='APPLICATION_ID';
    SELECT character_set_name,collation_name INTO tenant_charset,tenant_collation
        FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='f_application_info' AND column_name='TOP_UNIT';
    IF application_charset NOT REGEXP '^[A-Za-z0-9_]+$' OR application_collation NOT REGEXP '^[A-Za-z0-9_]+$'
        OR tenant_charset NOT REGEXP '^[A-Za-z0-9_]+$' OR tenant_collation NOT REGEXP '^[A-Za-z0-9_]+$' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 invalid application character metadata';
    END IF;
    SELECT COUNT(*) INTO mapping_exists FROM information_schema.tables
        WHERE table_schema=DATABASE() AND table_name='f_application_import_mapping';
    IF mapping_exists=0 THEN
        SET @s06_mapping_ddl=CONCAT(
            'CREATE TABLE f_application_import_mapping (',
            'MAPPING_ID CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'TARGET_TOP_UNIT VARCHAR(32) CHARACTER SET ',tenant_charset,' COLLATE ',tenant_collation,' NOT NULL,',
            'TARGET_APPLICATION_ID VARCHAR(32) CHARACTER SET ',application_charset,' COLLATE ',application_collation,' NOT NULL,',
            'TARGET_PROJECT_IDENTITY CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'SOURCE_PROJECT_IDENTITY CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'OBJECT_KIND VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'PORTABLE_KEY VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,',
            'SOURCE_KEY_JSON TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,',
            'TARGET_ID VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,',
            'TARGET_KEY_JSON TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,',
            'MAPPING_MODE VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'LAST_SOURCE_DIGEST CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'LAST_IMPORTED_TARGET_DIGEST CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'LAST_OPERATION_ID CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
            'CREATE_TIME DATETIME NOT NULL,LAST_UPDATE_TIME DATETIME NOT NULL,',
            'PRIMARY KEY (MAPPING_ID),',
            'UNIQUE KEY uk_import_source (TARGET_TOP_UNIT,TARGET_APPLICATION_ID,SOURCE_PROJECT_IDENTITY,OBJECT_KIND,PORTABLE_KEY),',
            'KEY idx_import_target (TARGET_TOP_UNIT,TARGET_APPLICATION_ID,OBJECT_KIND,TARGET_ID),',
            'CONSTRAINT ck_import_mapping_mode CHECK (MAPPING_MODE IN (''CREATED'',''BOUND''))',
            ') ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin');
        PREPARE s06_mapping_statement FROM @s06_mapping_ddl;
        EXECUTE s06_mapping_statement;
        DEALLOCATE PREPARE s06_mapping_statement;
    END IF;

    -- 已有表必须符合完整合同；不自动改变已有映射的容量、身份、字符规则或索引。
    IF (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND engine='InnoDB') <> 1
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping') <> 16 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 unexpected mapping table shape';
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND is_nullable='NO' AND (
            (column_name IN ('MAPPING_ID','TARGET_PROJECT_IDENTITY','SOURCE_PROJECT_IDENTITY','LAST_OPERATION_ID')
                AND data_type='char' AND character_maximum_length=22 AND character_set_name='ascii' AND collation_name='ascii_bin')
            OR (column_name IN ('LAST_SOURCE_DIGEST','LAST_IMPORTED_TARGET_DIGEST')
                AND data_type='char' AND character_maximum_length=64 AND character_set_name='ascii' AND collation_name='ascii_bin')
            OR (column_name='OBJECT_KIND' AND data_type='varchar' AND character_maximum_length=32 AND character_set_name='ascii' AND collation_name='ascii_bin')
            OR (column_name='MAPPING_MODE' AND data_type='varchar' AND character_maximum_length=16 AND character_set_name='ascii' AND collation_name='ascii_bin')
            OR (column_name IN ('PORTABLE_KEY','TARGET_ID') AND data_type='varchar' AND character_maximum_length=128 AND character_set_name='utf8mb4' AND collation_name='utf8mb4_bin')
            OR (column_name IN ('SOURCE_KEY_JSON','TARGET_KEY_JSON') AND data_type='text' AND character_set_name='utf8mb4' AND collation_name='utf8mb4_bin')
            OR (column_name='TARGET_TOP_UNIT' AND data_type='varchar' AND character_maximum_length=32 AND character_set_name=tenant_charset AND collation_name=tenant_collation)
            OR (column_name='TARGET_APPLICATION_ID' AND data_type='varchar' AND character_maximum_length=32 AND character_set_name=application_charset AND collation_name=application_collation)
            OR (column_name IN ('CREATE_TIME','LAST_UPDATE_TIME') AND data_type='datetime')
        )) <> 16 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 unexpected mapping column definition';
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND index_name='PRIMARY' AND non_unique=0
        AND seq_in_index=1 AND column_name='MAPPING_ID' AND sub_part IS NULL) <> 1
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND index_name='PRIMARY') <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 unexpected mapping primary key';
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND index_name='uk_import_source' AND non_unique=0 AND sub_part IS NULL
        AND ((seq_in_index=1 AND column_name='TARGET_TOP_UNIT') OR (seq_in_index=2 AND column_name='TARGET_APPLICATION_ID')
            OR (seq_in_index=3 AND column_name='SOURCE_PROJECT_IDENTITY') OR (seq_in_index=4 AND column_name='OBJECT_KIND')
            OR (seq_in_index=5 AND column_name='PORTABLE_KEY'))) <> 5
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND index_name='uk_import_source') <> 5 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 unexpected source mapping unique key';
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND index_name='idx_import_target' AND non_unique=1 AND sub_part IS NULL
        AND ((seq_in_index=1 AND column_name='TARGET_TOP_UNIT') OR (seq_in_index=2 AND column_name='TARGET_APPLICATION_ID')
            OR (seq_in_index=3 AND column_name='OBJECT_KIND') OR (seq_in_index=4 AND column_name='TARGET_ID'))) <> 4
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND index_name='idx_import_target') <> 4 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 unexpected nonunique target mapping index';
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema=DATABASE()
        AND table_name='f_application_import_mapping' AND constraint_type='UNIQUE') <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='S06 extra mapping unique constraint';
    END IF;
END$$
DELIMITER ;
CALL locode_s06_application_import_mapping_schema();
DROP PROCEDURE locode_s06_application_import_mapping_schema;
