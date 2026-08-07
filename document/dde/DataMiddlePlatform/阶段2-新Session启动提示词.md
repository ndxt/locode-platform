# 阶段 2 新 Session 启动提示词

请直接复制下面的提示词到新的开发 session：

```text
你现在开始执行 locode 数据中台路线的阶段 2（M2：DDE 作业调度编排算子），不是 document/dde/improve 中的阶段 2/3。

请先完整阅读：
1. document/dde/DataMiddlePlatform/阶段2-详细工作计划.md（本文件，作为执行契约）
2. document/dde/DataMiddlePlatform/行动计划.md
3. document/dde/DataMiddlePlatform/阶段0-详细工作计划.md
4. document/dde/DataMiddlePlatform/阶段1-详细工作计划.md
5. document/dde/DataMiddlePlatform/差距分析报告.md
6. document/dde/DataMiddlePlatform/阶段1-集成模板/README.md 和 验收矩阵.md
7. locode-www/AGENTS.md，以及相关 package README

然后执行只读检查：
git status --short
git branch --show-current
git log -1 --oneline
rg -n "jobSubmit|jobDependency|jobRunQuery|jobRunControl" locode-platform-core locode-timed-task-agent locode-www document/dde

保留用户现有的 .claude/settings.local.json、document/dde/DataMiddlePlatform/提示词.md 和 .pnpm-store 修改；不 reset、不清理无关工作区变更。若工作区不干净，先报告影响再决定是否从当前 master 创建 feature/dde-stage2-job-orchestration 分支，不要覆盖用户修改。

固定边界：
- 只新增四个职责单一的 hub 算子：jobSubmit、jobDependency、jobRunQuery、jobRunControl。
- jobSubmit 只创建平台主库 F_DDE_JOB_RUN 的 PENDING，立即返回 runId；不得依赖 agent 模块、不得通过 HTTP 调 /dde/job、不得等待执行完成。
- 主 API 与 agent 通过共享 F_DDE_JOB_RUN 协议协作：JobRunPoller 轮询、markRunning CAS、JobExecutor 执行；取消是写 CANCELLED 后由 scanner/token 协作停止。
- jobDependency 的 DAG 声明仍是 OptApiInfo.extProps.job.upstreamDeps；算子只实现 check/wait sensor，不重复做配置声明。
- jobRunQuery 只读平台 JobRun，并强制 topUnit 隔离、白名单过滤和分页上限。
- jobRunControl 只实现 cancel/rerun；当前没有 PAUSED 状态，不能实现或暴露 pause/resume 假功能。
- 不新建数据中台业务表、血缘/质量页面、DAG 管理页面、独立作业监控页；这些由被研发项目用 Locode 页面编排工具搭建。
- 不实现日志 CDC、MQ、多 agent、lease/fencing、Exactly-Once、dataSync/cdcPull/ddlSync 等其他阶段能力。

先做 M2.0 契约冻结，再按 M2.1→M2.4 实现后端和测试；用 core 的 JobOrchestrationService 让 JobController 与四个算子共享校验、日期、dedupe、查询和控制规则，core 不依赖 agent JobExecutor。随后完成 Gateway 四源同步（hub 注册、schema contract、fixture、AI 描述/manifest、gateway-data-hub skill），再用真实 MySQL + 单 agent 验证 PENDING→Poller→RUNNING→终态、幂等、A+B barrier、wait timeout/cancel、查询隔离、cancel/rerun 竞态和阶段 0/1 回归。

遵守根目录 AGENTS.md 和 locode-www/AGENTS.md；保留用户工作区修改；不修改 centit-persistence，除非先证明必须且获得批准；所有里程碑独立提交。环境失败要如实记录为条件/阻塞证据，不要用 mock 改写结论。完成后更新阶段2计划和验收报告，明确是“代码和本地测试完成”“真实验收完成”还是“条件/阻塞”，不要宣称数据中台整体能力已经完成。
```
