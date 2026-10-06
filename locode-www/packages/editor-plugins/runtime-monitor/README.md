# 运行与监控

`runtime-monitor` 贡献应用 IDE 的统一活动栏入口和侧栏，活动栏 order 100，位于“版本与发布（Git）”下方。侧栏依次打开：

1. 项目统计：`project-stats.overview`，完整页和 store 由 project-stats 插件提供。
2. AI 使用统计：`ai-usage.stats`，筛选参数、请求统计和请求明细由 ai-usage 插件提供。
3. 接口日志：`runtime-monitor.api-logs`。
4. 系统日志：`runtime-monitor.system-logs`。

四个页面通过 `relatedViewIds` 关联此入口，标签切换时由宿主同步选中状态。进入侧栏默认打开项目统计，已打开的监控页面保持当前选择。统计插件不再贡献各自的活动栏和侧栏。

## 接口日志

固定使用宿主当前 `topUnit` 和 `applicationId` 查询 `GET /dde/log`，默认包含当前应用的全部接口，不读取当前文件 ID。筛选项为接口 ID、时间范围和执行结果，接口 ID 与时间范围排列在同一行。时间使用既有 `runBeginTime_ge/le` 参数，只接受日期选择器的 `YYYY-MM-DD HH:mm:ss` 有效值，后台负责转换为查询时间，前端不硬编码时区偏移。执行结果依据 `errorPieces`。列表参考底部“日志与状态”的执行历史样式，选中记录后读取 `GET /dde/log/{logId}` 和 `GET /dde/log/{logId}/details`，展示执行概览和节点数据。列表限定当前应用与租户，详情检查归属。执行步骤未持久化时展示空步骤列表。

## 系统日志

复用 admin 插件导出的 `AdminSystemLogView`，注入只读 action 回调，列表与详情保持系统管理页面的布局。列表通过 `GET /sys/log` 强制附带当前应用和租户，详情通过 `GET /sys/log/{logId}` 读取并检查归属。筛选参数不能覆盖应用范围，删除 action 被拒绝且删除入口隐藏。

业务接口主动写入后才会产生系统日志。未连接后台或缺少当前应用、租户信息时显示提示，不请求其他应用的日志。

## 验证

包内测试覆盖侧栏顺序与标签同步、全部接口查询、时间与执行结果条件、列表与详情归属、只读系统日志复用，以及异步查询返回顺序。
