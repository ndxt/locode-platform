# 服务与部署边界

所属领域operations。当前代码/启动入口核对2026-10-14。

| 服务 | 代码与入口 | 职责 |
| --- | --- | --- |
| 主API | locode-background-apis，Spring Boot主JAR | /apis身份、应用、资源、页面、DDE、流程、文件/IM/日志 |
| 定时任务代理 | locode-timed-task-agent | Quartz和DDE JobRun轮询/CAS执行；与主API共享平台库，不是LLM Agent |
| 开发IDE | locode-www/apps/locode-shell | 正式编辑器宿主、后端同步workspace、插件 |
| 应用门户 | locode-www/apps/applications | 已发布业务页面、IM和业务AgentBubble |
| Agent API | vendor/claude-lib/apps/web-api | Node模型/工具编排、技能与会话；Java保持业务执行和鉴权 |
| 外部MCP | locode-mcp独立CLI | stdio开发工具；不借Shell代理模型工具流量 |

当前本机常用8080/5173/8890/3100是启动配置，不是固定生产拓扑。旧apps/im和5180宿主已经退役，不能因遗留dist/node_modules恢复该服务。

主库、租户数据服务、Redis会话/缓存、文件存储和可选ES各有生命周期。运行状态与配置信息从相应代码/部署环境读取，不解析document中的账号、URL或标题。Java运行Schema从所属classpath资源读取；Node技能从代码或技能分发包读取。
