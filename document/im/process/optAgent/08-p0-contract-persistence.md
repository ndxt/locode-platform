# 08 P0 契约保存与真实业务复验

> 2026-09-16；分支 `codex/opt-agent`。第二批，整个 P0 仍未验收。

## 1. 先复现，再修复

按用户提醒，先用真实 `OptApiDraftDao.updateObject` 和隔离 H2 验证持久化行为：

1. 传入 `extProps = null`，原 JSON 保留，符合框架默认忽略 null 的规则。
2. 传入非空 `{"params": {...}}`，整个 EXT_PROPS 列被替换，原 responses、x-agent 消失。

实际保存入口 `synced-vfs.ts` 调用 `buildGatewayExtProps(gatewayDocument, {})`；旧文档没有携带完整扩展元数据，有参数时生成不完整的非空对象。故问题是非空 JSON 整体替换，而非 null 清空。本轮未修改 DAO 更新规则。

已修复：

- Gateway 文档增加 `extProps`，从后端草稿完整读取，画布修改和显式保存时保留。
- 参数描述数组不再被调试参数默认值对象覆盖；响应、事务策略、业务效果和未知扩展保持可往返。
- Java 离线归档编解码采用相同规则，共用跨语言 fixture 验证。
- 接口契约可通过 `.api.json` 的 `extProps` 维护；尚未新增专门的契约可视化面板。

## 2. 六个试点契约补丁

[p0-pilot-contracts.json](./p0-pilot-contracts.json) 根据认证读取的六个真实草稿准备。本节业务复验完成时状态为 **live-response-validated-not-applied**：六个接口真实成功响应已通过契约校验，当时尚未写入共享草稿或发布版本。后续已完成正式发布，当前状态为 **published-and-current-code-verified**，部署差异见 [09 契约发布与部署](./09-p0-publication-and-deployment.md)。

补齐内容：明确 body/query 参数位置、保存明细的对象数组及数量约束、完整 `{code,message,data}` 成功响应、读写效果、成功判断和查询行数上限。四个写接口保守声明不自动重试；审批详情虽使用 POST，显式声明 `effect=read`。

该文件内的 admission 只是声明，尚不构成服务端执行拦截。完成 Node 身份、确认及结果查证之前，不能据此开放助手写入口。执行定义和原 extProps 的 SHA-256 用于应用前核对，不等同于平台已实现完整版本控制。

离线生成命令（输入是本机认证读取的草稿快照，不包含账号凭据）：

```powershell
node document/im/process/optAgent/scripts/p0-build-pilot-contracts.mjs locode-platform-core/target/opt-agent-p0-contract-drafts.json
```

## 3. 验证结果

- Gateway 完整包回归：26 个测试文件、198 项通过。
- Gateway `tsc --noEmit`：通过。
- 后端 8 个相关测试类：39 项通过，包括首批授权/Schema 回归、真实 DAO null/JSON 行为、归档往返和六个试点工具契约生成。
- 真实“我的申请查询”：HTTP 200/code 0，确认 data 为数组，申请时间为字符串。
- 新测试申请的保存、提交：真实成功响应均通过 Ajv 校验。
- 首次审批详情返回 HTTP 200/code 701，停止写操作；保留该失败记录。
- 用户调整数据范围后，于 2026-09-16 14:22 续跑通过：六个接口共 9 次成功响应通过 Ajv 校验。复用首张申请完成通过，新建第二张独立申请完成驳回；数据库最终状态与申请人查询结果一致。
- 额外只读边界检查 4 项通过：已办结任务详情拒绝（701），UserA/UserU 详情访问拒绝（403），UserB 的“我的申请”查询不包含两张 UserA 测试单。

业务验收脚本：[p0-pilot-business-acceptance.mjs](./scripts/p0-pilot-business-acceptance.mjs)。它会创建明确标记的测试申请，逐步记录 ID；仅操作新建单据，不调整权限、不发布接口、没有自动写重试。它需要仓库已安装的 locode-mcp/Ajv 依赖。`--resume <checkpoint.json>` 仅接受已知失败的详情读取，回查既有样本标记、申请人和状态后继续，不重做保存或提交；UNKNOWN/STARTED 或失败写操作不能自动恢复。

版本化摘要见 [第二批验证证据](./acceptance/p0-contracts-2026-09-16.json)。

## 4. 新确认的权限配置冲突

只读回查确认：

- UserB 的角色为 `Rpw57xz326`（本体验收审批人）。
- 审批详情 `77d4ab11d98e` 的角色授权绑定数据范围 `ylWf-lJcQG6kV33VfLiGHQ`（本人的出库单）。
- 过滤表达式为 `[p2_purpose_request.applicant_id] = {currentUser.userCode}`。
- 新单据申请人为 UserA，状态 pending；唯一待办属于 UserB，状态 N。
- MetadataQuery 的 get 会对查到的对象检查数据范围，范围外返回 null；后续单据守卫因此拒绝请求。

这与“接口访问权已授予”不矛盾，也不能通过放松禁止自审规则解决。**用户已自行调整权限，阻塞已关闭**：回读审批详情的数据范围为 `all`，通过和驳回接口范围为空；未由 Agent 修改角色或数据范围。“我的申请”接口仍通过 SQL 中的登录用户条件限制本人数据，已实测不返回 UserA 的测试单给 UserB。

## 5. 本次样本与恢复点

| 项目 | 值 |
| --- | --- |
| 测试标记 | AI_TEST_P0_20260916061006250_approve |
| requestId | ef010d1300a6410687b95a0dedc0723d |
| flowInstId | 22e6479ff6714d039ce812df388aba3d |
| nodeInstId | 83890d26559747c78222cbdc854fa48e |
| 最新已核实状态 | 单据 approved；申请人 UserA，审批人 UserB |
| 第二张单据（驳回样本） | 24de7195a32c42daa4458a3c585362cb，状态 rejected |
| 第二张流程 / 节点 | 53c37e9aab5848bd83ffb17c43019b7e / 566e860a27794478993c030c1ac79386 |

本机检查点：`locode-platform-core/target/opt-agent-p0-business-20260916061006250.json`，当前 passed=true。两张已办理样本保留用于追溯，不删除、不改申请人、不借用旧业务任务。续跑前的失败检查点也已另存。

后续进展：已经正式草稿维护和发布路径应用元数据，当前完整后端包的目录预检 67/67 通过；现有 8080 仍需重启加载新代码，详见 [09](./09-p0-publication-and-deployment.md)。Node 可信身份、助手配置和最小交互契约仍属于 P0 剩余工作；本次业务复验不等于这些能力已完成。
