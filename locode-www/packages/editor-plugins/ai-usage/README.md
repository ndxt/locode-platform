# AI 使用统计插件

`@shenbi/editor-plugin-ai-usage` 提供统一的 AI 使用统计工作区页面，由运行与监控导航打开。
它不再注册独立活动栏或主侧边栏。

- 页面 ID：`AI_USAGE_STATS_VIEW_ID`（`ai-usage.stats`）。
- 时间范围、模型供应商、模型、请求状态和倍率筛选均位于页面内，在请求统计和请求明细标签间共享。
- 请求明细按时间排序并分页；切换标签保留筛选和当前页，筛选变化时回到第一页。
- 请求统计、导出与删除继续使用相同的筛选结果。
- `AiUsageDataSource` 由宿主注入，可以读取本地或后台日志；删除仍取决于数据源是否提供 `deleteLogs`。

数据读取与筛选由 `ai-usage-store.ts` 管理，聚合、格式化及 CSV 导出由 `usage-data.ts` 管理。
宿主负责运行与监控入口和侧边栏的选中状态，页面不会强制切换主侧边栏。

验证：`pnpm --filter @shenbi/editor-plugin-ai-usage test`、
`pnpm --filter @shenbi/editor-plugin-ai-usage type-check`。
