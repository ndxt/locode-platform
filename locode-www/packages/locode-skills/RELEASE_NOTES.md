# @locode2/skills 1.2.0

状态：已发布；npm `latest` / `next` 均指向 `1.2.0`。

## 发布验证

- 公开 registry 包 SHA-1：`529a0198667ca8e119f65ade3cbc661ca7bc08c7`。
- 公开 registry 包 integrity：
  `sha512-XNkvB7NAkpk+E/ZPTb8nGTUDjEKJHh6wmWoDOHHwXODcgt+bYZGGt++R9ffebnOLNOYCV6g+QI9r9jNGigk22g==`。
- 从公开 registry 隔离安装后，确认九个 Skill bundle 为 `1.2.0`，且 MCP
  `mcp__locode_skill__read` 可正常读取 `locode` Skill。

## 数据字典写入

- `locode` 增加应用数据字典创建、增量更新、应用关联、确认写和回读验证流程。
- 明确更新条目按 `dataCode` upsert，未传条目保留；停用使用 `dataStatus: "F"`，不把遗漏
  解释成删除。
- 创建成功但应用关联失败时保留已完成结果并报告部分失败，不执行破坏性自动回滚。

## 元数据衔接

- `locode-db` 在配置字典引用前要求目录已创建、关联并可读，然后才进入元数据字段
  preview/confirm 流程。
- code 继续作为保存值，展示仍使用标准只读 `Desc` 字段。

## 兼容性

- 仍包含九个 Skill，安装目录、CLI、manifest schema 和自动发现策略保持不变。
- `topUnit` 仍由已认证的应用上下文派生，Agent 不得传入另一个租户。
