# 137.12 国产环境实际验证报告

日期：2026-10-22。环境和精确交付基线见 [部署运维手册](loongarch-vastbase-deployment.md)，复现及修复见 [兼容记录](loongarch-vastbase-compatibility-20261022.md)。所有业务为合成数据。记录以实际回执为依据，未覆盖项不计为通过。

## 测试对象

平台库、业务库均为本机 Vastbase，分账号；原生 Web / Java API / Node Agent / Redis / 独立 Java 调度服务。合成租户 `loonglab`、项目 `loonglab_demo`，订单表 `lab_order`、明细表 `lab_order_item`。项目代数在 Git 恢复后从 0 增至 1。另有独立导入项目和隔离租户。

Windows Chromium 实际执行登录和页面交互；麒麟本机 LBrowser/Chromium 138 执行 IDE 和关键运行链。TLS 验证开启，页面安全上下文和 Web Locks 实测可用。API 测试使用真实账户和真实已发布接口，数据库断言使用独立连接。

## 用例与实际结果

| 编号 | 验证内容 | 结果 | 主要证据 |
| --- | --- | --- | --- |
| I01 | 海量空库首装、完整表/列/索引、字典和双管理员 | 通过 | bootstrap-tests.log，bootstrap-native.log |
| I02 | 重复初始化不重置口令，拒绝已有非安装库，并发数据库安装互斥，失败恢复 | 通过 | OfflineInstallerVastbaseTest 5 个真实数据库用例 |
| I03 | 生产验证码、平台管理员/租户管理员登录 | 通过 | auth、Windows 实际登录截图 |
| I04 | 5 个合成用户首改密、登录和项目开发权限，非平台管理员拒绝平台租户列表 | 通过 | test-users 的脱敏断言、认证测试记录 |
| I05 | 独立租户项目，另一租户用户读开发详情和写页面被拒绝 | 通过 | isolation-doc-results.json |
| D01 | 管理端创建项目、海量业务资源登记绑定、元数据读取 | 通过 | API 回执、metadata-recovery.json |
| D02 | ER 建订单及明细，PK/唯一/普通索引、默认值、中文注释，大小写校验 | 通过 | order-recovery-publication.json，item-readback.json |
| D03 | ER 新增中文备注字段并发布，无剩余 DDL | 通过 | alter-results.json，alter-readback.json |
| D04 | 页面/API/流程草稿保存、独立读回、关闭重开和摘要发布 | 通过 | fixtures、publication 回执、浏览器操作 |
| B01 | Windows 页面新增、编辑、详情、删除，真实海量 API | 通过 | page-browser.mjs，order-runtime.png / order-detail.png |
| B02 | 排序分页、批量写入、中文、日期 | 通过 | batch-results.json，decimal-native-readback.txt |
| B03 | 数值精度及失败整批回滚 | 通过 | 修复后保留 9999999999999999.99；2 个 H2 行为测试及海量独立读回；唯一键失败后两行均不存在 |
| B04 | 浏览器高精度金额 | 通过 | 查询 API 用原生 map 将金额转十进制字符串，表单 stringMode；Windows 表格与编辑框、麒麟本机展示均保留 9999999999999999.99 |
| B05 | 审批权限、待办转已办、自动业务状态更新、完成态 | 通过 | flow-approval-results.json、flow-business-terminal.json |
| B06 | 工作流中错误的业务 API 导致提交失败，事务保留待办、业务不变 | 通过（负例） | flow-failure-readback.json；改正业务工件后新版审批成功 |
| B07 | 原生日/周/月日志统计、独立任务执行与重复提交去重 | 通过 | job-results.json |
| B08 | Quartz 实际触发、消费成功、同业务日期重复触发复用 runId | 通过 | cron-results.json、任务服务日志；验收后改每日 03:00 只读 |
| F01 | Git 全量开发快照、同请求幂等重放、全项目恢复和旧代数拒绝 | 通过 | git-snapshot-results.json、git-restore-results.json / readback |
| F02 | 选定页面 ZIP 导出、上传校验、独立项目导入、原生重分配 ID、发布并运行 | 通过 | export-plan.json、import-plan/results/readback.json、final-ui-results.json |
| F03 | 中文文件上传下载与字节摘要，原生文档保存/编辑/重开 | 通过 | file-results.json、isolation-doc-results.json |
| F04 | PDF 两条提取接口兼容、有效 PDF、无效后恢复、输出/超时限制 | 通过（已测范围） | pdf-native-results.json；30 秒/16 MiB 限制为实现与定向验证，未称所有文档格式通过 |
| F05 | 发布的 React TSX 编译并读取实际海量订单 | 通过 | react-browser-results.json，react-runtime.png |
| F06 | 实际身份 WebSocket/STOMP，发送者防冒充、持久聊天记录、已读 | 通过 | im-results.json |
| F07 | 审批完成后在线 IM 系统通知 | 通过 | notification-results.json |
| F08 | Graal JS、SQLite 本机库、导出文件独立读取 | 通过 | script-results.json、sqlite-results.json、native-engine-fixed.log |
| F09 | SQLite 导入/导出及属性赋值回归 | 通过 | sqlite-roundtrip-results.json；最终 R8 扩展链通过，并加入 5 用户稳定性轮转 |
| A01 | 真实模型普通/流式、工具请求与工具回传 | 通过 | probe 模型记录 |
| A02 | 真实 IDE 对话生成、校验、保存页面，经独立读回后发布运行 | 通过 | ai-artifact-readback.json，ai-generated-runtime.png |
| A03 | 同一真实对话多轮记忆，PDF 附件理解（5 页及准备步骤） | 通过 | ai-followup-events.json，ai-followup.png |
| O01 | 服务重启、整机重启及自启、订单/流程/文件/Redis 会话持久化 | 通过 | 三次整机重启记录，包括最终 R8 的 reboot-r8-results.json；SSH 约 52 秒恢复，自动启动后再次验证实际业务 |
| O02 | 两库、文件/Git、Agent、Redis、配置、程序与原生库协调备份 | 通过 | `/home/locode/backups/20261022T160029` 的 complete receipt、两库 custom dump 和 SHA256SUMS |
| O03 | 新目录/新数据库恢复，业务、AI 页面、文件摘要、会话、Agent、恢复写入隔离 | 通过 | `/home/locode/restore/acceptance_final`，restore-final-results.json；恢复实例中实际多轮 AI 重新返回正确答案；停止后 unit Result=success |
| O04 | 故障自动恢复 | 通过 | 强制终止 Agent，11.094 秒自动恢复，NRestarts 从 0 到 1；随后真实对话正确 |
| S01 | 30 分钟、5 个真实用户代表性操作 | 通过 | 最终 R8：8790 请求，0 错误，1800.419 秒，P95 43.312 ms，P99 54.458 ms |

## 性能结果的解释

首轮请求为 5 个并发登录用户，轮流执行已发布列表、详情、当前用户、项目统计和各自订单修改，每人约每秒一次，8845 次零错误。最终 R8 在此基础上增加原生脚本、SQLite 导出/导入/赋值和流程已办读取：Windows 客户端北京时间 **15:25:45–15:55:45**，8790 请求，平均 16.398 ms，P50 10.144 ms，P95 43.312 ms，P99 54.458 ms，最大 2071.616 ms，错误 0。初段有隔离恢复核验与原生库冷启动，另有合成审批/浏览器核验；不是独占主机峰值容量测试，不含 5 用户并发 AI 推理，也不是生产 SLO。

资源采样每 5 秒读取每个 systemd MainPID 的 RSS/CPU 及主机可用内存/Swap；不等于整个服务 cgroup 或所有 Nginx worker 总内存。日志增长另以相同窗口的文件大小和 journal 字节数计量。

| 服务 MainPID | 采样起点 RSS / 终点 RSS / 峰值（MiB） |
| --- | --- |
| Java 后台 | 694.48 / 751.45 / 752.59 |
| Node Agent | 97.55 / 97.55 / 97.55 |
| Java 定时服务 | 430.77 / 435.77 / 435.77 |
| Redis | 6.56 / 6.73 / 6.73 |
| Nginx 主进程 | 6.78 / 6.78 / 6.78 |
| Vastbase 主进程 | 1916.92 / 1947.67 / 1947.67 |

近似对齐后有 **340 个资源采样点，覆盖客户端约 15:27:17–15:55:42**，未覆盖测试最初约 92 秒。采样期主机最低可用内存 7827.36 MiB，Swap 使用 0，5 个应用服务自动重启计数均为 0；故障演练安排在负载窗口之后。30 分钟及上述 RSS 增量不能用来排除长期泄漏。

日志近似窗口内 Nginx 追加 8875 行 / 1,177,408 字节，包含额外管理/核验请求；Java 后台 journal 渲染文本 533,523 字节 / 2269 行，其余四个应用 unit 没有新增 journal 文本。数据库日志新增 1 条 / 明细 227 字节，包含恢复隔离的刻意负例；其计数分母不等于 5 用户成功请求数。journal 文本字节不是压缩 journal 文件实际磁盘增长。

对时核验发现主机相对 Windows 客户端约慢 **62.6 秒**，主机同时报告 NTP active/synchronized。资源和日志按负载结束后的 3 次时钟采样近似对齐；历史偏差未全程测量，不能冒充毫秒级跨机一致时间。请求时延使用客户端 `performance.now()`，不由两台机器的时钟相减得出。NTP 上游核对归入 OPS-06，保留既有其他应用的对时配置。

定向自动回归合计 **77 项通过**：首装/凭据/SQL 11、元数据与统计 35、真实海量元数据 1、小数与赋值 5、算子安全和业务生成 20、附件提取 5。两条 PDF 路由的本机实际验证另有原生产物证据。没有把重复执行同一个用例重复计数。

## 实际异常与处置

首次订单发布已执行 DDL、返回结果未知。保留原 attempt 后核对数据库，修复大小写/目录标识和默认值比对，再按剩余注释预览完成发布；没有重新执行建表。初始明细表发布修复后一次成功，之后改表复测成功。

工作流旧版业务工件把 direct-call 参数误当 HTTP body，产生一次失败待办；修正到 query 参数合同后发布 v4 并验证完成。旧实例已通过原生管理入口终止为 F，保留失败记录。另用独立合成订单验证 reject=end 分支，流程按本机原生语义进入 F，待办清除，业务仍为 DRAFT，证据为 flow-reject-results.json。无效 PDF、重复唯一键、越权、过期会话和非空库拒绝均为刻意负例，报告不将这些预期错误计为平台稳定性故障。

恢复演练曾因本产品不支持 DBCOMPATIBILITY 创建选项、SET ROLE 需要口令和非初始用户 local trust 限制失败。相应目录/库保留失败记录；仅 complete 回执对应的恢复算通过。

## 外部依赖和验收范围

| 项目 | 状态 | 条件 |
| --- | --- | --- |
| 短信、邮件、第三方 SSO | 外部依赖阻塞，未接通 | 真实供应商账户、回调域名、发信配置和接收人授权 |
| 外部 Git 推送/远端恢复 | 外部依赖阻塞，未接通 | 本次本地 JGit 快照与恢复通过；远端地址/凭据另行提供 |
| 离线内网模型 | 外部依赖阻塞，未验收 | 本次真实 AI 使用既有获授权联网测试模型；需内网端点和模型合同后另测 |
| 长时间/大规模容量、全部算子组合、全部 PDF 和办公文档格式 | 未覆盖 | 本次限定为此实验机、列明的代表性功能和 5 用户 30 分钟 |
| 生产许可/正式证书/异机灾备与恢复回切 | 外部条件待落实 | 不以实验 CA、试用许可及同机隔离恢复代替生产方案 |

所有未完成事项只归入 [operations backlog](../backlog.md) 的 OPS-06；本报告各项状态是证据快照。

## 证据索引

源码侧公开证据归档在 `document/operations/deliveries/loongarch-vastbase-20261022/`，按清单交付脱敏 JSON、日志和截图；部分原始测试记录因包含会话或对话原文保留在私有阶段目录，公开证据索引是交付范围的准据。原始私有阶段目录为 Windows `C:\Users\zhang\Downloads\loongarch-vastbase-20261022`；服务器运行材料位于 `/home/locode/evidence`。原始登录存储、Cookie、模型密钥、密码和私钥不进入公开证据。后台和任务日志可通过 journal 对照上述日期/instanceId/runId。截图应与独立 API/数据库回执合看。


## 验收后追加：租户偏好 R9 修复（2026-10-22）

用户在新建的“交通厅租户”切换时出现“租户偏好保存失败：Application not found: locode”。真实 API 在平台/租户管理员下均复现 code=601。前端 `/sys/person/appSet/locode` 用保留标识保存当前用户的工作台偏好，服务端误将该标识当作必须存在的业务应用；属于原有产品问题，与 Vastbase 方言无关。切换已生效，偏好未保存。

`PersonalSettingManagerImpl.saveUserAppSetUp` 对已有常量 `LOCODE_APPLICATION_ID` 按平台偏好处理，不要求创建虚假的业务应用；普通应用继续校验存在性。入口仍从登录会话取当前用户，未放宽匿名访问或改写他人偏好。

新增 3 项定向回归通过。实验机后台更新 R9 后，真实 Windows Chromium 完成“交通厅租户→乐扣平台→交通厅租户”、每次独立 API 读回及刷新保留；两管理员偏好分离、普通缺失应用拒绝、匿名写入拒绝均通过。证据：tenant-preference-before.json、tenant-preference-after.json、tenant-preference-tests.log、tenant-switch-fixed.png。

本次只替换后台，任务、Web、Agent、Redis 和两库数据保留。后台 SHA-256：`8d23a35e357811790a6aaae3246c41cab64ac032433b2bdb5297eac198075ea9`；旧后台保留 `/home/locode/hotfix-backups/tenant-preference-r9/backend-r8.jar`。原 R8 的 77 项回归、30 分钟负载、重启及隔离恢复证据仍为原窗口结果；没有将其改称 R9 重测。交付包新增 R9 后台覆盖包，安装 R8 基础程序后须应用 R9。
