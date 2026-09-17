# 联合验收输入与记录模板

本目录对应[联合验收方案](../process/ontology-m1-m6-joint-acceptance.md)的 DEV-01。它提供测试数据、建模输入和记录模板，不是已部署应用或已通过的业务验收报告。

## 1. 文件与使用顺序

| 文件 | 用途 |
| --- | --- |
| [scenario.fixture.json](./scenario.fixture.json) | 两条主业务旅程、8 张合成单据、明细、精确金额、统计快照和非法输入样本 |
| [oil-outbound-source.json](./oil-outbound-source.json) | 用户确认的油料最小切片范围、原始 DOCX 与段落 hash；不是生成工件或业务签认结果 |
| [oil-outbound-candidate.ontology.json](./oil-outbound-candidate.ontology.json) | 两对象离线候选，符合现有 canonical Schema；对象/属性/关系均 inferred，无虚构 API 绑定，不代表已保存或发布 |
| [modeling-inputs.md](./modeling-inputs.md) | 普通业务、已有数据分析的建模输入/输出模板及需求映射 |
| [run-manifest.template.json](./run-manifest.template.json) | 实际运行的代码、账号、作用域、工件版本和清理清单 |
| [case-results.template.json](./case-results.template.json) | 32 个技术用例及 4 个外部待办的初始记录，全部 pending |

1. 从[本体专用环境文档](../process/test-ontplogy-case.md)执行离线 fixture 校验，获取文件内容 SHA-256；通用服务启动与数据库配置仍见平台测试环境。
2. 将运行清单和用例模板复制到本地受控证据目录；分配 runId，登记代码版本和 fixtureSha256。不要直接把模板改成某一次运行结果。
3. 实际准备身份和隔离资源后填入真实 ID。四个角色必须使用不同账号；D 的管理权限不构成业务办理权限。跨应用、跨租户、无本体资源也必须登记。
4. 将合成 ID 映射为本轮真实业务主键，保留映射。fixture 中的 flowOptId=null 表示尚未生成真实实例，不表示已完成的生产记录没有流程。
5. 按用例记录实际状态、请求和执行标识、证据路径及清理结果；case-results 文件是用例记录，manifest 的 cases 可填写对应 caseId/记录路径索引。

英文状态对应：pending=待执行、blocked=阻塞、failed=失败、passed=通过、not-applicable=不适用。not-prepared 是运行清单准备状态，不是用例结果。模板中的 null 和 verified=false 不能满足真实联调前置条件。

fixture 的 business 是初始草稿数据；journeys 是预期事件序列。analytics 是另一份固定的结果快照，不能先导入终态数据再声称完成了真实审批。negativeInputs 是待提交给实际平台的负例，不由离线校验器执行，因此离线校验通过不证明平台已拒绝它们。

隐藏字段采用公开的合成 marker，便于断言泄露；它不是密码或真实用户信息。真实用例只断言该 marker 未出现在不允许的输出中，不把整个 fixture 直接发送给 Agent 后再测隐藏。

## 2. 资源清单的准备门禁

- D/A/B/U 的真实 userCode 全部非空且不同；分别实测登录、模型访问和业务范围，成功后才把 verified 置为 true。不能只凭角色名认定权限已生效。
- 主应用/模块、另一应用、另一租户应用、无本体模块都存在并可追溯到本轮；不得把已有商务厅资源拿来作破坏性负例。
- artifacts 登记表、API、页面、流程的真实 ID、来源、版本/hash、发布状态与所属 runId。未创建的工件保留待准备。
- evidenceDirectory 和 cleanup.ownedResourceIds 就绪；测试结束前清理状态不能自动变为成功。

用户已在[本体专用环境](../process/test-ontplogy-case.md)提供 UserD/A/B/U/M/O、两个租户及三个应用；模板保持可复用，不将 username 自动填为 userCode。尚未查询、创建或授权这些真实资源，也未验证登录、角色和模块；准备实际运行清单时需逐项核对。离线输入准备完成后可推进 DEV-02 的契约和实现；真实联合验收依然受上述门禁约束。

## 3. fixture 校验范围

校验器独立计算明细小计、单据合计、合法事件序列和 Asia/Shanghai 日汇总，并对照手写预期；金额使用 BigInt 分值，避免浮点舍入。跨日边界固定在 UTC 15:59:59/16:00:00。通过单据金额合计为 35.50，空提交时间的 approved 单据 stat-null 单列异常，不进入合计。

十项离线回归包含错误金额、孤立明细、重复主键、小数数量、浮点金额、重复终态动作、关联翻倍、错误日期分桶和遗漏异常证据。它们保护验收输入的一致性，不替代后端金额、授权、流程、事务与审计测试。

需求及场景变化时同步更新方案、fixture、模型输入与预期，重新生成 hash；用例模板与方案编号变化须同步核对。历史运行继续引用旧 hash，不覆盖旧证据。
