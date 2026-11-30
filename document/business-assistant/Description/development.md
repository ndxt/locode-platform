# 业务助手开发入口

2026-11-20 复核运行入口。定位问题时，先记录目标应用、当前角色、正式页面或 API、实际请求与回执；对话描述、卡片输入、正式执行和业务记录可分别比对。

| 现象 | 优先核对的位置 |
| --- | --- |
| 当前用户能打开应用，助手却无候选 | 核对目标应用返回的租户、助手策略和当前用户权限，再看候选检索与加载；正式页面、菜单和本人待办各有来源。[范围核验](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeScope.ts) · [能力发现](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeDiscovery.ts) |
| 识别了筛选条件，点击后却没有回显或首次查询不正确 | 比较正式页面的 `paramsSchema`、`params` 和静态选项，检查导航卡是否使用稳定值、宿主解码是否正确，再查页面挂载、控件格式与实际网络请求。[Node 入参](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePageParameters.ts) · [导航卡](../../../locode-www/apps/applications/src/runtime/agent/AgentNavigationCard.tsx) · [运行页](../../../locode-www/apps/applications/src/runtime/RuntimePageView.tsx) · [页面合同](../../page/Description/contracts.md#可带参打开的页面) |
| 办理卡缺值、重复提交或回执与业务状态不符 | 核对原 `formId`、修订与派发状态，检查工具返回的校验问题、正式 API 以及实际业务记录，留存失败与未知结果。[表单准备](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeForms.ts) · [提交编排](../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeAgent.ts) · [办理合同](contracts.md#提交与回执) |
| 切换会话或右侧页签后状态异常 | 工作区拥有正式页签，AgentBubble 拥有对话和办理卡；核对应用、登录代次及会话身份，再分别检查浏览器页签生命周期、Java 私人会话修订。[框架宿主](../../../locode-www/apps/applications/src/runtime/application_pages/AgentFrameworkAssistant.tsx) · [会话持久化](../../../locode-platform-core/src/main/java/net/locode/platform/im/service/impl/ImAgentConversationManagerImpl.java) |

修改先核正式目录、当前发布/权限与参数合同，再定位候选召回/续轮上下文/UI绑定/正式执行哪个环节不足；无权、没发布、未命中和参数不完整不能混为“没有权限”。类型/用途/字典编码/输出/副作用缺口由业务工件补，不硬编码试点API或应用进平台。

局部元数据更新先完整回读、validate/diff，保持异常/日志/事务、自定义extProps及人工内容，保存后独立回读，发布差异单独核。模板/Skills规则通过既有生成器与校验回归验证；描述完整不自动证明预填控件、异步字典和提交值正确。

按改动选择前端 AgentBubble / AgentFormPanel、Node runtime/forms/selections/scope/analysis、Java 私人会话或页面元数据的定向测试。真实模型和正式业务回读另记用户角色、应用修订、请求次数和结果。历史搬迁的两组 Java 夹具由工具契约测试与统计集成测试经 classpath 读取，后者在隔离 H2 中执行正式 SQL 算子。[自动化及现场范围](testing.md) · [Java 夹具](../../../locode-platform-core/src/test/resources/business-assistant)

改配置/重启按[运维](../../operations/README.md)及根AGENTS。部署策略、普通浏览器登录与PAT身份分别核验，后台重启出现登录页先刷新恢复token。Redis/JDBC偶发延迟见[唯一遗留](../backlog.md)，鉴权故障不能降级放行。
