# ontology 遗留工作

更新日期：2026-10-24。历史来源基线 b9177d40d；共享 TypeScript 正文校验、按需工件核对、属性修复与 workspace 缓存复用已收编到当前诊断、评审和测试合同。只表示列出的范围；已完成/退役/门禁未触发项不复活为开放任务。

ONT-06 新建本体归属回执已修复，74 项后端回归及 TestDB 创建、保存重开验收完成，详见[修复与验收记录](../frontend/process/ai-file-problems-design.md#91-本体创建归属回执)。

## ONT-01 · 模型交互专题

- 类型/状态：待交付。
- 目标/当前事实：用户基本接受模型，界面与预期仍有差距；限定P1-P3结束。
- 未完成原因/重开条件：取得真实操作反馈改ModelGraph/SemanticDetails。
- 下一步/代码入口：取得真实操作反馈改ModelGraph/SemanticDetails。
- 验收标准：同ER风格、对象关系动作状态层次可理解、图表单JSON一致。
- 来源/恢复：Git b9177d40d的document/model-design/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/model-design/process/ontology-phase-one-summary.md`。

## ONT-02 · 发布与impact Agent入口

- 类型/状态：待交付。
- 目标/当前事实：REST发布/impact实现，编辑器发布接入；MCP发布/impact入口尚未接。
- 未完成原因/重开条件：设计MCP作用域评审回执、编辑器Agent按需impact。
- 下一步/代码入口：设计MCP作用域评审回执、编辑器Agent按需impact。
- 验收标准：精确版本发布与拒绝、双向依赖stale/broken；专用代理只在显式pilot且有收益时考虑。
- 来源/恢复：Git b9177d40d的document/model-design/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/model-design/Description/ontology-enhancement-proposal.md §§4.3,4.4；ontology-storage-design.md §§3,4`。

## ONT-03 · 门户/大明细/历史详情

- 类型/状态：待验收。
- 目标/当前事实：试点无首页，读取上限200、pending守卫拒绝历史重开；小样本通过不扩大。
- 未完成原因/重开条件：业务纳入范围后复用现有页面/API，201行及待办点击。
- 下一步/代码入口：业务纳入范围后复用现有页面/API，201行及待办点击。
- 验收标准：导航参数正确、分页不漏明细、历史只读权限；不另建本体待办中心。
- 来源/恢复：Git b9177d40d的document/model-design/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/model-design/acceptance/ontology-delivery-review.md DELIVERY01-03`。

## ONT-04 · 生成净收益

- 类型/状态：待验收。
- 目标/当前事实：有无模型首轮均失败，指导修复成功另记；建模成本不完整。
- 未完成原因/重开条件：下一真实需求冻结模型提示技能并记确认至交付成本。
- 下一步/代码入口：下一真实需求冻结模型提示技能并记确认至交付成本。
- 验收标准：失败等待重试建模修改成本全计，不预设收益比例。
- 来源/恢复：Git b9177d40d的document/model-design/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/model-design/acceptance/ontology-p3-comparison.md；ontology-phase-one-summary.md`。

## ONT-05 · 独立运行时

- 类型/状态：暂缓研究。
- 目标/当前事实：暂缓非取消；独立preview/旧M5框架已删。
- 未完成原因/重开条件：用户明确真实调用后通过DDE/流程设计最小复用。
- 下一步/代码入口：用户明确真实调用后通过DDE/流程设计最小复用。
- 验收标准：对象动作授权幂等事务审计有独立证据，不恢复无消费者框架。
- 来源/恢复：Git b9177d40d的document/model-design/process；当前合同/测试见README。历史失败分母保留，终态业务及未知回执先回读不重放。
- 精确来源：基线 `b9177d40d` 的 `document/model-design/Description/ontology-enhancement-proposal.md §5（用户2026-09-13暂缓）`。
