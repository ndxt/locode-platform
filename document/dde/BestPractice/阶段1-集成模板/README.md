# 阶段 1 集成模板

这些模板是项目级可复制样例，不是 Locode 平台内置表协议，也不会向平台主库创建表。

## 使用前提

1. 在应用库或显式配置的治理库执行 [`sql/stage1-project-tables.sql`](./sql/stage1-project-tables.sql)。
2. 将应用库中的治理表注册为 DataService，随后才能使用 `sqlWrite` 写入快照、批次和水位。
3. 将源库、目标库和应用库分别注册为 DataService，替换 flow JSON 中的 `{{...}}` 占位符。
4. 不把真实数据库地址、账号、密码提交到模板、fixture 或 flow JSON。

## 模板目录

| 模板 | 组合 | 语义 |
| --- | --- | --- |
| `flows/full-table-sync.json` | `sqlQuery` 页批 → 可选 `map/check` → `sqlWrite(merge)` | 有界全量表到表同步；调用方循环递增 `pageNo`，不把历史页累积到 `BizModel` |
| `flows/watermark-increment.json` | 项目 checkpoint → 带上下界的 `sqlQuery` → `sqlWrite(merge)` → checkpoint CAS | 项目自持久化水位的至少一次增量；删除捕获和日志 CDC 不在范围内 |
| `flows/ddl-sync.json` | `schemaInspect` → `compare/map` → 项目审批/审计 → `sqlRun`（可选） | 默认 dry-run/additive-only；执行后必须重新 `schemaInspect` |

## 运行约束

- 页批必须使用稳定排序；源表变化期间，offset 分页不伪装成一致性快照。
- `sqlQuery` 将数据库列名映射为 DDE 属性名（例如 `updated_at` → `updatedAt`）；`sqlWrite.fieldMap` 的右侧表达式使用属性名，左侧仍使用目标物理列名。
- `sqlWrite` 的 merge 必须有稳定业务键和目标唯一约束；目标写入成功、水位更新失败时由项目运行表发现并补偿。
- JobRun 的 `runId/businessDate` 由阶段0 `jobContext` 提供；业务批次、水位和治理快照由项目表显式写入。
- DDL 执行前必须有审批和 dry-run 记录；默认禁止 DROP、类型缩小、隐式重命名和未经审批的跨方言 ALTER。
- 已注册为 Locode DataService 的目标库，DDL 执行后需要通过受保护的平台元数据服务刷新 `f_meta_*`；不能用普通 `sqlWrite` 直接写平台元数据。

## 验证方式

模板的占位符替换后，应挂在 JobRun 上执行手动、CRON、BACKFILL 和 UPSTREAM 回归。真实数据库验收使用本地环境变量提供凭据，不能以 mock 结果替代真实库证据。
