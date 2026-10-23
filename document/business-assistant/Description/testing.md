# 业务助手验收与覆盖边界

所属领域：business-assistant。状态：独立验收范围，不能与开发助手分母合并。更新/代码核验：2026-10-14，基线 `b9177d40d`。来源：原im/process/optAgent/execution-plan.md头部/各阶段最终退出与acceptance原件。

P0/P1、P2当前有效范围B01–B08/A01–A15、P3A01–A07、P5同应用首批A01–A06已有分层证据。P2-A16是已退役旧独立IM历史，不作为当前功能或启动要求。P4动态SQL、运行期本体明确暂缓，生产容量/集群、完整移动整站和真实跨应用并行未宣称完成。

P2真实模型/正式API/发布页验证已知不重问、API/page补参、嵌套真实查询选择、条件附件绑定、历史复用及动态库存/价格、复杂21条明细降级原页面、批量部分失败、原生异步受理/正式终态、单目标组合流程与站内通知。真实账号当时只有TestOnt01，双应用切换/撤权列表有组件回归，不能称真实双应用通过。

原通知首轮流程C、业务回写pending而通知未保存；修复后沿已有恢复路径处理原申请`654855e11dd0486bab243f4e9e7506a3`到approved，站内通知`5_VNAzpiSmGLFl6HtA3JzA`保存且U。该历史记录/流程/通知保留供审计，不重新发起审批或补通知验证外部推送。临时夹具已回收与真实业务审计保留分别记录。

P3统计图表/连续问数/下钻和业务进度使用真实handle与正式返回，静态样例或仅模型声称图表不算。P5真实A/B独立切换、参数保留、仅B提交、C只读刷新/离开/Agent重启恢复及同事项版本并发通过；UI390px是控件窄屏，不是整站移动。历史总额度已取消，Java105会话、HTTP24会话20+4游标页与陈旧CAS拒绝证明当前分页/无历史上限，不代表容量。

第二项目P5r46zx8/codefan：自然请求曾漏召回已发布保存API`d69a496a`，页面`ff3dc57a`也缺入参/预填；明确索要卡片可生成但必填/字典编码不足。后续已交付按需检索、每步工具刷新、能力引用持久化与续轮保留；真实两轮GLM找到遗漏API、同formId保留原值，仅生成未提交。26API回读25补元数据/1空入参、静态26通过，模型曾遗漏规则/摘要不符/提前结束，8受影响草稿异常/日志设置已恢复；**发布差异、真正写入与预填Flux运行、第二项目完整退出仍未取得**。

P5-S01 Redis/JDBC延迟独立开放。20轮40/60请求健康抽样成功及登录坏Session mapper修复不能关闭偶发延迟根因，Oracle Socket read timed out与Redis等待不同。具体恢复见[backlog](../backlog.md)。

2026-10-13 ShenBi B15中的Bubble普通知识问答/导航/图表及有限办理只是该批代表性运行证据；不关闭本篇P5稳定性、第二项目或F08多轮/撤权/本人待办导航/PUTDELETE未新增现场覆盖。Java构建跳测、Node/前端全套与同一批定向数量有重叠，不加总成新分母。

当前复验入口：[applications agent tests](../../../locode-www/apps/applications/src/runtime/agent)、[web-api test](../../../locode-www/vendor/claude-lib/apps/web-api/test)、[core会话/工具tests](../../../locode-platform-core/src/test/java/net/locode/platform/im)、[夹具](../../../locode-platform-core/src/test/resources/business-assistant)。业务脚本中的临时身份、历史--apply与本机凭据不作为现行平台合同；原逐次日志/回执用Git`b9177d40d:document/im/process/optAgent/...`追溯。

## 通用补参与日期时间验证

Node 定向覆盖 runtime-agent、runtime-forms、server-runtime-agent、runtime-dynamic-capabilities、runtime-page-navigation：实际参数值、全部校验问题和缺项回传；当前合同驱动的枚举及日期处理；显式保存的 Profile 正常读取；仅通用默认 Profile 可自动生成。

Applications 的 AgentActionForm、AgentFormPanel 覆盖日期时间控件空值不自动填入示例、编辑保留原时区偏移、跨时区与夏令时日期处理、枚举标题不混入首个选项、保留显式标题及原始 Schema。修改后分别运行定向测试及 web-api、applications 的 TypeScript 检查。

普通登录态下的真实模型验证覆盖：从用户语义映射当前合同声明的枚举、按本轮日期解析相对日期、缺少精确时分时仅追问未知部分、续轮更新同一张卡片并保留其他值，以及尊重用户明确选择。仅生成待提交卡片，没有提交业务或修改应用工件。现场证据仅适用于所用模型和合同，不证明所有应用或模型都能正确推断；平台不得为满足场景而内置业务分类、字段特判或固定工作时段。

## 本轮文档清理验证

JDK17生产/测试编译成功，PilotToolContractTest1/1、PilotStatisticsIntegrationTest6/6通过；两夹具原字节SHA不变，以classpath加载。后者使用隔离H2和真实SQL算子，无document依赖；没有现场业务写入/会话清理、模型调用或服务重启。该7项不关闭P5-S01或第二项目/F08覆盖。
