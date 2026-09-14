# 2026-09-12 开发库表结构执行记录

用户明确授权直接修改开发库表结构并保存执行脚本。本次在 MySQL 8.0.30 的 locodetest 库执行：

1. `20260911_workspace_role_power_schema.sql`
2. `20260911_workspace_document_schema.sql`

已核验结果：

- F_ROLE_POWER.POWER_TYPE：VARCHAR(1) NOT NULL DEFAULT 'A'，原主键不变。
- F_APPLICATION_DOCUMENT.IS_DELETED：VARCHAR(1) NOT NULL DEFAULT 'F'。
- F_APPLICATION_DOCUMENT.CREATOR：VARCHAR(32)，可空。
- F_APPLICATION_DOCUMENT.CREATE_TIME：DATETIME，可空。
- F_APPLICATION_DOCUMENT.MODULE_ID：VARCHAR(32)，可空。
- F_PAGE_DEFINE / F_PAGE_DRAFT 的 MODULE_ID 已经是 VARCHAR(64) 且可空，保持原定义。

执行前在本机私有目录备份了表定义及数据：文档 139 行、权限 102 行。备份位置为 `%TEMP%/locode-workspace-refactor/schema-backup-20260912-174450`，数据备份与连接凭据不进入 Git。

本次只执行上述表结构变更；旧菜单占位 API 对应的 POWER_TYPE='M' 转换、通用模块 ID 修复和既有 workspace 数据补齐仍属于后续数据修复步骤，不能把默认 'A' 当作完成菜单权限迁移。

## 同日后续：通用模块数据迁移

18:59 已执行通用模块固定身份迁移，83 个旧 ID 更新、补建 1 个缺失模块，84 个应用全部有固定 ID；相关标量列和 JSON 模块引用已同步。详见 [迁移工具与执行结果](20260912_common_module_migration.md)。此批不修改表结构，也未转换菜单占位权限或删除仍含目录/设计内容的内部模块。
