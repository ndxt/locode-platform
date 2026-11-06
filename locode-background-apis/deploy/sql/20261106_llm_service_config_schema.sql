-- 租户级大模型服务配置。平台级只来自应用配置文件或环境变量，不写入本表。
-- 个人密钥不入库，本脚本不回填环境变量中的密钥。
-- 不扩展 f_tenant_info：密钥列不应进入每条租户主数据。
-- 没有现成的通用控制配置表可复用。服务启动不自动执行此脚本。
-- 本脚本的早期草稿含 CONFIG_SCOPE（P/T）与 ck_llm_scope。重跑时删掉平台行和该列，
-- 唯一键改为 TOP_UNIT。表中只保留租户行。
DROP PROCEDURE IF EXISTS locode_llm_service_config_schema;
DELIMITER $$
CREATE PROCEDURE locode_llm_service_config_schema()
BEGIN
    DECLARE table_exists int;
    DECLARE scope_column int;
    DECLARE old_check int;
    DECLARE old_unique int;
    DECLARE new_unique int;

    SELECT COUNT(*) INTO table_exists FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config';
    IF table_exists = 0 THEN
        CREATE TABLE f_llm_service_config (
            CONFIG_ID CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            TOP_UNIT VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
            PROVIDER VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
            BASE_URL VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
            API_FORMAT VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            API_KEY_CIPHER TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
            DEFAULT_MODEL VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
            MODELS_JSON VARCHAR(4000) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
            LAST_UPDATOR VARCHAR(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
            LAST_UPDATE_TIME DATETIME NOT NULL,
            PRIMARY KEY (CONFIG_ID),
            UNIQUE KEY uk_llm_top_unit (TOP_UNIT),
            CONSTRAINT ck_llm_api_format CHECK (API_FORMAT IN ('openai', 'anthropic'))
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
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

    SELECT COUNT(*) INTO new_unique FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
        AND index_name = 'uk_llm_top_unit' AND column_name = 'TOP_UNIT';
    IF new_unique = 0 THEN
        ALTER TABLE f_llm_service_config ADD UNIQUE KEY uk_llm_top_unit (TOP_UNIT);
    END IF;

    IF (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND engine = 'InnoDB') <> 1
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config') <> 10
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND column_name = 'CONFIG_SCOPE') <> 0
        OR (SELECT COUNT(*) FROM information_schema.table_constraints WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND constraint_name = 'ck_llm_scope') <> 0
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND index_name = 'uk_llm_scope_owner') <> 0
        OR (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND index_name = 'uk_llm_top_unit'
        AND column_name = 'TOP_UNIT' AND non_unique = 0) <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'unexpected f_llm_service_config shape';
    END IF;
END$$
DELIMITER ;
CALL locode_llm_service_config_schema();
DROP PROCEDURE locode_llm_service_config_schema;

SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE
FROM information_schema.columns
WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config'
ORDER BY ORDINAL_POSITION;
