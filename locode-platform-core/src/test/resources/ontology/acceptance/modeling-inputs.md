# 两类建模输入与交付模板

> 隔离技术规则，关联 [REQ-01～11](../../../../../../document/ontology/Description/evaluation.md)。字段为设计建议；不是 canonical ontology JSON，不直接提交到发布接口。

## 1. 普通业务：先语义，后物理实现

**输入**：需求 REQ-01～10、四个独立角色、申请通过/驳回旅程、无既有物理表的起点。不以来源缺失阻止语义草稿保存；实现绑定之前不开放执行。

| 模型项 | 语义设计输入 | 覆盖需求 |
| --- | --- | --- |
| ApplicationRequest | id、applicantId、title、amount、state、version、flowOptId、submittedAt、hiddenMarker；身份为单据主键，不以流程实例 ID 代替 | REQ-01/02/09 |
| RequestLine | id、requestId、item、quantity、unitPrice、subtotal；金额两位小数，数量为正整数 | REQ-01/02 |
| requestLines | ApplicationRequest→RequestLine，1:N；草稿允许零条，提交要求至少一条；明细必须归属存在的单据 | REQ-01 |
| save/query | 草稿保存权威核算金额；query 只读，定义可见性与实例权限独立 | REQ-02/04～06 |
| submit | 本人草稿、至少一条明细；draft→pending，只启动一次流程 | REQ-03/07 |
| approve/reject | 仅当前受派审批人，pending→approved/rejected；两个终态均不重开 | REQ-03/04 |
| 权限与审计 | 角色和已有资源权限取交集；preview 不写；确认绑定用户/版本/参数，执行结果可追溯 | REQ-05～07/09 |
| 生成与可选性 | 模型版本→工件草稿→人工改动→发布依赖；无本体路径不附加本体门禁 | REQ-08/10 |

**交付模板**：需求 ID、对象/关系/动作 ID、语义说明、身份/基数依据、候选状态、待确认问题、评审定义 hash、确认人/意见、后续来源/工件绑定、用例 ID。无物理实现时来源填“待绑定”，不填虚构 tableId/API ID。

先保存语义基线，再产生表结构设计和 API/流程实现建议。语义评审与“可执行”分开记录；fixture 中角色别名不能直接当作平台 roleCode。

## 2. 数据中台：已有结构及数据→模型→只读服务

**输入**：REQ-11、fixture.analytics 固定数据快照，以及下表所描述的已有逻辑结构。实际运行前须映射为隔离环境的真实表/列 ID；逻辑名不代表现在已有物理表。

| 逻辑来源 | 必需结构 | 约束和使用方式 |
| --- | --- | --- |
| requests | id 字符主键、applicantId、state、submittedAt 可空时间、amount decimal(18,2)、version | 以申请为统计粒度；金额来自权威请求记录；固定快照内 id 唯一 |
| request_lines | id 字符主键、requestId 外键、quantity 整数、unitPrice/subtotal decimal(18,2) | 用于核查金额和关系；不得 join 后按明细重复累计整单金额 |

**口径模板及本例取值**：

| 项目 | 本例 |
| --- | --- |
| 指标/问题 | 按提交日查看当前已通过申请金额 |
| 粒度/去重键 | 一张申请单 / request.id |
| 维度/时间 | submittedAt 按 Asia/Shanghai 日界；不是审批日 |
| 度量/单位 | SUM(request.amount)，人民币元，精度两位 |
| 状态/范围 | 固定授权快照内 state=approved；不是历史某天的审批状态回放 |
| 空值 | approved 且 submittedAt 为空单列异常，不参与日汇总 |
| 关联基数 | request:line=1:N；附明细时不改变申请粒度 |
| 可加性 | 不重叠申请集合内可求和，不允许 join 复制后重复累计 |
| 刷新 | 本例只读按需查询；快照时间见 fixture，不新增调度器 |
| 对账 | 2026-09-10 为 25.50，2026-09-11 为 10.00，总计 35.50，异常 stat-null |
| 来源/血缘 | 实际执行时登记表/列 ID 和 hash；只证明已保存的来源绑定 |

**输出**：统计语义基线、登记只读实现引用、统计页面或服务草稿、来源/字段映射、对账报告及假设清单。沿用已有表，不重新建源表；未登记或读写能力不明的实现不充当只读 Function。

## 3. 证据映射

普通业务对应 E2E-01～11，数据路径对应 DATA-01，角色和数据保护对应 SEC-01～03，模型收益对应 CTX-01/03。每个交付记录具体模型修订/hash、来源 hash、用例结果位置。隔离案例可以验证机制，但不替代商务厅对象身份、DJ_ID 基数、真实角色和业务签认。
