-- 平台级与租户级大模型服务配置。个人密钥不入库，本脚本不回填环境变量中的密钥。
-- 不扩展 f_tenant_info：平台配置不是租户行，密钥列也不应进入每条租户主数据。
-- 没有现成的通用控制配置表可复用。服务启动不自动执行此脚本。
DROP PROCEDURE IF EXISTS locode_llm_service_config_schema;
DELIMITER $$
CREATE PROCEDURE locode_llm_service_config_schema()
BEGIN
    DECLARE table_exists int;
    SELECT COUNT(*) INTO table_exists FROM information_schema.tables
        WHERE table_schema = DATABASE() AND table_name = 'f_llm_service_config';
    IF table_exists = 0 THEN
        CREATE TABLE f_llm_service_config (
            CONFIG_ID CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
            CONFIG_SCOPE CHAR(1) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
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
            UNIQUE KEY uk_llm_scope_owner (CONFIG_SCOPE, TOP_UNIT),
            CONSTRAINT ck_llm_scope CHECK (CONFIG_SCOPE IN ('P', 'T')),
            CONSTRAINT ck_llm_api_format CHECK (API_FORMAT IN ('openai', 'anthropic'))
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
    END IF;
    IF (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config' AND engine = 'InnoDB') <> 1
        OR (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
        AND table_name = 'f_llm_service_config') <> 11 THEN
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
