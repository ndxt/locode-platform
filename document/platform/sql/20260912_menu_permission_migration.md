# 菜单占位 API 与授权迁移

执行工具为 `20260912_menu_permission_migration.py`，复用通用模块脚本的私有备份、SQL 生成、真实 MySQL 临时表演练、幂等/回滚验证和开发库锁定核验。

```powershell
python -X utf8 document/sql/20260912_menu_permission_migration.py `
  --connections "$env:TEMP/locode-workspace-refactor/connections.json" `
  --output "$env:TEMP/locode-workspace-refactor/menu-permissions-20260912-applied" `
  --apply
```

复跑必须使用新的 output 目录。去掉 `--apply` 只生成 SQL 并演练。连接参数不提交仓库；完整备份、DDL、实际执行的 `migration.sql` 和 `result.json` 保存在上述私有目录。

## 已核实的存量情况

- 占位 API 同时具有 `api_tag=menu-permission`、`/__menu_permission/` 路由及 `moduleId + 'show'` 身份，执行图为空。
- 有 16 个占位 API 的模块已删除，均无角色授权，可清理残留接口。若缺失模块仍有授权，脚本拒绝转换，避免生成悬空 M 授权。
- 有少量占位 API 曾被编辑器保存为空 Gateway 图，其中一条 MODULE_ID 被文件模块覆盖。因此菜单目标按原占位身份确定，再校验实际模块的应用归属；不能直接信任接口当前 MODULE_ID，也不能只凭名称或标签删除有执行节点的接口。
- 清除占位 API 对应的目录节点/墓碑，并重置受影响 workspace 的同步回执，要求客户端重新读取快照。

## 执行结果

2026-09-12 已提交开发库，提交前后逐表比较结果一致；test 库使用会话临时表，未修改同名永久表。

- 95 条菜单授权从 A 改为 M，OPT_API_ID 改为实际模块 ID，其他授权字段保留；7 条真实 API 授权仍为 A。
- API 草稿、发布表各删除 534 条占位记录；开发库再次查询占位 API 剩余均为 0。
- 更新 1 份应用 workspace 和 1 份内部模块旧目录。
- 共 1260 条 SQL；权限主键变化以 95 次插入、95 次删除执行，最终权限总数仍为 102。
- 真实 MySQL 结果比较、重复迁移无变更、事务回滚及开发库并发校验均通过。

此前 `menu-permissions-20260912-verified`、`menu-permissions-20260912-final` 目录中的校验尝试在写库前停止，不能作为已执行记录。旧内部模块目录迁出及普通文件登记不属于本批。
