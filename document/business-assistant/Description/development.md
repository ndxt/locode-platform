# 业务助手开发入口

所属领域：business-assistant。更新/代码核验：2026-10-14，基线 `b9177d40d`。状态：当前维护方法。

浏览器入口`apps/applications/src/runtime/agent`：AgentBubble负责会话/事项，AgentFormPanel处理契约输入，capability-store负责身份隔离缓存，导航/回执/图表组件按协议渲染。共享schema提供表单协议；页面参数执行/Flux初始化归页面领域，不把业务状态写进助手控件。

Node入口`vendor/claude-lib/apps/web-api/src`：runtimeAgent编排，runtimeScope核当前身份/应用/策略，runtimeBusinessTools按需工具，runtime forms/selection/analysis处理准备、handle与参数，不维护静态业务名单。Java入口`im`会话Manager/DAO/Controller；真实API目录和执行在DDE，页面目录/发布在page，本人待办/绑定在workflow。

修改先核正式目录、当前发布/权限与参数合同，再定位候选召回/续轮上下文/UI绑定/正式执行哪个环节不足；无权、没发布、未命中和参数不完整不能混为“没有权限”。类型/用途/字典编码/输出/副作用缺口由业务工件补，不硬编码试点API或应用进平台。

局部元数据更新先完整回读、validate/diff，保持异常/日志/事务、自定义extProps及人工内容，保存后独立回读，发布差异单独核。模板/Skills规则通过既有生成器与校验回归验证；描述完整不自动证明预填控件、异步字典和提交值正确。

定向前端agent tests、web-api runtime/form/selection/scope/analysis tests、Java会话与MCP元数据测试先行。真实模型/写业务/发布按当前明确授权和隔离目标验证；本轮文档清理仅迁夹具，不重放历史流程。现有两组Java夹具归core/src/test/resources/business-assistant；`PilotToolContractTest`和`PilotStatisticsIntegrationTest`经classpath读取，后者用隔离H2运行正式SQL算子，不依赖document。

改配置/重启按[运维](../../operations/README.md)及根AGENTS。部署策略、普通浏览器登录与PAT身份分别核验，后台重启出现登录页先刷新恢复token。Redis/JDBC偶发延迟见[唯一遗留](../backlog.md)，鉴权故障不能降级放行。
