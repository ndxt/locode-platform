# 内部模块关系清理：已完成

开发库于 **2026-09-12 22:21:50** 提交本批迁移，共执行 7,979 条 SQL，删除 173 个旧内部模块。前置 [workspace 数据迁移](./20260912_workspace_data_migration.md) 已迁出目录及两份设计文档。

## 执行结果

- 84 个应用均有固定通用模块 `applicationId + "_common"`；旧内部模块剩余 0 个。
- 旧 `_files`、`_flow`、内部资源/元数据模块的模块列及声明的 JSON 模块引用已映射到本应用通用模块。
- 工作流定义、运行实例、节点以及变量、角色、机构、阶段的关系同步迁移，保留业务记录。
- 独立新连接复查全部 23 个 `MODULE_ID` / `PRE_MODULE_ID` 列，对这 173 个旧模块的引用均为 0。
- 授权仍为 95 条 M、7 条 A，M 授权没有缺失的目标模块。

## 脚本与私有备份

脚本为 [20260912_internal_module_cleanup.py](./20260912_internal_module_cleanup.py)，复用 [迁移执行工具](./20260912_common_module_migration.py)。成功执行的私有目录：

```text
%TEMP%/locode-workspace-refactor/internal-modules-compact-verified/
  backup.json       完整原始记录
  schema.json       表定义
  migration.sql     本次实际执行的 SQL
  result.json       applied=true 及逐表结果
  audit.json        独立连接复查结果
```

连接配置、原始业务数据和具体 SQL 保存在仓库外。后续确需重新迁移时使用新输出目录，由脚本重新生成计划，不直接重放旧 SQL：

```powershell
python -X utf8 document/sql/20260912_internal_module_cleanup.py `
  --connections "$env:TEMP/locode-workspace-refactor/connections.json" `
  --output "$env:TEMP/locode-workspace-refactor/internal-modules-new-run" `
  --apply
```

## 验证过程

先保存完整快照、DDL 与 SQL，在专用 test 库的会话临时表中演练，逐表核对结果，验证幂等性及事务回滚；随后锁定开发库相关行，检查与初始快照一致，执行相同 SQL，完整核验写入结果后提交。提交后再用独立连接检查通用模块、旧引用和菜单授权目标，均通过。

为减少 VPN 下的传输，仅在测试副本中将主键不变、且本批 SQL 不修改的长文本替换为短占位值。每次运行强制验证缩减前后生成的 SQL 逐条完全相同。本次测试副本从 74,844,545 字节减至 5,444,065 字节；原始备份、正式写入和开发库前后核验仍使用完整数据。临时表核验读取全部装载记录。

前几轮因连接超时或重置而停止，均未进入开发库写入阶段；失败记录保存在原私有输出目录，详细过程见 [实施进度](../ai-prompt/workspace-organization/workspace-file-organization-progress.md)。两套 MySQL 的 `max_allowed_packet` 均为 50 MB，未将此前断连直接归因于数据包大小。
