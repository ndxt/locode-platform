# 通用模块固定身份迁移

执行工具：`20260912_common_module_migration.py`，依赖 Python 3 与 PyMySQL。

本批只将名称为“通用模块”、类型为 C 的旧模块迁为 `applicationId + '_common'`。原属性保留，缺失时补建；已有固定 ID 时检查归属和类型。同步修复数据库模块列、父模块列、M 授权目标以及 JSON 中明确的 moduleId/module_id/MODULE_ID/preModuleId 引用。A 授权目标、文件位置、对象 ID 和正文中的普通字符串不变。

旧 `_files`、`_flow`、内部资源和元数据模块暂不删除：实际数据中仍有嵌入的 locodeIde 目录及非空表设计，需要先迁出这些内容。不能仅因关系表引用已经更新就删除模块。

```powershell
python -X utf8 document/sql/20260912_common_module_migration.py `
  --connections "$env:TEMP/locode-workspace-refactor/connections.json" `
  --output "$env:TEMP/locode-workspace-refactor/common-identity-20260912-verified" `
  --apply
```

连接文件提供 dev/test 两组 PyMySQL 连接参数，不进入仓库。output 必须是新的私有目录；其中保存数据备份、表结构、实际执行的 migration.sql 和 result.json。生成的 SQL 含现有业务文档内容，因此与备份一起留在私有目录。仓库中的工具保留完整生成及执行逻辑。

去掉 `--apply` 仅生成计划并演练。工具先在专用 test 库的会话临时表中验证结果、幂等性和回滚，再锁定开发库相关行，检查它们仍与备份一致，执行并核验后提交；失败关闭连接即回滚。不会修改 test 库已有的同名永久表，也不修改开发库表结构。

菜单占位权限 A→M 转换及占位 API 清理、内部模块目录迁出、普通文件的 workspace 登记不包含在本批中，不能把本批执行成功当作整个数据切换完成。

## 执行结果

2026-09-12 18:59 已提交开发库，实际 SQL、备份及结果位于上述 `common-identity-20260912-verified` 私有目录。此前未完成的演练目录不能作为已执行记录。

- 83 个旧通用模块 ID 迁为固定 ID，1 个缺失的通用模块补建；84 个应用均有固定通用模块，旧通用模块 ID 剩余 0。
- 共执行 241 条 INSERT/UPDATE/DELETE，覆盖模块、文档、流程定义/实例/节点、API 草稿/发布、页面草稿/发布及帮助文档的相关引用。
- 通用模块自身表设计 JSON 的 moduleId 同步重写。实际备份数据的引用闭合与幂等性检查通过。
- 真实 MySQL 临时表演练、结果比较、重复执行及事务回滚通过；开发库提交前后均按计划逐表核验。
- 173 个旧内部 C 模块保留，102 条 A 权限记录保持原值；菜单占位权限转换尚未执行。
