# P3 当前恢复位置

2026-09-14 06:38。阶段状态统一见[开发计划第4节](../ontology-development-plan.md#milestone-progress)。P2代表性生成验收完成；P3尚未完成，不代替业务签认。

## 当前环境与证据

05:51至06:19开发Redis连接超时；用户恢复VPN后，06:20真实testLogin和HTTP/MCP已恢复。服务5173、8080、3100、8890继续运行，操作前重新核对PID。不要因旧浏览器登录页输出而误判正在执行的新会话认证失败。

审批详情API已发布且7项真实权限/只读测试通过；Max专用writer修复查询页，9项实际查询/重置检查和受控错误恢复通过。详见[P3运行验证](./ontology-p3-runtime-results.md)。原始[对照记录](./ontology-p3-comparison.md)冻结，两组原先失败未被事后修复覆盖，尚未证明额外模型输入的净收益。

用户授权持续开发，当前任务每15分钟续研的自动化ID为 `p3`；环境不变时安静，P3完成或用户取消时停用。

## 紧接着执行

1. Mini正在修复详情API `77d4ab11d98e` 的modelBasis：它是approve/reject的只读办理辅助，不能声称实现“查询本人申请”。仅改元数据，保持执行图不变。完成validate/diff/stage/commit/read后独立核对，再更新发布。
2. Max已开始通过既有page delegate/writer生成审批办理页。使用真实已确认模型及详情/通过/驳回API，读取实际任务页面参数契约。缺参数不发请求，详情失败不开放办理；通过/驳回需确认且防重复，成功后关闭办理按钮。先草稿提交回读，不把委派完成报告当成实际执行通过。
3. 核对页面后只更新流程 `de59e0c34e0e` 的页面绑定及必要参数，保留节点/角色/连线。发布一次新版本，再创建新申请/实例验证实际办理；旧版本1任务仍指向旧页，不能假设自动更新。
4. 完成真实申请→通过/驳回→查询回写、角色和错误恢复后，集中复核GF覆盖。详情明细当前200条上限未验证大数据量；OPT_DESC超过256曾在后台提交失败，均记录为明确缺口，不扩展油料业务。

## 本地会话与工具

Playwright控制台在工具会话14433，临时模块位于 `locode-platform-core/target/`，JSON行 `{"module":"文件名.mjs?step=新编号"}` 调度；需等前一调用完成。门户在工具会话50184。变量导出模块只能用规范路径导入，刷新时用包装模块调用。

- `purposePage`：`p2-purpose-page.mjs`，Mini详情元数据修正；状态/历史用 `p3-admin-status.mjs` / `p2-purpose-agent-db.mjs`。
- `repairPage`：`p3-query-repair-fresh.mjs`，Max已结束查询修复、开始审批页生成；状态/历史用 `p3-repair-status.mjs` / `p3-repair-history.mjs`。审批输入保存在 `p3-review-page-input.json`。
- `runtimePages.repaired`：`p3-repaired-runtime.mjs`，实际UserA修复查询页。正向结果 `p3-repair-repaired-interaction.json`，错误恢复 `p3-repaired-error.json`。
- 原始比较/旧预览页面已关闭，不能复用旧comparison/runtime变量。不要重复登录挤掉正在执行的Agent，也不要在活跃Agent运行时触发前端HMR。

保留无关 `OntologyPublication.java` 换行变化，不纳入提交。当前授权为分阶段本地提交，未推送。
