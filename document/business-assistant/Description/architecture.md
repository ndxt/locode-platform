# 应用业务助手架构

2026-11-20 对照 `830b8d5dd` 核对运行入口、会话归属、正式页面导航与宿主分工。2026-11-23 更新应用运行模型目录、普通问答的本机保存与跨设备办理边界。能力的分层实证及后续决策见[验证记录](testing.md)和[建设方案](../process/capability-plan.md)。

## 职责与运行链路

页面和助手消费同一套已发布业务能力。浏览器展示会话、参数、候选、导航与图表；Node理解意图/按需发现/核契约/编排工具；Java使用当前登录主体鉴权、数据范围、DDE事务、流程与日志。业务逻辑仍在正式API/页面/流程，助手不取得开发权限或生成临时完整业务系统。

业务助手既可从页内气泡使用，也可接入 `framework-assistant` 助手工作区。两种入口共用 Node 从 `appSetUp.optAgent` 读取的业务助手运行策略。当前工作区使用一个 `AgentBubble` 提供会话列表与对话，API 补参通过宿主显示在右侧业务页签。工作区与使用 `default` Profile 的页内气泡共享本人在同应用的会话。[框架试用版](../../application/Description/access-and-runtime.md#业务助手框架试用版)

用户可以在发送键前查看当前模型，新会话和原会话的下一次发送均采用所显示的选择。浏览器在应用允许的目录中依次核对本人偏好、组件默认值（`modelSelection`）及助手 Profile 的默认值，均无匹配时使用该目录的默认模型。本人偏好按后端环境、账号、目标租户、应用和 Profile 保存。[本地偏好](../../platform/Description/application-runtime-storage.md#浏览器偏好与页签恢复)

运行端通过 `GET /api/agent/runtime/model/options?applicationId=…` 读取当前应用实际可用的模型。服务端用登录身份和目标应用解析业务调用的提供方及模型，只向浏览器返回可选名称和默认值。IDE 页面设计器为 AgentBubble 配置默认模型时也按当前项目读取同一份目录。目录加载失败可在输入区重试，旧会话或本地偏好中的失效模型不会作为当前选择显示。[运行接口](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeAgent.ts) · [应用模型选择](../../../locode-www/apps/applications/src/runtime/agent/useAgentComposerModel.tsx)

租户管理员在目标应用所属租户的「租户信息 → 模型设置」选择供应商，勾选模型并保存。业务气泡列出当前生效的默认供应商所保存的模型。改用另一供应商时，先在租户设置中将其设为默认。已打开的业务工作区刷新页面后，在发送键旁的模型框中选择；只新建会话不会重新加载下拉列表。[模型选择器](../../../locode-www/apps/applications/src/runtime/agent/useAgentComposerModel.tsx)

当前应用有权API来自`/dde/meta/mcp-tools`及详情；发布页面来自`/page/meta/entries`及详情；菜单来源按授权筛选，本人待办按真实用户/活动任务与实际流程版本PageBinding读取。这三类导航保留独立资格。

| 对象 | 当前规则 |
| --- | --- |
| 助手入口 | Node 读取目标应用的服务端 `topUnit` 与助手策略。应用启用助手，且当前用户有可用 API、授权业务菜单页或本人活动待办时可进入；未配置 `appSetUp.optAgent` 时使用默认策略。[准入实现](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeScope.ts) |
| API目录与执行 | 当前用户/应用有权已发布API，变化动态生效；正式`/dde/run`授权和业务规则 |
| 菜单 | 当前用户有权菜单与真实路由 |
| 发布页面 | 登录后当前应用全部有效发布页面，不按菜单可见性/本人待办过滤；草稿/回收/他应用排除 |
| 页面定义 | 原definition匿名读取不因助手改收紧；业务数据仍由各API鉴权 |
| 本人任务 | 原本人活动任务/流程版本与绑定参数；页面可打开不开放他人办理 |
| 能力缓存 | 浏览器按目标应用所属租户、应用、用户、登录代次隔离目录。首次使用时读取，API、发布页、授权菜单摘要及 API／页面关键词结果可复用 15 分钟，本人待办候选独立复用 60 秒。开页和业务执行另行核验。[来源与刷新时机](execution-flow.md#目录从哪里来何时更新) |

当前应用目录不是全平台扫描，不用逐ID探测补缺页。Node重读真实正式契约，不信任客户端定义/执行URL/权限结论，变化/失败区别于空目录。检索按业务意图和按需摘要，不固定工具名单或“前三项就是全部能力”；续轮保留业务目标/已知值，切换意图须明确。

## 页面参数与元数据

正式页面详情中的 `paramsSchema` 取自页面定义，`params` 默认值取自数据结构。应用作者可声明用途、别名和入参约束；固定选项可用 `enumFromState` 指向本页状态的静态默认数组。Java 投影字符串或数值编码、标签和别名，Node 核验后生成导航入参契约。动态对象通过已有的授权查询选择。[Java 页面元数据](../../../locode-platform-core/src/main/java/net/locode/platform/page/service/impl/PageMetaManagerImpl.java) · [Node 页面入参](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePageParameters.ts)

用户点击导航卡后，Node 重验正式定义和参数，宿主解码路由值。JSON 页作者在初始化 ActionChain 中将参数写入页面状态或表单，随后由页面自己的事件、查询及保存逻辑接管。不同渲染器及异步选项下的回显、手工编辑、提交值需按页面验证。框架中的页面缺参仍在对话导航卡内补齐。工作区捕获当前实例或等待新页签挂载，再执行已声明的只读查询。[工作区页面查询](contracts.md#工作区页面查询)[导航与回执](contracts.md#页面导航与返回) · [页内操作方案](../process/page-interaction-plan.md)

API元数据来自extProps.params/requestBody/responses/x-agent.execution.effect；Swagger文档与正式合同分开。生成器按真实图/资源/确认需求补类型、单位、字典编码、必填、输出和副作用，不试执行写操作猜合同。局改保持自定义extProps、异常/日志与事务设置。

## 会话与事项

每项独立业务可使用自己的私人会话，同一会话同时只保留一份待提交的 `formDraft`。Node 协调会话操作和租约，Java 核验所有者及修订并保存草稿和回执。用户在另一台设备以同一账号打开目标租户下的同一应用和助手 Profile，可继续已同步的 API 补参、核对状态，再确认提交。页面实例的未保存输入留在原页签，恢复会话不会触发提交。[IM 私人会话合同](../../im/Description/contracts.md#业务助手私人会话)

普通问答完成后，Node 标记本轮是否允许在本机保存。符合条件的用户与助手文字按环境、账号、目标租户、应用、Profile 和会话保存在浏览器 IndexedDB。后续提问可带入有界的近期文字。普通会话在本机显示首问摘要，其他设备显示服务端通用标题。工具输出、附件内容和报表实时数值不进入本机问答历史。打开会话时，气泡按消息 ID 合并本机文字、既有服务端历史和当前办理卡。“清除本机文字”保留服务端记录，删除服务端会话须另行确认。[浏览器隔离与清理](../../platform/Description/browser-storage-isolation.md#运行态-agentbubble业务助手) · [本机历史实现](../../../locode-www/apps/applications/src/runtime/agent/local-chat-history.ts)

历史总会话额度已删除；有界摘要默认20条、更新时间+会话ID降序游标，列表不加载消息/表单业务值，选中才读内容。筛选仅当前已加载页，空筛选页仍保留下一游标。用户关闭窗口/新会话不删除历史，也没有新增结束/归档状态。

## 暂缓及退役边界

旧apps/im及5180门户/独立助手已退役，不恢复；现applications IM与编辑器项目组员保持共享消息能力。开发MCP、浏览器开发Runtime、Node业务Runtime是不同产品链，Bubble不要求外部MCP提供业务工具。

P4运行期动态SQL暂缓，SQL生成留IDE；运行期本体接入暂缓，开发期可用本体辅助生成。未来语义增强需已发布可见版本、动作与当轮有权API交集和真实收益，不新建对象ORM/独立本体执行器或动作登记账本。无本体基础办理仍可用。
