# F10 首次单项撤权与恢复实际结果

日期：2026-10-13。真实 UserD / `Uuxbgvbt`、TestOnt01 / Toftxj8v，使用当前源码 stdio MCP。完整结果见 [JSON](f10-list-permission-revocation-result-20261013.json)。本轮访问拒绝失败，F10/B15 保持未完成。

## 原生写入与恢复

申请人角色 `Rt1nu6k7tu` 对已发布 LIST `cb2129821714604b7189e6a95c196f91` 的唯一 A/null grant 完成一次删除和一次补回，独立原生/MCP 全集回读为 **21→20→21**。两个 stage 均取得 completed 回执；各一次初始 commit，零自动重试、零同 stage 只读恢复。撤权 stage `locode-permission-stage-mv5qvqn7-fef90f58eff0d`；恢复 stage `locode-permission-stage-mv5qvwxy-07f21d4ad01548`。

撤权后的同一 published GET 意外返回 HTTP200/business0 和原本人草稿，因此原拒绝断言失败。随后优先恢复原 grant。最终完整 21 项、角色目录、菜单可编辑字段、两个 API 原生定义及四条原用例/lastRun 全部与本轮基线一致，恢复后的 GET 完整 data 也一致。没有执行业务写入、运行/保存测试、修改 stats、发布、模型调用或项目同步。

## 已知权限合同与限制

当前 `DoApiController.judgeUserPower` 在 API 没有任何配置角色时允许实际应用开发者或租户管理员调用（`SecurityMetadata.assertAdminOrDeveloper`）；这是已保留且有回归的现行合同。UserD 是应用 developer，删除唯一 API grant 可能进入这个分支。当前证据只证明所选角色 grant 删除，尚未独立回读全部角色对该 API 的授权，不能将该推断当作已确定原因，也不能直接归因缓存失效。

后续应先核对该 API 的完整角色配置与当前 UserD 的真实角色，采用仍有非本人角色配置的反例或独立普通账号验证。不得为让此测试变绿而更改开发者合同；本轮没有在失败后删除其他权限或添加临时授权。

## 预检失败保留

- [首次预检](f10-list-permission-revocation-preflight-20261013.json)：使用不在本次 tools/list 的 file/gateway 名称，尚未 stage/commit。
- [第二次预检](f10-list-permission-revocation-preflight-v2-20261013.json)：修正 wire 后遗漏显式 applicationId，被 file_read 拒绝；仍零 stage/commit。
- [第三次预检](f10-list-permission-revocation-preflight-v3-20261013.json)：所有 wire/schema/应用输入核对、完整身份与 21 项基线、原用例/发布合同和实际 GET 通过；零 stage/commit。正式执行另存结果，未覆盖失败。

脚本 SHA-256 `418e64b5a07a7771f020d563fb9177906c6b23a52d385e9de5332127daa46058`。脚本只在本机 TEMP，不包含凭据；不重复运行其正式写入模式。
