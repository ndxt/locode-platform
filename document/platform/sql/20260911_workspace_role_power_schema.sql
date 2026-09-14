-- 文件与权限组织重构：第一步，仅新增权限类型，原主键保持不变。
-- 必须与本分支后续数据修复及全部客户端切换配套执行，不能仅加列后继续旧菜单写入。
-- 允许重复执行；菜单占位 API -> M 的数据转换在开发库数据修复脚本中完成。
SET @workspace_power_ddl = IF(
    EXISTS (SELECT 1 FROM information_schema.columns
            WHERE table_schema = DATABASE() AND LOWER(table_name) = 'f_role_power'
              AND LOWER(column_name) = 'power_type'),
    'SELECT 1',
    'ALTER TABLE f_role_power ADD COLUMN POWER_TYPE VARCHAR(1) NOT NULL DEFAULT ''A'' COMMENT ''A: API, M: Module'' AFTER OPT_API_ID'
);
PREPARE workspace_power_stmt FROM @workspace_power_ddl;
EXECUTE workspace_power_stmt;
DEALLOCATE PREPARE workspace_power_stmt;
