# 页面遗留工作

所属领域：page。唯一遗留入口。更新日期与代码核验：2026-10-14。

## PAGE-01 审批样例真实业务数据源

类型/状态：待交付，等待真实表/字段和业务授权映射。目标：非空白证73接口查询真实业务数据。当前2026-07-07回执为73页+73API+80菜单已写入、292结构/sandbox测试通过；接口均start→script→end，返回demo-*示例，当时ER仅5张BLANK_CERT表。

未完成原因：非空白证真实业务表元数据未提供。前置：明确原应用/租户/当前工件身份，获得字段、权限、数据库绑定、真实数据测试范围。不得用后来其它应用或ShenBi批次关闭此分母。

下一步：依据 [原工件ID与路由](examples/approval-sample.md)只读回读现状，核对用户原需求，再改对应Gateway为真实query/sqlQuery；先校验字段/角色/数据范围，再执行已授权的业务验证。未知写入回执禁止重放，避免重复创建73件。

验收：73非空白证接口逐项有真实表/字段映射、正确权限和过滤/分页，页面展示真实查询结果；12空白证按原决定跳过。验收记录包含原应用身份、工件ID、场景与数据条件，结构/sandbox和现场业务分别记录。

来源：旧frontpage/process/approval-system/approval-system-implementation-checklist.md，2026-07-07回执；工件摘要已收编examples，可从Git恢复源需求说明。

## PAGE-02 ActionChain代码视图候选

类型/状态：暂缓研究。当前ActionContract、delay/tryCatch/setFormField/openUrl与嵌套块流已在代码存在，不能转成未交付任务；JSON↔DSL双向转换在当前logic-flow尚无独立编译/反编译协议。

未完成原因：原计划只提出候选路线，尚未批准具体DSL语法与支持动作分母。重开：需要代码视图并明确只读预览或双向编辑、复杂脚本与动态表达式处理。下一步先定义ActionContract驱动最小语法，选择少量动作验证roundtrip/嵌套链，保留不能表示的原JSON，禁止无损性不明时覆盖正文。

验收：支持分母明确，JSON→代码→JSON保持字段/顺序/表达式/子链，解析失败定位且不丢原工作副本，保存/dirty/撤销继续同正文。入口：logic-flow/LogicFlowPanel、schema/contracts/action-contracts、engine/runtime/action-executor。

来源：旧frontpage/process/action-logic/action-logic-implementation_plan.md；parallel/sequence改名只是旧提案，不据此改变batch现行顺序语义。
