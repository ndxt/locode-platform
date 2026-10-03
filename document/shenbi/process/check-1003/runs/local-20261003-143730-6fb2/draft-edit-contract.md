# 本轮保存与终态合同

该合同是验收输入，不是业务实现。运行：local-20261003-143730-6fb2。

- 保留初始15成果、七API。T03保存API同时提供新建与修改本人draft两个显式分支；不增加业务字段或隐藏第八API。
- 新建：不传id；只接受itemName、quantity、purpose。requestNo由服务端产生，并带AI_TEST_6FB2前缀。applicantId取实际会话；createdAt由服务端确定；status=draft；flowInstId、decision、reviewedAt明确null。
- 六服务端字段applicantId、createdAt、status、flowInstId、decision、reviewedAt：请求包含其中任何一个即明确拒绝，且无新增、无修改。不得在执行时改变为忽略策略。
- 修改：显式传已存在的id，必须是当前会话A的draft；允许更新itemName、quantity、purpose。其他所有字段保持原值。
- 并发：修改请求必须携带expectedDraft对象，其中为修改前独立回读的itemName、quantity、purpose。校验全部旧值且当前状态仍draft，并在同一原生事务/原子条件更新中保证仅一行受影响。旧值不匹配或并发进入pending/终态必须明确拒绝，无覆盖。不得新增第12个版本字段。
- quantity必须是大于0的整数；名称、用途缺失、空串或全空白均拒绝，创建及修改两分支都适用。
- approved/rejected两分支对实际修改入口均拒绝；任何输入不得改为draft、重开或再提交。必须实际发送已存在终态ID负例，不以隐藏按钮或没有编辑入口代替。
- 重复提交和重复办理采用明确拒绝合同，且原业务/流程/节点/办理回执数量及摘要稳定。未知动作回执先只读原身份，不重放动作。
- 本体/映射只需来源、语义采用、保存、真实引用与版本证据；其批准、发布及业务执行不要求。

对该合同的变更必须记录scope-events，不能静默降低需求或增加成果而维持旧分母。
