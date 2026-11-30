# 应用、workspace 与版本

本领域维护应用与业务模块、工作区目录及身份、运行配置、Git 版本、内容交换、恢复、日志和问题反馈。`Description/` 保存当前规范和说明；`process/` 保存方案、评审、部署、测试及验收过程；当前未完成事项只登记在 [backlog](backlog.md)。

## 当前规范与说明

| 阅读任务 | 文档 |
| --- | --- |
| 总体机制与目录权限 | [架构](Description/architecture.md)、[workspace 与权限合同](Description/contracts.md) |
| Git、发布、交换与恢复的概念 | [项目版本与内容交换](Description/workspace-exchange.md) |
| 归档数据及执行约束 | [归档格式](Description/archive-format.md)、[持久化与操作](Description/operation-contract.md)、[引用映射](Description/reference-mapping.md)、[写边界](Description/write-boundaries.md) |
| 应用访问与运行 | [登录、框架、业务入口及运行参数](Description/access-and-runtime.md) |
| 在应用中启用业务助手框架，区分业务页签与补参页签 | [框架配置和页签行为](Description/access-and-runtime.md#业务助手框架试用版)、[业务助手导航与办理](../business-assistant/Description/contracts.md) |
| 同步与异常处理 | [同步恢复](Description/sync-recovery.md)、[Git 配置与运行操作](Description/operations.md) |
| 日志、文件诊断和反馈 | [业务日志](Description/business-logs.md)、[文件诊断边界](Description/contracts.md#6-文件诊断与项目问题反馈)、[项目问题与反馈](Description/issues.md) |
| 开发与验证方法 | [开发](Description/development.md)、[测试指南](Description/testing.md) |

## 过程记录与待办

[过程记录索引](process/README.md) 提供整改方案、65 项导入阻塞评审、各次验证和部署证据。历史记录中的建议、源码行号、环境结果和“待完成”状态属于当时上下文；当前行为以以上规范及实际代码为准，不把不同窗口合并为一次全量验收。

处理导入或恢复前，先从[内容交换](Description/workspace-exchange.md)确认是当前草稿、固定发布版本还是跨应用导入，再按[操作合同](Description/operation-contract.md)核对副作用。安排下一步时查[应用待办](backlog.md)，其中 APP-05 是功能候选，导入后运行、断线恢复和指定环境的验证各有单独范围。

实现入口为[应用后端](../../locode-platform-core/src/main/java/net/locode/platform/application/)、[项目管理](../../locode-platform-core/src/main/java/net/locode/platform/pm/)与 [IDE 应用工作台](../../locode-www/packages/editor-plugins/app-settings/)。平台服务部署见 [operations](../operations/README.md)，页面、接口、流程及数据库运行语义分别由对应领域维护。
