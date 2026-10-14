# ShenBi 开发运行时架构

所属领域：shenbi。状态：当前实现。更新日期/代码核验：2026-10-14；基线 `b9177d40d`。真源：[AgentRuntime](../../../locode-www/packages/agent-runtime/README.md)、[Mini](../../../locode-www/packages/agent-pi/README.md)、[Bridge](../../../locode-www/vendor/claude-lib/packages/locode-bridge/README.md)。

## 分层与执行链路

编辑器 Agent 插件提供消息、权限、附件、上下文来源、计划与停止状态。宿主只消费引擎中立的 `AgentRuntime`、`AgentSession`、能力描述和流事件；不通过引擎 ID 猜 UI 可用性。一个会话只属于一个引擎，不能在恢复时静默换引擎。

| 层 | 职责与源码 |
| --- | --- |
| UI/宿主 | `packages/editor-plugins/agent`、`apps/preview` 注入实际应用/租户/用户/活动文件与选择；实现面板与许可 |
| 中立协议 | `packages/agent-runtime` 定义会话、能力与引擎注册 |
| Max | `vendor/claude-lib/packages/core` 的 ClaudeCodeRuntime 与运行引擎；通用服务、工具、持久存储与子代理协调 |
| Mini | `packages/agent-pi`；复用模型代理、VFS、权限、附件、LSP、WebFetch、Skills 与 RuntimeTools |
| Locode 适配 | `vendor/claude-lib/packages/locode-bridge` 把宿主命令、读取、原生身份和验收接入运行时 |
| 共用领域工具 | `vendor/claude-lib/packages/locode-mcp` 的定义/校验/handler/services；外部 stdio 与 Browser 共用领域语义 |
| Node sidecar | `vendor/claude-lib/apps/web-api` 的模型代理、Skill 资源、上下文状态与应用业务助手服务 |
| Java | 原生应用/资源/页面/DDE/流程权限、草稿与正式对象、事务和运行结果 |

浏览器开发 Agent 直接调用注册的 RuntimeTool，外部 MCP 使用 stdio 协议；工具名相似不表示浏览器经 stdio 转发。`/api/agent/mcp/resources` 是 Skill facade，`/dde/meta/mcp-tools` 是已发布业务 API 描述，两者也不是开发 stdio transport。

## 两引擎与按需能力

Max 为默认 `claude` 引擎；Mini 保持浏览器安全，支持 Locode RuntimeTools 和 ToolSearch，但不提供一般外部 MCP adapter 或普通多 Agent 编排。Mini 的 Fork Skill 是关联父会话的隔离内部会话。专用 API writer 有显式 pilot 接线，不能据此宣称 Mini 获得任意委派能力。

工具发现和执行分别检查当前任务、workspace policy 与许可。ToolSearch 使用共享排名，精确名称只选指定工具，已可见工具报告为已激活；宽泛关键词不补满无关候选。中文检索使用当前合法工具的关键词，不创建别名、不扩大权限；Mini 最多激活八项，生命周期由引擎管理。权限作用域和具体写前 gate 是实际调用合同，发现成功不产生执行授权。

设计模式限定指定 Markdown 计划，禁止实现/后台写入及业务样本读取；支持已有只读 SQL 预览和退出设计模式。用户授权决定操作范围，领域 gate 仍检查对象和版本。

## 持久工作与运行所有者

任务账本独立于 transcript，完整来源、目标、约束、版本与未知写入不会因上下文压缩丢失。TodoWrite 对小组成果调用宿主独立 verifier，最终状态来自实际内容与范围检查，模型文字或勾选项不充当证明。来源变化只失效相关后继。

显式 checkpoint 停止后续派发；仅新的用户 send 恢复。许可等待、模型流、退避和保存等待中的停止区分用户暂停、transport 中断、维护停止与 provider 错误。宿主刷新和重连不自动解除原暂停，也不重放未知写入。

长期 worker 的单一执行所有者、UI 断开重连与生产压力仍为暂缓方向，现有持久会话/恢复测试不证明该方向已交付。

## 已交付范围与限制

2026-10-14 唯一第二轮 `progress.md` 记录 B01–B15 在调整后的当期必要范围收口；I01–I06 也完成并部署。B03 的真实来源绑定/单件 DB 保存、B04 知识隔离/问答、B05 菜单角色、B07 材料读取/安全负例、B08 计划恢复、B09 双终态原生核验都有代表性证据。详细范围见[验证](testing.md)。

此状态不等于公司 VERTICAL-001、本机 check-1003、历史 strict 全场景或示例全部需求均通过；本轮未重新发布 npm，没有同质量成本收益证明。API writer 仍显式 pilot，默认并发保持 3；应用业务助手不纳入外部 MCP 产品范围。独立限制统一见[遗留](../backlog.md)。
