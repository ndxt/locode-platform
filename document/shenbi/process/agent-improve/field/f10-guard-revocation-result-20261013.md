# F10 UserD 撤权拒绝与完整恢复

日期：2026-10-13。当前 UserD / `Uuxbgvbt`、TestOnt01 / Toftxj8v，已发布 LIST `cb2129821714604b7189e6a95c196f91`。这次单账号撤权/恢复分支的实际语义通过；F10 总体、独立普通账号矩阵与 Bubble 重新发现仍未完成。

## 范围与实际执行

正常 Browser 角色管理的完整 [成员读取](f10-guard-role-membership-read-20261013.json) 确认审批人 `Rpw57xz326` 含 UserD，不能作为对照；测试角色 `Rm43txdi43` 只有 UserB、没有 UserD。完整 [五个应用角色授权读取](f10-all-application-role-powers-read-20261013.json) 显示已知 LIST grant 仅在申请人角色。该目录不是全数据库角色 SQL 扫描。

新 [只读方案](f10-guard-permission-plan-20261013.json) 冻结实际完整基线、两份 Browser 证据和 15 份源码摘要，零 stage/commit/Gateway。单次 [正式执行](f10-guard-permission-result-20261013.json) 顺序为：

1. 对不含 UserD 的现有测试角色只临时新增 LIST A/null，完整 powers **3→4**；申请人仍授权时 published GET 成功。
2. 申请人只撤除同一 LIST A/null，完整 powers **21→20**；同一 published GET 取得真实业务 **403** 拒绝。
3. 优先补回申请人原 grant，完整 powers **20→21**，确认完成及原生回读。
4. 再删除临时测试 grant，完整 powers **4→3**；最终 published GET 成功，完整本人草稿响应与基线相同。

四个原操作均 completed，各一次初始 commit，零自动重放、零同 stage readback recovery。独立回读确认五角色的全部授权及 fingerprint、完整角色目录、菜单可编辑内容、两个 API 草稿与发布内容、四个原用例/lastRun、前后 GET 完整响应保持。没有改成员、角色描述、业务数据、API 定义、测试、stats，亦无发布、模型请求或项目同步。

## 原脚本失败与只读判读

正式脚本结果保持 `incomplete-guard-observation` 原样：其额外断言要求业务 403 的外层 `data` 必须为 null，实际后台合法返回 `{originMessage, object:null}`。`BaseController.java:118/121/122` 明确构造这个错误包装，MCP `client.ts:290` 也识别 `data.originMessage`。错误诊断包含预期 LIST 与 guard 角色；后台按现有约定去掉角色编码前两位后显示 `43txdi43`。

[独立只读判读](f10-guard-readonly-adjudication-20261013.json) 固定原结果 SHA-256 `b993e45b045fb186aec9969be983cd6b8cb53797e58e0f11aef6b003fd5747c2`，核对真实 `isError=true`、准确应用/目标/GET/published、HTTP200/businessCode403、`failureKind=business`、`failurePhase=execution`、诊断仅 originMessage 和空 object、四 completed 及全量恢复断言，15 源码摘要零漂移。它只读取保存证据，没有再次调用平台或重做四次写入。

`executionAttempted=true` 表示实际到达发布调用入口；`DoApiController.java:347` 在构造业务 context 前进行权限判断，因此该拒绝不表示业务图已执行。上述判读确认原定“撤权后拒绝、恢复后成功”语义，而非修改需求或掩盖原脚本失败。

首次没有保留其他配置角色的 [21→20→21 失败轮次](f10-list-permission-revocation-result-20261013.md) 继续保留：无配置角色时应用 developer 可调用，不能用于当前 UserD 的拒绝测试。这次没有修改该后台合同。

脚本 SHA-256 `b7ab08bca1b2072f690c2353c40e94738b95ec5a692be5a1ccaf0f4bee995e06`；脚本仅在本机 TEMP。原脚本/结果不覆盖、不再次正式执行。独立普通用户、Bubble 重新发现、真实未知网络写回执、重启与压缩的其余现场分支继续待验。
