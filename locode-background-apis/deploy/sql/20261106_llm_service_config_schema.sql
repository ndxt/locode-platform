-- 租户级大模型服务配置。平台级只来自应用配置文件或环境变量，不写入本表。
-- 个人密钥不入库，本脚本不回填环境变量中的密钥。
-- 不扩展 f_tenant_info：密钥列不应进入每条租户主数据。
-- 没有现成的通用控制配置表可复用。服务启动不自动执行此脚本。
-- 主键 (TOP_UNIT, PROVIDER)。无 CONFIG_ID、CONFIG_SCOPE、ck_llm_scope，
-- 也无 uk_llm_top_unit / uk_llm_top_unit_provider / 单独的 TOP_UNIT 索引。
-- 重跑时会把本脚本早期草稿收成该结构，并删除平台行（CONFIG_SCOPE <> 'T'）。
DROP PROCEDURE IF EXISTS locode_llm_service_config_schema;
DELIMITER $$
CREATE PROCEDURE locode_llm_service_config_schema()
BEGIN
    DECLARE table_exists int;
    DECLARE scope_column int;
    DECLARE config_id_column int;
    DECLARE old_check int;
    DECLARE old_unique int;
    DECLARE pk_cols int;
    DECLARE pk_top int;
    DECLARE pk_provider int;
    DECLARE default_column int;
    DECLARE cipher_ok int;
    DECLARE format_check int;

    SELECT COUNT(*) INTO table_exists FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config';
    IF table_exists = 0 THEN
        CREATE TABLE f_llm_service_config (
            TOP_UNIT VARCHAR(32) NOT NULL COMMENT '租户编码',
            PROVIDER VARCHAR(64) NOT NULL COMMENT '供应商标识',
            BASE_URL VARCHAR(512) NOT NULL COMMENT '服务基址',
            API_FORMAT VARCHAR(16) NOT NULL COMMENT 'openai 或 anthropic',
            API_KEY_CIPHER VARCHAR(400) NULL COMMENT 'AES-CBC 密钥密文',
            DEFAULT_MODEL VARCHAR(128) NULL COMMENT '默认模型',
            MODELS_JSON VARCHAR(4000) NULL COMMENT '模型清单 JSON 数组',
            IS_DEFAULT TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 为该租户默认，同租户至多一条',
            LAST_UPDATOR VARCHAR(32) NULL COMMENT '最后更新人',
            LAST_UPDATE_TIME DATETIME NOT NULL COMMENT '最后更新时间',
            PRIMARY KEY (TOP_UNIT, PROVIDER),
            CONSTRAINT ck_llm_api_format CHECK (API_FORMAT IN ('openai', 'anthropic'))
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
    END IF;

    SELECT COUNT(*) INTO scope_column FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND column_name = 'CONFIG_SCOPE';
    IF scope_column = 1 THEN
        DELETE FROM f_llm_service_config WHERE CONFIG_SCOPE <> 'T';
        SELECT COUNT(*) INTO old_check FROM information_schema.table_constraints
            WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
            AND constraint_name = 'ck_llm_scope';
        IF old_check = 1 THEN
            ALTER TABLE f_llm_service_config DROP CHECK ck_llm_scope;
        END IF;
        SELECT COUNT(*) INTO old_unique FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
            AND index_name = 'uk_llm_scope_owner';
        IF old_unique > 0 THEN
            ALTER TABLE f_llm_service_config DROP INDEX uk_llm_scope_owner;
        END IF;
        ALTER TABLE f_llm_service_config DROP COLUMN CONFIG_SCOPE;
    END IF;

    SELECT COUNT(*) INTO old_unique FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND index_name = 'uk_llm_top_unit';
    IF old_unique > 0 THEN
        ALTER TABLE f_llm_service_config DROP INDEX uk_llm_top_unit;
    END IF;
    SELECT COUNT(*) INTO old_unique FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND index_name = 'uk_llm_top_unit_provider';
    IF old_unique > 0 THEN
        ALTER TABLE f_llm_service_config DROP INDEX uk_llm_top_unit_provider;
    END IF;

    SELECT COUNT(*) INTO config_id_column FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND column_name = 'CONFIG_ID';
    IF config_id_column = 1 THEN
        SELECT COUNT(*) INTO pk_cols FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
            AND index_name = 'PRIMARY';
        IF pk_cols > 0 THEN
            ALTER TABLE f_llm_service_config DROP PRIMARY KEY;
        END IF;
        ALTER TABLE f_llm_service_config DROP COLUMN CONFIG_ID;
    END IF;

    SELECT COUNT(*) INTO pk_cols FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND index_name = 'PRIMARY';
    SELECT COUNT(*) INTO pk_top FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND index_name = 'PRIMARY' AND seq_in_index = 1 AND column_name = 'TOP_UNIT';
    SELECT COUNT(*) INTO pk_provider FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND index_name = 'PRIMARY' AND seq_in_index = 2 AND column_name = 'PROVIDER';
    IF pk_cols <> 2 OR pk_top <> 1 OR pk_provider <> 1 THEN
        IF pk_cols > 0 THEN
            ALTER TABLE f_llm_service_config DROP PRIMARY KEY;
        END IF;
        ALTER TABLE f_llm_service_config ADD PRIMARY KEY (TOP_UNIT, PROVIDER);
    END IF;

    SELECT COUNT(*) INTO default_column FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND column_name = 'IS_DEFAULT';
    IF default_column = 0 THEN
        ALTER TABLE f_llm_service_config
            ADD COLUMN IS_DEFAULT TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 为该租户默认，同租户至多一条';
    END IF;

    SELECT COUNT(*) INTO cipher_ok FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND column_name = 'API_KEY_CIPHER' AND column_type = 'varchar(400)' AND is_nullable = 'YES';
    IF cipher_ok <> 1 THEN
        ALTER TABLE f_llm_service_config
            MODIFY API_KEY_CIPHER VARCHAR(400) NULL COMMENT 'AES-CBC 密钥密文';
    END IF;

    SELECT COUNT(*) INTO format_check FROM information_schema.table_constraints
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND constraint_name = 'ck_llm_api_format';
    IF format_check = 0 THEN
        ALTER TABLE f_llm_service_config
            ADD CONSTRAINT ck_llm_api_format CHECK (API_FORMAT IN ('openai', 'anthropic'));
    END IF;

    IF (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND engine = 'InnoDB') <> 1
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config') <> 10
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND column_name IN ('CONFIG_ID', 'CONFIG_SCOPE')) <> 0
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND column_name = 'API_KEY_CIPHER'
        AND column_type = 'varchar(400)' AND is_nullable = 'YES') <> 1
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND column_name = 'IS_DEFAULT'
        AND column_type = 'tinyint(1)' AND is_nullable = 'NO') <> 1
        OR (SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND constraint_name = 'ck_llm_scope') <> 0
        OR (SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND constraint_name = 'ck_llm_api_format') <> 1
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND index_name <> 'PRIMARY') <> 0
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND index_name = 'PRIMARY') <> 2
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND index_name = 'PRIMARY'
        AND seq_in_index = 1 AND column_name = 'TOP_UNIT' AND non_unique = 0) <> 1
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND index_name = 'PRIMARY'
        AND seq_in_index = 2 AND column_name = 'PROVIDER' AND non_unique = 0) <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'unexpected f_llm_service_config shape';
    END IF;
END$$
DELIMITER ;
CALL locode_llm_service_config_schema();
DROP PROCEDURE locode_llm_service_config_schema;

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY
FROM information_schema.columns
WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
ORDER BY ORDINAL_POSITION;
