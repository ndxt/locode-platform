# 应用、workspace与版本

应用/业务模块、目录与文档身份、配置管理、问题反馈、Git、快照、归档导入/恢复和发布统一归本领域。

| 阅读任务 | 文档 |
| --- | --- |
| 总体机制 | [架构](Description/architecture.md)、[workspace与权限合同](Description/contracts.md) |
| 项目归档与版本操作 | [归档格式](Description/archive-format.md)、[持久化/操作](Description/operation-contract.md)、[引用映射](Description/reference-mapping.md)、[写边界](Description/write-boundaries.md) |
| 版本与导入导出整改 | [现行差异对照与整改方案](Description/version-exchange-remediation-plan.md) |
| 导入阻塞逐项评审 | [全路径原因、已确认处理出口](Description/import-blockers-review.md)（2026-10-28，整改已部署，本次全量验收通过） |
| 对象交换与来源 | [workspace交换](Description/workspace-exchange.md) |
| 日志、文件诊断与问题反馈 | [业务日志](Description/business-logs.md)、[文件诊断与反馈边界](Description/contracts.md#6-文件诊断与项目问题反馈)、[issues](Description/issues.md) |
| 开发/操作/验证 | [开发](Description/development.md)、[操作](Description/operations.md)、[测试](Description/testing.md)、[遗留](backlog.md) |

后台源码位于 `core/application` 与 `core/pm`，IDE原生工作台位于 `editor-plugins/app-settings`。平台服务部署归 [operations](../operations/README.md)，四类工件执行语义归各领域。
