# P3 网络恢复后的实际运行验证

2026-09-14。阶段状态只在[开发计划第4节](../ontology-development-plan.md#milestone-progress)维护。本记录是技术证据，不替代最终业务签认。

## 审批详情 API

VPN恢复后，真实testLogin、MCP validate/diff/stage/commit/read恢复。审批详情API `77d4ab11d98e`已保存、独立回读并发布到TestOnt01，仅为现有审批角色 `Rpw57xz326`增加该API权限。

第一次提交因说明超过数据库 `OPT_DESC varchar(256)`失败；Agent缩短说明后，通过第二次stage `locode-stage-mu0dxxy3-0302d2dd8e9858`提交。此问题属于生成契约与存储限制未提前对齐，不归因于VPN，也不通过扩大数据库字段绕过。

07:14共享Gateway静态校验已补齐 `meta.optDesc` 256字符限制：超限明确报错，不截断内容。边界回归覆盖256/257中文字符和Unicode字符计数；页面/DDE共32项、MCP工件60项通过，Schema类型检查和构建通过。

真实执行图先校验会话UserB、单据pending及禁止自审，再读取节点（review/N）与流程实例，核实流程编码、单据ID、发起人及活动状态，最后返回detail/lines。它是审批前的只读辅助，不能表述为申请人“查询本人申请”的实现。06:42已由Agent修正modelBasis并提交，独立比较确认nodes、edges、params及后台执行图全文不变，模型来源/评审标识保持一致，随后重新发布。证据：`p3-detail-basis-published.json`。

运行 `node document/model-design/scripts/ontology-purpose-review-detail-acceptance.mjs`，7项全部通过：

- UserB可读取真实活动任务的单据、领用用途和对应明细。
- 申请人和无权限用户均被403拒绝。
- 不匹配单据、缺失任务参数均被701拒绝。
- 申请人伪造userCode不能取得办理人身份，仍为403。
- 调用前后业务记录及任务状态完全一致。

使用既有已恢复的待办fixture，没有新建申请或推进审批。证据：`locode-platform-core/target/ontology-purpose-review-detail-latest.json`、`p3-review-detail-readback.json`、`p3-review-detail-published.json`。当前明细查询上限200条，尚未验证大明细量；不将该上限视为已确认业务规则。

## 查询页的事后 writer 修复

这是[首轮对照](./ontology-p3-comparison.md)结束后的修复，原先两组失败及成本记录保持不变。

Max/kimi/k3通过真实 `mcp__locode_page__delegate` 调用页面writer（`agent_7f4f588e-c223-48d3-92bc-d170d953a75c`），修改原页面 `5afe4a603eda`；trace为 `trace_4bcc6a42-315c-4792-898b-df601a9dac3a`。独立回读后台草稿确认：按钮使用children、返回绑定response、合法message/resetForm、真实Form字段重置。没有以父级手写页面替代此次委派。

将该实际草稿交给平台ScenarioRuntimeView，以真实UserA及已发布查询API执行，9项通过：无自动查询、按钮文字可见、空日期不请求、倒置日期不请求、返回数据实际呈现、有效查询仅一次请求、通过状态保留“未出库”含义、重置清空日期、重置清空行。实际返回4条本人记录。

另注入一次受控HTTP500验证失败提示和loading结束；解除注入后再次调用真实后台，恢复显示4行。失败样本是测试注入，不冒称真实后台故障。证据：`p3-query-repair-readback.json`、`p3-repair-repaired-interaction.json`、`p3-repaired-error.json`。

## 后续

已有页面writer开始生成审批办理页草稿，尚未取得实际办理UI通过证据。继续核对平台任务参数、页面绑定、流程新版本与新实例，再验证通过/驳回及查询回写。不得把详情接口通过当成完整UI闭环完成。

审批页首轮trace `trace_fb4807ae-debe-421f-9bda-65402a393564`耗时18分27秒，在委派缺失work_order.primaryKey时结束（含一次定向重试），writer未执行；不能算成页面生成成功。已核对单据主键requestId、明细主键lineId，以及平台task-page-link.ts的nodeInstId标准上下文、objectKey从flowOptId映射契约。后续重试遇到开发页重新载入并回到登录状态，未取得新工件证据；恢复真实登录后，以完整需求和这些已核实契约启动新的Max生成。失败与环境恢复成本保留。

第二轮trace `trace_41c2da1d-50a4-4439-a8a1-270962955463`先生成了完整合法工单，但双对象、approve/reject、生命周期、关系和办理权限的真实投影共9461字符，超过旧8000上限而未启动writer；缩减重试再次漏主键，结束失败。共同委派入口现将模型上下文上限调整为16000，保留完整语义和超限拒绝，不丢弃规则。MCP/技能两通道验证超过旧上限的完整规则可交付且更大载荷仍拒绝，相关64项通过，bridge构建通过。重新使用Agent原始完整工单（页面ID `8828ec67f847`）继续；这是显式工单指导的修复，不算首次自主成功。
