# Workspace 存量数据迁移

执行工具：`20260912_workspace_data_migration.py`。内部模块关系清理另由 `20260912_internal_module_cleanup.py` 执行，必须先完成本文迁移。

```powershell
python -X utf8 document/sql/20260912_workspace_data_migration.py `
  --connections "$env:TEMP/locode-workspace-refactor/connections.json" `
  --output "$env:TEMP/locode-workspace-refactor/workspace-data-20260912-verified" `
  --apply
```

输出目录中的 `backup.json`、`schema.json`、`migration.sql`、`audit.json`、`result.json` 为私有执行材料，不提交业务正文或连接参数。重新执行需指定新目录；不带 `--apply` 仅演练。

## 迁移规则

- 系统单例按 `MD5(applicationId + '/' + docType)` 整理身份，每个应用补齐 workspace。
- 当前 workspace 的文件位置优先，旧 C 类型模块的 `locodeIde` 只补入尚未迁出的节点；迁出后删除旧内嵌目录数据。
- 两份非空表设计转为 UUID32 普通 tableDesign 文档，完整保留设计内容。源模块清理前已写入文档及 workspace。
- 页面、API、流程草稿和普通文档逐一登记。未登记的历史对象明确放在根目录，只在本脚本中修复，不增加运行时扫描或“未归类”目录。
- 草稿的逻辑删除状态决定活动节点或墓碑，保留回收对象身份及可用的原目录信息。
- 清理指向不存在对象的文件引用；名称按现有跨平台文件规则整理，同级重名增加数字后缀，详情留在 audit.json。对象 ID 不因改名改变。
- 清理路径缓存及旧 remoteModuleId 字段，重置同步修订和回执，客户端重新读取快照。

## 已执行结果

2026-09-12 20:06 已提交开发库。先在真实 test 库的会话临时表演练、逐表比较、验证幂等和回滚，再锁定开发库并核验提交结果。

- workspace 从 51 份补齐到 84 份；全部文档共 174 份。
- 补登记 1,070 个文件对象；迁出 2 份表设计。
- 活动树共 3,291 个节点，其中 3,023 个文件、268 个目录；回收对象墓碑 188 个。
- 两个已不存在的页面各在新旧目录中保留一条引用，清理这 4 条失效引用。
- 602 个节点名称按路径规则整理，完整变更清单保存在私有 audit.json。
- 共 225 条 SQL：文档身份/正文变更 175 条，旧模块内嵌内容更新 50 条。主键变化通过插入新行、删除旧行实现，不能将 SQL 条数当作文档数。

本批不删除内部模块，不修改工作流上下文与 API 模块归属；这些在内容迁出后由下一批脚本映射到固定通用模块。
