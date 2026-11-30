# `@shenbi/editor-plugin-project-stats`

提供项目统计工作台视图 `project-stats.overview`，包含工件、文件、接口运行和开发任务统计。
统计页面及其数据 store 由本包维护，查询通过现有后端接口完成。
文件数量及大小使用 `GET /file/library/application/{applicationId}/stat`，统计所属应用的项目文件。

“运行与监控”的活动栏入口和侧边栏导航由 `@shenbi/editor-plugin-runtime-monitor` 维护，
通过 `workbench.openView` 打开本包的视图。本包不贡献独立活动栏入口或侧边栏摘要。

```bash
pnpm --filter @shenbi/editor-plugin-project-stats test
pnpm --filter @shenbi/editor-plugin-project-stats type-check
```
