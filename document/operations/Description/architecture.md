# 服务与部署边界

所属领域operations。当前代码/启动入口核对2026-10-14。

| 服务 | 代码与入口 | 职责 |
| --- | --- | --- |
| 主 API | [Spring Boot 入口](../../../locode-background-apis/src/main/java/net/locode/platform/config/IdePlatformApplication.java) | `/apis` 身份、应用、资源、页面、DDE、流程、文件、IM 与日志 |
| 定时任务代理 | [AgentApplication](../../../locode-timed-task-agent/src/main/java/net/locode/platform/agent/AgentApplication.java) | Quartz 和 DDE JobRun 轮询与执行，与主 API 共享平台库 |
| 开发 IDE | [locode-shell](../../../locode-www/apps/locode-shell/README.md) | 编辑器宿主、workspace 同步和插件 |
| 应用门户 | [applications](../../../locode-www/apps/applications/README.md) | 已发布业务页面、IM 和业务助手 |
| Agent API | [Node web-api](../../../locode-www/vendor/claude-lib/apps/web-api/README.md) | 模型与工具编排、技能和会话；业务授权与执行由 Java 负责 |
| 外部 MCP | [locode-mcp CLI](../../../locode-www/packages/locode-mcp/README.md) | 外部开发 Agent 使用的 stdio 工具 |

当前本机常用8080/5173/8890/3100是启动配置，不是固定生产拓扑。旧apps/im和5180宿主已经退役，不能因遗留dist/node_modules恢复该服务。

主库、租户数据服务、Redis会话/缓存、文件存储和可选ES各有生命周期。运行状态与配置信息从相应代码/部署环境读取，不解析document中的账号、URL或标题。Java运行Schema从所属classpath资源读取；Node技能从代码或技能分发包读取。
