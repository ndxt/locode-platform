# 审批生成与真实执行证据（2026-09-11）

本轮验证的是本体约束驱动的通用审批 DDE 生成能力。油料出库只是测试输入；通用生成器另以报销模型验证不依赖油料对象、字段或表名。

## 生成契约

`ontologyApprovalDraft.ts` 复用条件状态转换生成器，输出完整 Gateway 图：固定审核人检查、读取持久化对象、禁止自审、核对节点/流程/业务主键/申请人、调用现有 submitFlow、回读匹配终态、条件回写和重复/失败恢复。只支持单审核人、单一源状态、终态审核及状态效果，额外效果和非终态转换拒绝生成。

工作流办理权限继续由原工作流服务检查。生成器从当前会话取办理人，不透传请求中的 userCode、审批结果、委托或 optParams。对象和流程查询由既有组件执行，SQL 使用元数据绑定和参数化值，affectedRows 必须等于1，错误策略为 rollbackOnError。

首次和恢复回写均以主键、原状态、读取时的申请人作为条件。申请人并发变更会拒绝回写；重试时还会重新核对流程发起人。申请人必须绑定独立且合法的物理列，不能与主键或状态列重叠。此约束不将两个资源变为原子事务，流程已完成而业务回写冲突时仍需核查。

平台同意正常结束为 `C`，reject=end 通过 stopInstance 结束为 `F`。恢复必须同时匹配节点C、审批标签agree/reject、审核人、业务主键、流程与节点标识；仅流程F不能证明已驳回。首次真实测试识别了此差异，生成器和fixture已经修正。

生成工具 `mcp__locode_ontology__approval_draft` 使用服务端已评审设计及显式选择的accepted候选，复用前后修订核对；双端工具和设计模式已接入。返回草稿与评审证据，仍为 runnable=false，不自动发布/执行。核对真实工作流是否符合单审核人、禁止去重、拒绝结束约定仍是发布前要求。

## 平台实际产物与执行

- TestOnt01 / 通用模块 `ijMR5mihToOJWwyoEmzkPA`。
- `ontOilSubmitV1` 已发布，授予申请人角色 `Rt1nu6k7tu`。
- `ontOilApproveV1`、`ontOilRejectV1` 已发布，授予审核人角色 `Rpw57xz326`。
- `ontOilReviewV1` v1 已发布，绑定已有 `ontOilRequestPageV1` 只读模型模板；模板已发布，节点 mode=view。它仅解决既有工件引用，不具备记录数据加载或页面办理交互，不计 M6 完成。
- UserA 保存→提交，UserB 同意/驳回→业务表回读，两个路径均通过；相同审核重复调用返回同一结果；UserA 审核被403拒绝；UserB 携带另一单据的节点被701拒绝。
- 首次驳回时流程F已提交、业务仍pending的实际实例，修正后重试成功补写为rejected。此为一项真实恢复证据，不代表全部跨资源故障/并发矩阵通过。
- UserD用于应用工件维护，codefan只用于数据库回读审计；没有扩大UserD租户权限。测试实例与记录保留供复核，服务保持运行。

证据：[草稿回读](./oil-outbound-approval-sync.json)、[发布及测试角色授权](./oil-outbound-approval-provision.json)、[真实HTTP闭环](./oil-outbound-approval-http.json)、[真实恢复](./oil-outbound-approval-recovery.json)。运行历史报告保存在 core/target/ontology-generation/oil-outbound/，不含登录口令或token。

## 验证范围

真实 DDE 引擎与 H2 10/10：同意/重复、驳回、禁止自审/错单据/错节点、响应丢失、SQL后失败回滚、并发业务状态变化、首次及恢复期间申请人变化、不同结论恢复拒绝、工作流办理人拒绝。工作流服务在该组使用替身；HTTP组另外验证实际工作流。申请人条件补强后已重新发布两个API并重跑HTTP闭环；历史恢复报告保留原始时间，不冒充新增故障注入。

Node本体/转换/审批三组29/29，MCP构建和bridge类型检查通过，内嵌装配/调用3/3。当前TestOnt01生成脚本把用户已确认测试规则投影为候选生成视图，不自动改写已存本体或签发设计回执。本轮真实HTTP直接运行生成DDE，不是本体Action Execute网关，也不是LLM自动完成评审/生成/发布的端到端证明。

M5对象门面、实例预检/execute、统一幂等和审计仍待研发；查询数据范围、正式本体动作与工件绑定、真实Agent对照及页面体验继续按开发计划第4节推进。
