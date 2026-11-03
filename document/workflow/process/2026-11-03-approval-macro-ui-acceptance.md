# 2026-11-03 审批宏实际业务验收

状态：本轮指定范围的实际 UI 验收已完成，包括业务办理、最终单据状态与三类宏内部连线持久化。
范围：专用租户 `Toftxj8v`、项目 `TestOnt01` 的出库审批测试资源，使用 UserA、UserB、UserD、UserM。
方式：Computer Use 操作实际浏览器中的流程编辑、发布、业务表单、待办和办理页，并检查这些 UI 操作产生的网络回执。
自动测试提供回归保障，不替代本报告中的真实业务办理；本报告整理未直接查询数据库或调用业务 API。

## 验收口径与证据

- S、O、W 是并行审批的三种汇聚方式；L 是逐层审批；F 是动态（自由）审批。
- L 合并相邻同人：B→B→D→D→B 按 B→D→B 办理；非相邻重复保留真实办理轮次，拒绝后停止后续名单。
  L 不因发起人身份或历史同意记录自动跳过。
- S/O/W/F 的历史去重在节点到达时自动完成并留审计；F 不允许当前审批人把下一人指定为自己。
- 退回发起人以真实发起/补正节点为前提。业务单据状态须结合流程真实终态判断，不能把 submit-flow 成功或旧审批结论直接当作最终通过/否决。

首次五流程的结构化记录与最终业务列表见本机测试产物
[acceptance-evidence.json](../../../target/ui-approval-acceptance/acceptance-evidence.json)；
本轮实例对应关系见 [runs.json](../../../target/ui-approval-improvements/runs.json)。
`runs.json` 中的 `instState`、`updatedRows` 是创建时回执，不能作为办结状态。
截图与网络明细保留在这两个 `target/` 目录，属于本机验收产物，不是生产资源或自动化输入。
应用资源保留在 TestOnt01；不在本文复制完整页面、API、流程 JSON 或账号凭据。

## 首次能力验收：修复前五个流程

UserA 通过实际页面保存并发起五张出库单，UserB、UserD、UserM 从实际待办进入办理页。

| 场景 | 实际办理 | 已观察结果 |
| --- | --- | --- |
| S 会签 | B、D、M 依次同意 | 前两票保持 N/pending；第三票 C/agree，业务写回 1 行 |
| O 或签 | B 同意 | 第一票 C/agree，剩余人员不再有待办 |
| W 票决 | B、D 同意 | 第一票 N/pending，第二票 C/agree，剩余人员不再有待办 |
| L 逐层 | 预设 B→D→M | 逐人生成待办，最后 M 同意后 C/agree |
| F 动态 | B 指定 D、D 指定 M | 中途保持 N/pending；最后不指定下一人时 C/agree |

最终业务列表实际显示五张出库单均为 `approved`，见
[首次五张单据终态截图](../../../target/ui-approval-acceptance/10-five-outbound-approved.jpg)。
首次还复现 M 将下一人设为 M 后再次收到新待办，随后留空下一人办结；当时没有修改该审批语义。
宏插入时内部连线丢失，通过手工补线完成原有能力验收。这两项原始观察不能作为后续相邻合并、自动去重或宏自动连线已通过的证据。

## 改进后的实际 UI 回归

并行、逐层、动态三类办理页已通过 UI 生成、同步绑定并发布。普通 APPLY 发起/补正节点由 UserA 实际提交；
审批节点使用生成的办理页，提交意见、审批结果以及适用的下一审批人或退回动作。

| 场景 | 已实际执行并观察 | 当前核验状态 |
| --- | --- | --- |
| L 相邻合并及非相邻复审 | 名单 B,B,D,D,B 实际产生 B,D,B；每轮是新待办，第三次 B 已同意 | 已完成，出库单 approved |
| L 中途拒绝 | B 同意、D 不同意，未产生第三个 B 待办 | 已完成，出库单 rejected |
| L 退回补正 | D 提交 reject+toStart，覆盖节点 route 配置；返回 UserA 的新 APPLY 待办；A 补正后重新完整办理 B,D,B | 已完成，出库单 approved |
| S 拒绝 | B 不同意，随后 D 的待办中已无该 S 流程 | 已完成，出库单 rejected |
| O 第一票通过 | B 同意，随后 D 的待办中已无该 O 流程 | 已完成，出库单 approved |
| W 同任务重复提交 | 两个页面实际提交同一 D 节点，一条成功、一条因节点已完成被拒；之后 B 正常投第二票并通过 | 已完成，出库单 approved；不计作不同人员并发验收 |
| W 独立会话并发 | localhost 的 B 与 127.0.0.1 的 D 提交不同待办，请求重叠；B 返回 N/pending/0，D 返回 C/agree/1 | 已完成，出库单 approved |
| S 全员同意 | B、D 同意后仍等待 M；M 登录仅剩此条待办，同意后待办为 0 条 | 已完成，出库单 approved |
| F 动态及去重 | B 选自己提交被拦，原待办 ID 不变；改选 D，D 再选 B 后最后 B 自动完成，B 刷新待办为 0 条 | 已完成，出库单 approved |

退回时重开的是旧 APPLY 的新实例，保留其原办理人 UserA；不是另造一个无办理页面的“发起人”任务。
新 APPLY 的实例 ID 成为新审批链的前驱，因此旧 B/D 审批记录保留但不占新链位置。
退回后流程仍运行，旧 `_approveResult_APPROVE=reject` 可暂留至新一轮收敛；本次业务回写需结合流程状态处理。

L 的审计进一步确认相邻合并与非相邻复审：B 于 18:22:13、D 于 18:23:46、B 于 18:31:50 分别实际办理，
三轮均保留人工意见，没有自动通过记录。名单 B,B,D,D,B 最终形成三个真实轮次，而不是全局去重后的两轮。
见 [L 三次真实办理截图](../../../target/ui-approval-improvements/11-l-three-real-rounds.jpg) 与
[页面审计文本](../../../target/ui-approval-improvements/l-audit.txt)。

F 的真实审批记录显示三轮完成：B 于 18:35:25 人工同意，D 于 18:40:28 人工同意，随后 B 于 18:40:28 自动同意。
自动轮次说明明确引用原 B 实例 `eb0d95a01a1f44de88bd6ae23e695210` 的同意结果；B 刷新待办为 0 条。
见 [自动去重审批记录截图](../../../target/ui-approval-improvements/07-f-auto-dedup.jpg) 与
[页面审计文本](../../../target/ui-approval-improvements/f-audit.txt)。这次实际办理覆盖 B→D→B，未把 L 的非相邻复审规则套用到 F。

S 的全员门槛通过 M 的实际待办再次核对：B/D 已办后，M 登录仅有 S 全员实例一条待办，见
[M 最后一票办理前截图](../../../target/ui-approval-improvements/08-m-only-s-todo.jpg)；M 同意后待办为 0 条。
最后 UserA 回查业务总表共 14 张单据，其中首次 5 张均 approved，本轮 9 张为 **7 张 approved、2 张 rejected**，
没有 pending。两个 rejected 分别对应 S 拒绝和 L 中途拒绝，退回补正的 L 最终为 approved。
见 [最终业务状态截图](../../../target/ui-approval-improvements/09-final-business-state.jpg) 与
[14 行原始 UI 文本](../../../target/ui-approval-improvements/final-business-state.txt)。

### 并发证据与会话隔离

第一次并发尝试的 [网络时序](../../../target/ui-approval-improvements/concurrent-network.json)
确有重叠，但 [响应](../../../target/ui-approval-improvements/concurrent-responses.json)
对应同一 `nodeInstId`：一条成功，另一条返回节点状态 C、拒绝再次提交。
进一步核对请求体后确认两次都是 D 的任务，原因是同一浏览器登录上下文串用。
`loginTest` 与普通登录共用登录收尾：在当前 Session 上轮换 ID 后写入新用户；同 origin 的运行页还共享 token 存储。
因此该轮只能证明同任务重复提交没有产生第二票，不能证明 B/D 并行投票。

重做时分别从 localhost 和 127.0.0.1 登录并打开运行页，确认不同用户和不同待办。
[独立会话完整证据](../../../target/ui-approval-improvements/independent-concurrent.json) 显示：

- 同一流程实例 `98b1bec0f2574d24bbbc65567c94cd1b` 的两个请求使用不同 `userCode` 和 `nodeInstId`。
- 发出时间分别为 `125000.788192` 与 `125000.796219`，相差约 8.027 毫秒；两请求的执行时间重叠。
- B 返回 `flowState=N, approvalResult=pending, updatedRows=0`；D 返回 `C, agree, 1`，两者业务响应均成功。

这证明本次两位审批人的真实重叠提交只在达到票决条件时写回一次；不扩大为全部并发组合或数据库隔离级别的保证。

## 本轮发现与处理

| 项目 | 事实与处理 | 验证边界 |
| --- | --- | --- |
| `route` 吞掉显式 `toStart` | REJECT 分支先执行节点 route，未让显式退回动作覆盖；修复为 toStart 优先 | 新增真实引擎集成回归通过；UI 已退回 A 并重新走完 B,D,B |
| UserPicker 错用开发权限门禁 | 普通业务审批用户无法加载下一审批人选项；修复业务选项读取的权限边界，保持租户和应用限制 | 29 项定向测试通过；重启后 B/D 已正常选人，F 自转审拦截和 B→D→B 自动完成的 UI 验收通过 |
| 首次并发会话串用 | 两页实际办理同一 D 任务 | 属于验收会话隔离问题；已通过两来源独立登录重新完成 B/D 并发 |
| 开发热更新期间 filesystem toast | 整页刷新后正常 | 尚不能认定为确定的产品缺陷，不计入已修缺陷 |

前期已确认并处理的宏连线持久化、三类宏入口及办理页生成器属于本轮改进范围；自动测试结果见下节，
宏内部组装与保存重开的独立现场结果见后文。

## 自动回归与构建边界

详细命令与持续入口见 [工作流验证入口](../Description/testing.md)。本次实际执行记录为：

| 范围 | 已执行结果与计数口径 |
| --- | --- |
| core 审批服务、执行服务、页面绑定 | 35+34+6=75 项通过；route/toStart 修复后再次运行同一组并 install 成功，重复执行不累计 |
| 后台六类审批集成 | 初轮 21+14+13+1+7+7=63 项通过；新增 route/toStart 回归后 Serial 类由 14 项变为 15 项，单独复跑 15 项全过 |
| 到达与并发安全 | ApprovalArrivalSafetyIntegrationTest 6 项通过 |
| 宏、规则与办理页前端 | 80 项不同测试通过（含新增真实 inspector/provider 回归 1 项）；workflow type-check 与 60 套双语资源配对检查通过 |
| UserPicker 权限修复 | OptionsControllerTest 22 项、OptionQueryManagerImplTest 7 项，共 29 项通过 |

上述选定测试均无失败或跳过；不是仓库全量测试结论。后台集成使用隔离 H2，不替代真实 UI 或 MySQL 隔离行为验证。
`-DskipTests` 打包不是测试通过证据。现有 ESLint 配置忽略 TSX，本次不能宣称 TSX lint 已覆盖。

## 三类宏内部组装与持久化

通过 UI 新建草稿“审批宏连线验收-1103”（`flow-1793702556309`），分别拖入并行、逐层、动态宏，保存后切换其他文件，再重新打开该草稿。

| 检查项 | 实际结果 |
| --- | --- |
| 节点组成 | 共 9 个：开始/结束 2 个，并行宏 3 个，L 宏 2 个，F 宏 2 个 |
| 内部连线 | 共 4 条：并行宏 2 条、L 宏 1 条、F 宏 1 条；保存前后 edges 完全相同 |
| 审批方式 | `optParam` 字符串解析后分别为 S、L、F |
| 节点码 | 分别为 APPROVE、APPROVE_2、APPROVE_3，没有相互覆盖 |

证据：[插入后文档](../../../target/ui-approval-improvements/macro-inserted.json)、
[重开后文档](../../../target/ui-approval-improvements/macro-reopened.json)、
[重开画布截图](../../../target/ui-approval-improvements/10-macros-reopened.jpg)。
此草稿专门验证宏内部组装与持久化，未配置人员、办理页面和组间外部连线，未发布。
它显示的缺少配置提示符合草稿状态；不把该草稿算作已发布或可执行流程。真实办理验收使用的是前文已配置、发布的业务流程。

## 后续操作体验建议

- 在退回发起人配置处说明需要真实 APPLY/补正节点及其办理页面，减少运行到退回时才发现缺少入口。
- 明示办理页与提交 API 的字段映射，尤其是 `approvalOpinion`、`rejectAction` 和业务终态回写；页面生成不应让用户误以为业务回写已经配置完毕。
- 区分文件名、流程名称和业务单据标题，避免重命名文件后运行列表仍显示旧名称而误判为保存失败。

这些是后续体验建议，不为本轮增加额外审批语义或新的验收阻断条件。
