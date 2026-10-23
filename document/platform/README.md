# 平台总体与检索

Locode的领域文档按职责组织，本文是跨领域说明入口；完整模块目录和任务阅读路径见 [文档中心](../README.md)。

| 内容                                      | 文档                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 当前实现、分层与领域地图                  | [总体架构](Description/architecture.md)                                                                                                    |
| 四类工件、身份与共同元模型                | [工件模型](Description/artifact-model.md)                                                                                                  |
| 跨工件引用与发布依赖                      | [依赖](Description/cross-artifact-dependencies.md)                                                                                         |
| 租户/应用/资源权限及Agent边界             | [权限](Description/permission-model.md)                                                                                                    |
| 生成、校验、暂存、提交、发布与恢复        | [生命周期](Description/artifact-lifecycle.md)                                                                                              |
| IDE 文件本地/远端同步、异常兜底与本机备份 | [Workspace 文件同步](Description/workspace-file-sync.md)                                                                                   |
| 开发MCP、浏览器Runtime、DDE发现与业务助手 | [工具治理](Description/tool-governance.md)                                                                                                 |
| 工程开发、文档维护与验证                  | [开发](Description/development.md)、[文档结构](Description/documentation-structure.md)、[测试](Description/testing.md)、[遗留](backlog.md) |

领域规则只维护一份正文：服务端 workspace/版本归 application，IDE 文件同步与本机备份的共同策略见本文专题，认证归 system，数据访问归 resource/dde，页面/流程各自维护执行语义。platform 解释关联和共同边界。
