# F10：UserD 的 LIST 单项撤权与恢复方案

日期：2026-10-13。以下为首次执行前的范围与顺序；现已执行一次并恢复，见 [实际结果](f10-list-permission-revocation-result-20261013.md)。原生授权 21→20→21 及保留断言通过，但撤权后 GET 仍成功，因此访问拒绝断言失败，F10 不记通过。本轮不代替独立普通账号矩阵、Bubble 重新发现或模型续轮。

后续已以现有不含 UserD 的测试角色保留一个临时 LIST grant，完成实际业务403拒绝、申请人优先恢复与临时grant清理；见 [新的真实分支与只读判读](f10-guard-revocation-result-20261013.md)。本页首次方案和失败按历史保留，不再执行其原正式脚本；新分支通过也不代表全部 F10。

## 固定范围与前置

- 真实身份：UserD / `Uuxbgvbt`，应用 `TestOnt01` / 租户 `Toftxj8v`。使用正常配置的开发 MCP 与真实用户认证；不伪造用户、角色或租户请求头。
- 唯一角色：现有申请人 `Rt1nu6k7tu`。唯一目标：LIST API `cb2129821714604b7189e6a95c196f91`，`powerType=A`，恢复时 `optScopeCodes=null`。原生 [F07 完整快照](f07-permission-independent-verification-20261013.json) 和 [UserD 成员回读](f09-userd-role-membership-20261013.json) 仅作历史参照，执行时必须重新读取。
- 新鲜原生基线应仍为 21 项，且上述 A grant 唯一存在、scope 为真正的 null。保存完整 powers、角色/应用、fingerprint、generation；按完整字段集合比较，数组排序不作为授权变化。不改角色成员、菜单、CREATE、其余历史授权、公共/匿名角色或审批人 UserB。
- GET 前确认实际发布 API 身份、所属应用、模块和只读节点。固定使用 `published`，不切换 draft 来绕过业务角色校验。记录 F09 两 API 原生非测试定义与四个用例 lastRun 摘要，以供末尾不变检查。

## 精确工具顺序

工具名称和字段来自当前 `tools/list` 及 [toolDefinitions.ts](../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts)。所有工具均须显式传入 `applicationId=TestOnt01`，不能仅靠客户端配置；所有占位值必须来自本轮实际回执。

1. 读取完整授权并运行基线 GET：

```json
{"applicationId":"TestOnt01","roleCode":"Rt1nu6k7tu"}
```

调用 `mcp__locode_permission__read_context`。随后调用实际 wire 工具 `gateway_run`：

```json
{"applicationId":"TestOnt01","fileId":"cb2129821714604b7189e6a95c196f91","method":"GET","mode":"published","query":{"pageNo":1,"pageSize":20}}
```

应有真实执行、HTTP200/code0、本人申请人 `Uuxbgvbt` 及 F09 固定的一条草稿。基线不成立则不撤权。

2. 调用 `mcp__locode_permission__stage`，只预览一次删除：

```json
{"applicationId":"TestOnt01","roleCode":"Rt1nu6k7tu","expectedFingerprint":"<本轮read_context指纹>","changes":[{"optApiId":"cb2129821714604b7189e6a95c196f91","powerType":"A","granted":false}]}
```

审阅 stage 的完整 before/after：唯一差异是该 A grant，21→20，其余完整字段不变；无菜单、CREATE 或其他角色变化。随后恰好一次调用 `mcp__locode_permission__commit`：

```json
{"applicationId":"TestOnt01","stageId":"<本轮实际撤权stageId>"}
```

3. 独立新调用 `mcp__locode_permission__read_context({"applicationId":"TestOnt01","roleCode":"Rt1nu6k7tu"})`，确认真实 20 项及唯一目标不存在，再用第 1 步完全相同的 `gateway_run` 输入观察实际权限结果。原生授权提交会清除受影响 API 权限缓存；前端刷新沿用已保存登录，不切换或冒充身份。首次执行未在权限窗口内刷新 Browser，不能据此声明 Browser 撤权已验。

4. **撤权已确认后即恢复**，不等待其他验收分支。用撤权后的新鲜 read_context 指纹调用 `mcp__locode_permission__stage`：

```json
{"applicationId":"TestOnt01","roleCode":"Rt1nu6k7tu","expectedFingerprint":"<撤权后新鲜read_context指纹>","changes":[{"optApiId":"cb2129821714604b7189e6a95c196f91","powerType":"A","granted":true,"optScopeCodes":null}]}
```

只审阅原同一 A grant 的补回，再恰好一次 `mcp__locode_permission__commit({"applicationId":"TestOnt01","stageId":"<本轮实际恢复stageId>"})`。独立 read_context 确认完整 21 项恢复为本轮原集合，再以原 GET 确认 HTTP200/code0/本人结果。

## 三层断言

| 层 | 必须保留的观察 |
| --- | --- |
| 原生授权 | 新鲜完整快照为 21→20→21，唯一删除/补回 LIST A/null；其余授权、角色成员和菜单不变。比较真实原生回读，不能只引用 stage 或 commit 文本。 |
| 已发布实际访问 | 同一真实 UserD、同一 API、同一 published GET/query，基线允许→撤权后拒绝→恢复允许。撤权拒绝须来自实际 Gateway 执行和明确业务 forbidden/code403；历史 F09 为 HTTP200/business code403，不能仅凭 HTTP 状态、null 响应或 PAT preflight 失败算通过。拒绝不返回成功的本人数据；GET 不产生业务写入。 |
| 保存与副作用边界 | 使用 gateway.run 直接观察，不调用 run_saved_test_cases，不保存/发布 API 或页面，不写 Test Center stats。前后独立读回 F09 原四条 lastRun、用例定义、两 API 非测试字段和名称/模块均不变；业务唯一测试标记/当前本人记录保持，不触发审批、创建、DDL/DML或项目 flush。 |

## 可靠恢复与异常处理

先保存基线与两个实际 stage/operation 回执；阶段成功后另存现场结果，不覆盖 F09 首次失败。撤权后的 GET 无论拒绝、意外成功或传输失败，都不能通过删其他权限来强造负例；已确认撤权则优先补回唯一原 A/null，再记录该分支失败。

任一 commit 回执未知时，保留同一 stage，按 `permission_commit` 的既有只读恢复路径与独立 read_context 核对；**不重发 PUT、不为未知写入新建 stage**。只有原操作已明确收束且原生证明该 A grant 被删除，才准备独立恢复 stage。若原生证明撤权未发生，保持原权限，不执行多余恢复。

恢复前重新核对真实角色/应用/API归属与指纹。CAS 冲突时读新鲜状态：该项已恢复则只验证；仍为本次已确认删除且归属不变，则只补回该 A/null。若其他权限发生并发变化，保留其当前值并记录，禁止发送旧 21 项全量 powers 覆盖它们；最终全集合相等断言相应保持未验。角色、API归属或授权发生不明变化时停止该项写入并保留可审阅回执，不扩大范围。

本提案不把当前 UserD 的组织管理员兼申请人身份当作独立普通账号；不声称 Bubble 撤权后发现、准备或模型办理已通过，也不注入 QueryEngine 私有账本或验收 proof。
