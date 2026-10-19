-- f_application_info.PROJECT_IDENTITY 存量回填：结构变更已在 20261002_application_git_config_schema.sql
-- 落地（PROJECT_IDENTITY CHAR(22) 可空 + 唯一索引），但该脚本按设计不回填数据，
-- 老应用由此触发 ProjectWriteGateManagerImpl.assertApplication 的
-- PROJECT_WRITE_MIGRATION_REQUIRED（前端表现："项目资源版本上下文读取失败"，
-- /app/info/resources/{id}/state、/app/workspace/{id}/snapshot 等接口全部被拒）。
--
-- 官方修复路径是逐应用调用 configuration-migrations preflight/apply（管理员登录态）。
-- 本脚本在其结果完全等价的前提下批量直修，等价性论证：
--   1) GIT_CONFIG 为 NULL 的应用：apply 仅生成 identity 落库（runtimeChanged=false，
--      不推进任何修订号），本脚本同样只补 PROJECT_IDENTITY；
--   2) GIT_CONFIG 全为运行时字段（键 ⊆ ApplicationConfigurationFields.RUNTIME_FIELDS，
--      且不含 tokenCiphertext）的应用：apply 会把运行时字段并入 appSetUp、清空
--      git_config 并推进 GIT_CONFIG_REVISION/PROJECT_REVISION/GENERATION 各 +1，
--      本脚本用 JSON_MERGE_PATCH（浅覆盖，与 Java merge 对标量字段语义一致）复刻。
--   3) 不满足 2) 前置条件（混入 GIT_FIELDS 或未知字段）的应用由本脚本的预检中止保护，
--      必须走 configuration-migrations 接口，不得直改。
--
-- 依赖 MySQL 8（UUID_TO_BIN / TO_BASE64 / JSON_TABLE / JSON_MERGE_PATCH）；
-- identity 生成表达式与 Java UuidOpt.getUuidAsString22() 同构（16 字节 base64url 截 22 位）。
-- 执行前备份 f_application_info（至少留存 APPLICATION_ID、PROJECT_IDENTITY、
-- GIT_CONFIG、APP_SET_UP）；脚本幂等，已迁移行（PROJECT_IDENTITY 非空）自动跳过。
-- CLI 可直接 source；JDBC/Python 执行时去掉 DELIMITER 行，将 CREATE PROCEDURE 完整段
-- 作为一个语句执行。
START TRANSACTION;

-- 前置盘点：待迁移规模与 git_config 键归属（应只出现运行时字段，unclassified_keys 应为空）。
SELECT APPLICATION_ID, APP_STATUS,
       (SELECT GROUP_CONCAT(k ORDER BY k) FROM JSON_TABLE(JSON_KEYS(CAST(GIT_CONFIG AS JSON)),
        '$[*]' COLUMNS(k VARCHAR(64) PATH '$')) AS keys_tab) AS git_keys
FROM f_application_info WHERE PROJECT_IDENTITY IS NULL AND GIT_CONFIG IS NOT NULL;

DROP PROCEDURE IF EXISTS locode_s20261019_project_identity_backfill;
DELIMITER $$
CREATE PROCEDURE locode_s20261019_project_identity_backfill()
BEGIN
    DECLARE runtime_violations int;
    -- 白名单 = ApplicationConfigurationFields.RUNTIME_FIELDS（Java 单一事实来源，
    -- 新增运行时字段时须同步此处）。含 tokenCiphertext 的 GIT 配置一律拒绝直改。
    IF (SELECT COUNT(*) FROM f_application_info,
        JSON_TABLE(JSON_KEYS(CAST(GIT_CONFIG AS JSON)), '$[*]' COLUMNS(k VARCHAR(64) PATH '$')) AS keys_tab
        WHERE PROJECT_IDENTITY IS NULL AND GIT_CONFIG IS NOT NULL
          AND k NOT IN ('logLevel','loginPage','frameworkPage','pageCode','powerLimit','heartbeat',
                        'i18n','useCss','cssCode','useJs','jsCode','useRoute','routeCode','publicApiDoc')
    ) > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT =
            'backfill aborted: git_config contains non-runtime fields, use configuration-migrations API instead';
    END IF;

    -- 类别一：git_config 非空且全为运行时字段——拆分并入 appSetUp、补身份、推进三个修订号。
    UPDATE f_application_info
    SET PROJECT_IDENTITY = LEFT(REPLACE(REPLACE(TO_BASE64(UUID_TO_BIN(UUID())), '+', '-'), '/', '_'), 22),
        APP_SET_UP = JSON_MERGE_PATCH(CAST(APP_SET_UP AS JSON), CAST(GIT_CONFIG AS JSON)),
        GIT_CONFIG = NULL,
        GIT_CONFIG_REVISION = GIT_CONFIG_REVISION + 1,
        PROJECT_REVISION = PROJECT_REVISION + 1,
        GENERATION = GENERATION + 1,
        LAST_UPDATOR = 'migration',
        LAST_UPDATE_TIME = NOW()
    WHERE PROJECT_IDENTITY IS NULL AND GIT_CONFIG IS NOT NULL;

    -- 类别二：git_config 为空——仅补身份，不推进修订号（与 apply 的 runtimeChanged=false 分支一致）。
    UPDATE f_application_info
    SET PROJECT_IDENTITY = LEFT(REPLACE(REPLACE(TO_BASE64(UUID_TO_BIN(UUID())), '+', '-'), '/', '_'), 22)
    WHERE PROJECT_IDENTITY IS NULL AND GIT_CONFIG IS NULL;
END$$
DELIMITER ;
CALL locode_s20261019_project_identity_backfill();
DROP PROCEDURE locode_s20261019_project_identity_backfill;

-- 后置校验：三项均应为 0；非 0 时回滚（ROLLBACK;）并人工核对。
SELECT
  (SELECT COUNT(*) FROM f_application_info WHERE PROJECT_IDENTITY IS NULL) AS remaining_null,
  (SELECT COUNT(*) FROM f_application_info WHERE PROJECT_IDENTITY NOT REGEXP '^[A-Za-z0-9_-]{22}$') AS invalid_format,
  (SELECT COUNT(*) FROM (SELECT PROJECT_IDENTITY FROM f_application_info
                         GROUP BY PROJECT_IDENTITY HAVING COUNT(*) > 1) d) AS duplicates;

COMMIT;
