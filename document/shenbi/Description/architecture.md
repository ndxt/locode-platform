# ShenBi 开发运行时架构

所属领域：shenbi。状态：当前源码实现；服务加载与业务验收另见 [本批进度](../process/promote/progress.md)。更新日期/架构代码核验：2026-10-26 工作区；历史验收基线 `b9177d40d`。真源：[中立入口](../../../locode-www/packages/agent-runtime/src/index.ts)、[协议](../../../locode-www/vendor/claude-lib/packages/core/src/runtime/types.ts)、[Mini](../../../locode-www/packages/agent-pi/README.md)、[Bridge](../../../locode-www/vendor/claude-lib/packages/locode-bridge/README.md)。

## 分层与执行链路

编辑器 Agent 插件提供消息、权限、附件、上下文来源、计划与停止状态。宿主只消费引擎中立的 `AgentRuntime`、`AgentSession`、能力描述和流事件；不通过引擎 ID 猜 UI 可用性。一个会话只属于一个引擎，不能在恢复时静默换引擎。

| 层            | 职责与源码                                                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI/宿主       | `packages/editor-plugins/agent` 是插件入口；实际 Panel、runtimeHost 在 `vendor/claude-lib/packages/locode-bridge`；`apps/locode-shell` 通过共享编辑器宿主注入应用/租户/用户/活动文件与选择，`apps/preview` 提供独立预览宿主 |
| 中立入口/协议 | `packages/agent-runtime` 重导出协议，维护能力描述与懒加载注册；`AgentRuntime/AgentSession` 类型真源在 `vendor/claude-lib/packages/core/src/runtime/types.ts`          |
| Max 特有循环  | `core/src/runtime/ClaudeCodeRuntime.ts` 装配/恢复会话；`core/src/vendor/claude-code-core/QueryEngine.ts` 执行主循环                                                   |
| Mini 特有循环 | `packages/agent-pi/src/runtime.ts` 与 `src/upstream/agentHarness.ts`；管理 Pi 消息、工具激活、请求与压缩                                                              |
| 共用通用机制  | `vendor/claude-lib/packages/core` 的工具准入、ToolSearch、Skills、PermissionChannel、ToolLoopGuard、任务账本、输入队列、子代理协调与请求投影；Mini 直接复用其中的实现 |
| Locode 适配   | `vendor/claude-lib/packages/locode-bridge` 把宿主命令、读取、原生身份和验收接入运行时                                                                                 |
| 共用领域工具  | `vendor/claude-lib/packages/locode-mcp` 的定义/校验/handler/services；外部 stdio 与 Browser 共用领域语义                                                              |
| Node sidecar  | `vendor/claude-lib/apps/web-api` 的模型代理、Skill 资源、上下文状态与应用业务助手服务                                                                                 |
| Java          | 原生应用/资源/页面/DDE/流程权限、草稿与正式对象、事务和运行结果                                                                                                       |

浏览器开发 Agent 直接调用注册的 RuntimeTool，外部 MCP 使用 stdio 协议；工具名相似不表示浏览器经 stdio 转发。`/api/agent/mcp/resources` 是 Skill facade，`/dde/meta/mcp-tools` 是已发布业务 API 描述，两者也不是开发 stdio transport。

```mermaid
flowchart TD
  UI[编辑器插件与 Bridge Panel] --> HOST[Bridge runtimeHost 与宿主适配]
  HOST --> ENTRY[agent-runtime 中立入口]
  ENTRY --> MAX[Max: ClaudeCodeRuntime / QueryEngine]
  ENTRY --> MINI[Mini: Pi runtime / agentHarness]
  MAX --> SHARED[core 共用工具、上下文、权限、任务、循环保护与协调器]
  MINI --> SHARED
  SHARED --> TOOLS[Bridge RuntimeTools / locode-mcp 领域服务]
  TOOLS --> JAVA[Java 原生资源、草稿、发布与运行]
  HOST --> SIDECAR[web-api 模型代理与 Skills 资源]
  STDIO[外部 stdio MCP] --> TOOLS
```

Skills 是任务方法和按需知识，Schema/工具是可执行合同，Java/宿主提供实际结果；四者不能互相替代。应用的字段、角色编码与业务默认值从实际工件或上下文读取，不写入通用循环的业务特例。

审批宏的拓扑和规则由 `packages/schema/types/workflow-approval.ts` 单处构造。Workflow编辑器把普通节点/边转换为画布结构，Agent的 `mcp__locode_flow__build_approval_fragment` 薄工具调用同一函数；Browser/stdio、Max/Mini共用该入口。纯构造只返回流程片段、连接点和持久结果表达式，不读取组织、选择人员或保存/发布；后续沿既有工件与原生流程链路完成。页面、角色、参数及业务出口来自当前任务，不由通用宏猜测。

## 两引擎与按需能力

Max 为默认 `claude` 引擎，Mini 的 ID 为 `pi`。两者均支持通用子代理；当前能力描述中的 `subagents` 均为 true。编辑器子代理偏好默认关闭，开启后共用 `runtimeHost` 配置：并发 3、排队 8、深度 1、每个默认执行预算 10 分钟，没有单根累计子代理数量限制。许可等待暂停该预算并受独立租约限制，10 分钟不是总墙钟上限。支持、启用和专用 writer 的试点状态是三个不同事实。

| 能力                                                 | Max                                                                                     | Mini                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Locode RuntimeTools、ToolSearch、Skills、Fork Skills | 支持                                                                                    | 支持；自行管理专用工具的激活生命周期                                                      |
| 通用子代理、后台协调与父代理完成屏障                 | 支持；受当前开关/权限/范围约束                                                          | 支持；受同一宿主开关及单层/写范围约束                                                     |
| 一般外部 MCP adapter                                 | 能力支持，仍需宿主配置                                                                  | 不提供；Locode 浏览器领域工具仍可用                                                       |
| 持久任务、真实成果核验、用户补充队列、取消与循环保护 | 共用合同                                                                                | 共用合同                                                                                  |
| 可选 per-send 执行策略                               | 支持请求数/时长上限、遇供应商输出上限停止、连续未变结果限制；普通发送不自动设置这些策略 | 对上述策略的已定义值报 `unsupported_execution_policy`，不静默忽略；undefined 保留普通发送 |

Mini 的 Fork Skill 在关联父会话的内部隔离会话执行，不等同任意多层委派。专用 API writer 仍为显式 pilot；不能用通用子代理支持推断其业务质量或成本收益已经通过。

内置子代理只有 `analyze / implement / verify`，定义由 Core 单处提供，Node 和两引擎复用；搜索归分析的方法，审查与测试证据归核验。父代理负责分工、业务写入测试、集成及最终判断，按需要委派。权限、最小输入与实际输出见 [子代理合同](contracts.md#三类子代理)。旧角色不再作为执行别名；历史模型偏好作为用户数据保留，冲突不会静默替用户选择。

开启子代理且没有项目自定义定义时，界面代理目录可显示 5 项定义：3 个通用 built-in，加上现有 managed `locode-api-writer` 与 `locode-page-writer`。后两者是实现职责下的受限专业策略；目录项数不表示职责分类、并发数或必经阶段，API writer 的显式 pilot 边界保持。

工具发现和执行分别检查当前任务、workspace policy 与许可。ToolSearch 使用共享排名，精确名称只选指定工具，已可见工具报告为已激活；宽泛关键词不补满无关候选。中文检索使用当前合法工具的关键词，不创建别名、不扩大权限。默认每次发现最多 8 个匹配，可配置；这不是一次 send 累计只能激活 8 项，Mini 会向当前 send 的激活集合累加。权限作用域和具体写前 gate 是实际调用合同，发现成功不产生执行授权。

计划模式限定指定 Markdown 计划，禁止实现/后台写入及业务样本读取；支持已有只读 SQL 预览和退出计划模式。界面名称为“助手 / 计划”（Assistant / Plan），内部模式值仍为 `assistant / design`，不迁移历史偏好。助手模式仍可完成设计与开发；计划模式是可选的本轮规划约束。用户授权决定操作范围，领域 gate 仍检查对象和版本。

## 持久工作与运行所有者

工具执行记录独立于 transcript，相关目标、约束、版本与未知写入不会因上下文压缩丢失。TodoWrite 对小组成果调用宿主独立 verifier，最终状态来自实际内容与范围检查，模型文字或勾选项不充当证明。来源变化只失效相关后继。

TodoWrite 的记录与核验是显式可选操作，账本不是执行、恢复或正常结束的许可。普通文件写入只依赖实际工具权限、取消和原子版本保护，不自动持久化意图或核验账本。API/Page writer 提供固定目标、真实基线与按需资料目录，不增加阅读戳、修复计数或固定 TTL；专用绑定按运行终态/取消释放。边界和删除依据见[约束简化审计](../process/promote/constraint-simplification.md)。

两引擎使用同一个 `ToolLoopGuard`：相同失败 3 次、相同只读结果 5 次后退避；无实质进展 12 次先诊断，再 12 次仍无进展报 `task_stalled`。提交回执的技术版本、空页翻页和记账文字不能充当实际进展。原生文件问题报告按问题、正文身份和有效分页观察，刷新报告版本本身不算进展。诊断附最近工具、观察类型、目标/依赖关联与失败原因；关联仅用于解释，未登记来源仍可正常读取。模型断网重连采用可取消的 5/10/20 秒持续等待策略，无累计上限；这是用户确认保留的长期执行机制，不归为空跑缺陷。

普通记账与技术存储不停止运行，不提供模型可调用的停止 checkpoint。按当前完整委托连续推进；历史账本不驱动无关新请求。用户停止或中断后仅新的用户 send 恢复。许可等待、模型流、退避和保存等待中的停止区分用户暂停、transport 中断、维护停止与 provider 错误。宿主刷新和重连不自动解除原暂停，也不重放未知写入。

2026-10-25 R10已在Max/Mini真实GLM短任务中验证停止、刷新原会话、明确继续；Mini同会话双标签竞争只有主运行派发模型请求。恢复当前结果优先保留活动根运行，否则取实际结束时间最新的结果，较晚开始但先失败的竞争提交不会遮住主任务终态。证据见[进度](../process/promote/progress.md#r10真实恢复与结果选择)；长期连续压力和完整断网组合仍未新增现场覆盖，不能从这个短链推断。恢复继续核对原会话、暂停与未知回执。

## 普通 MD 计划与持续开发

当前边界见 [SOP 合同](../../sop/Description/contracts.md)。计划是文件树中的普通 Markdown plan 文档，按六因素提供可裁剪指导；章节/编号可选，开发者可改、跳过或关闭建议。多份计划以正文实际 ID/链接按需关联，不建强制总体计划或新阶段状态。

开发者自行执行，或明确委托 ShenBi 研发、审核、测试及更新进度。委托后使用原会话、已有工具循环和内部执行记录持续完成就绪工作；普通持久化不停止运行。进度在约定节点通过普通文件读写保存，不依赖计划绑定、机器映射、自动投影或第二次计划保存。创建/讨论计划本身不启动实施。

通用 session 单 owner、原生身份、版本/CAS、权限与未知回执保护保持；计划保存失败不重做业务成果或阻断独立任务。刷新/中断后用户明确继续原 session，仅查下一工作相关记录，不全量扫描或重绑。多计划重合工件仍由原生写保护处理，不宣称跨设备/全局工件锁；关闭页面后续跑不在范围。

既有恢复、长期模型及业务现场证据保留原限制；不以本轮简化补记通过，也不把已删除机制的覆盖或两个迭代变成当前计划功能的验收门槛。当前简化矩阵见 [SOP 验证](../../sop/Description/testing.md)。

## 已交付范围与限制

2026-10-14 唯一第二轮 `progress.md` 记录 B01–B15 在调整后的当期必要范围收口；I01–I06 也完成并部署。B03 的真实来源绑定/单件 DB 保存、B04 知识隔离/问答、B05 菜单角色、B07 材料读取/安全负例、B08 计划恢复、B09 双终态原生核验都有代表性证据。详细范围见[验证](testing.md)。

此状态不等于公司 VERTICAL-001、本机 check-1003、历史 strict 全场景或示例全部需求均通过；本轮未重新发布 npm，没有同质量成本收益证明。API writer 仍显式 pilot，默认并发保持 3；应用业务助手不纳入外部 MCP 产品范围。独立限制统一见[遗留](../backlog.md)。
