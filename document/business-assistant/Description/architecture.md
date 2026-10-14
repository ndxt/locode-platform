# 应用业务助手架构

所属领域：business-assistant。状态：当前实现；运行期本体/动态SQL暂缓。更新/代码核验：2026-10-14，基线 `b9177d40d`。真源：[AgentBubble](../../../locode-www/apps/applications/src/runtime/agent/AgentBubble.tsx)、[Node](../../../locode-www/vendor/claude-lib/apps/web-api/src)、[Java会话](../../../locode-platform-core/src/main/java/net/locode/platform/im)。

## 职责与运行链路

页面和助手消费同一套已发布业务能力。浏览器展示会话、参数、候选、导航与图表；Node理解意图/按需发现/核契约/编排工具；Java使用当前登录主体鉴权、数据范围、DDE事务、流程与日志。业务逻辑仍在正式API/页面/流程，助手不取得开发权限或生成临时完整业务系统。

当前应用有权API来自`/dde/meta/mcp-tools`及详情；发布页面来自`/page/meta/entries`及详情；菜单来源按授权筛选，本人待办按真实用户/活动任务与实际流程版本PageBinding读取。这三类导航保留独立资格。

| 对象 | 当前规则 |
| --- | --- |
| 助手入口 | 当前业务页面/菜单的既有入口授权，未配置optAgent应用使用默认动态发现 |
| API目录与执行 | 当前用户/应用有权已发布API，变化动态生效；正式`/dde/run`授权和业务规则 |
| 菜单 | 当前用户有权菜单与真实路由 |
| 发布页面 | 登录后当前应用全部有效发布页面，不按菜单可见性/本人待办过滤；草稿/回收/他应用排除 |
| 页面定义 | 原definition匿名读取不因助手改收紧；业务数据仍由各API鉴权 |
| 本人任务 | 原本人活动任务/流程版本与绑定参数；页面可打开不开放他人办理 |
| 能力缓存 | 当前浏览器内存按租户/应用/用户/登录代次隔离；不是授权表或Node静态目录 |

当前应用目录不是全平台扫描，不用逐ID探测补缺页。Node重读真实正式契约，不信任客户端定义/执行URL/权限结论，变化/失败区别于空目录。检索按业务意图和按需摘要，不固定工具名单或“前三项就是全部能力”；续轮保留业务目标/已知值，切换意图须明确。

## 页面参数与元数据

PageDefine/PageDraft分别保存PAGE_DEFINITION和DATA_STRUCTURE；params默认值随结构、paramsSchema随定义，发布/归档/运行合并。用途description/aliases为可选Schema字段，已有modelComment可供用途读取，不新增页面EXT_PROPS列。ContextValueSchema的kind/required/enum/properties/items投影为调用JSONSchema，不回写第二份目录合同。

宿主输入→初始化ActionChain→页面state→组件props是参数预填链，用户编辑仍走现有事件/表单。入参只初始化一次，不由助手直接改控件或因字典异步/重渲染覆盖。编辑/详情以实际记录为准，切换记录保留原未保存处理。JSON/mobile/React分别验证；React source修改也保持params/paramsSchema。

API元数据来自extProps.params/requestBody/responses/x-agent.execution.effect；Swagger文档与正式合同分开。生成器按真实图/资源/确认需求补类型、单位、字典编码、必填、输出和副作用，不试执行写操作猜合同。局改保持自定义extProps、异常/日志与事务设置。

## 会话与事项

私人会话复用f_im_message的agent-session/agent-part，Java按当前用户/租户/应用与版本控制；Node协调状态与租约。临时卡片不成为群消息，一项独立业务使用一会话，同一会话只有一份待提交formDraft。P5汇总既有会话，不另建执行账本或后台自主并行运行。

历史总会话额度已删除；有界摘要默认20条、更新时间+会话ID降序游标，列表不加载消息/表单业务值，选中才读内容。筛选仅当前已加载页，空筛选页仍保留下一游标。用户关闭窗口/新会话不删除历史，也没有新增结束/归档状态。

## 暂缓及退役边界

旧apps/im及5180门户/独立助手已退役，不恢复；现applications IM与编辑器项目组员保持共享消息能力。开发MCP、浏览器开发Runtime、Node业务Runtime是不同产品链，Bubble不要求外部MCP提供业务工具。

P4运行期动态SQL暂缓，SQL生成留IDE；运行期本体接入暂缓，开发期可用本体辅助生成。未来语义增强需已发布可见版本、动作与当轮有权API交集和真实收益，不新建对象ORM/独立本体执行器或动作登记账本。无本体基础办理仍可用。
