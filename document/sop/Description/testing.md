# SOP 与 Markdown 计划持续开发验证

所属领域：sop。状态：第一期实现已接线，集成与真实试点分别待核定。更新日期：2026-10-16。本文件维护验收矩阵，不预填现场长期模型通过；本期命令、结果、限制由 [执行计划](../process/01-sop-phase-one-plan.md)最终记录。遗留见 [backlog](../backlog.md)。

当前真实试点由用户因GLM5.3额度用尽暂停，HTTP429终态及99消息检查点保留；本次代码提交/同步不改变待验收状态，不自动重试模型或重放业务。用户已明确后续直接在当前master测试，P081–083已合并并在当前源码完成定向回归；无需切到修复分支。服务尚未启动，重新构建的产物与真实启动后的业务验收分开记录。

此前当前分支合并验证：Java53、P083原范围前端128、结构化提问87项分别通过，重叠不相加；后台JAR、3100和8890生产包构建通过。当时5173生产构建在严格检查阶段被既有PILOT-039的144项诊断阻断；合并前后只读CompilerHost逐项对照新增0、移除0，基线证据保留在Temp `locode-pilot-master-merge-20261016`。

用户随后将PILOT-039提升为P2并授权修复。原完整`@shenbi/locode-shell type-check`现为144→0，5173生产构建和3100生产构建通过；strict、exactOptionalPropertyTypes、noUncheckedIndexedAccess仍全为true，原源码/测试及引用依赖检查范围保持，未改tsconfig或依赖声明。相关8包构建/类型检查与Core/Node浏览器边界通过；Core相关201/201、MCP全量1058通过/0失败/1既有Windows符号链接权限跳过。新增18项已计入上述范围，覆盖显式undefined清空、键存在性/结构克隆/指纹、原生正文缺失诊断、零重放及false/0/null投影；不累加作者和独审的重叠结果。证据在Temp `locode-pilot-039-strict-fix-20261016`。构建仍有既有大chunk提示，未放宽类型或包大小阈值；四服务与真实模型保持暂停，以上不替代业务运行验收。

## 验证口径

两个核心同时验证：六因素裁剪的自主 SOP 指导；指定 MD 计划在 IDE 内持续小批、实时本地记录、平台进度保存和刷新/中断原会话恢复。类型/构建、静态内容、HTTP200、旧恢复矩阵或模板可读，不能替代当前浏览器及真实模型验收。关闭页面后台续跑永久不在范围。

自动化夹具归 owning tests/code，运行不固定读取 document。历史终态样本与 unknown 操作禁止为了验收重放；真实写入只限当前授权环境/数据/切片。

## 确定性与浏览器矩阵

| 范围           | 必须核对                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| 指导裁剪       | 熟悉局改简化，陌生/未知有界确认，权限/数据风险增加相关核对；可跳过/关闭，无强制总体/本体                            |
| 阶段关口       | 生成计划时明确需求/设计/开发/验收的适用阶段和人工确认政策；缺失/冲突先澄清，免阶段确认不代替原生写入/发布许可          |
| ER 先设计      | 对应 ER 设计先原生保存并独立回读；按计划/会话中明确的审核策略，再走 DDL 预览和发布；设计变化重新核对，不重建已有表      |
| 文件入口       | 普通 docType=plan 创建/读写/过滤/目录；无独立进度工作台/命令及旧JSON依赖                                            |
| 页面端选择     | 新页面未指定默认 PC；显式双端独立身份/导航分别验收，仅移动按明确要求；编辑原页保留端类型，默认不冒充用户确认            |
| 助手新建计划   | create_plan显式path/source/expectedAbsent，实际plan类型与保存读回成立；同路径拒绝覆盖/改型，pending继续原ID，不重建 |
| 规划并选择本体 | 先locode/SOP裁剪，保留选定本体；reviewed draft与published路径分开，规划不自动授权实施/发布，无通用发布硬门禁        |
| MD语法         | 稳定T01/验收ID、清单字段、重复/缺依赖诊断、自由MD完整读写，不将状态当passed                                         |
| read/stage     | 列候选/全文native基线；过期source拒绝；stage未保存，原commit+独立读回                                               |
| 绑定           | bind/status/detach单工具、root-only；真实selectedTaskIds、scopes映射；空绑定不伪称范围登记                          |
| 内部验收       | requirementSource可读、requirementIds范围、local allocations、真实源/目标verify；未分配/unknown不通过               |
| 本地保存       | 原session完整BatchProgress先存，关键工具/批边界记录，不按token落盘；原pending写前保留                               |
| 运行中追加     | 同 run 下一安全请求只注入一次；未消费消息跨 checkpoint/Stop/error/压缩/刷新保留；回执丢失用原 clientID，不转重复 send |
| DB/ER 选择     | 两轴独立核零/唯一/多候选；多个须会话/计划明确，否则询问；失效/冲突不退首项；零 ER 创建保存回读及原 receipt 防重复      |
| 自动MD同步     | 只替换合法标记执行区，人工正文保留；原生CAS、独立readback后清pendingPlanSync                                        |
| 不确定计划写   | stage提交前存pending；已派发unknown只读原operation，零重放；明确未派发/拒绝单独归因                                 |
| 部分保存       | 工件成功而MD失败仅补计划；MD已committed读回失败继续读，不能重新写工件                                               |
| 人工变更       | 背景/选定任务意图变更先conflict，重读评审/rebind；进展文字不制造完成或删除历史账本                                  |
| 原会话恢复     | 同origin/浏览器存储/app/tenant/user/engine定位原session，用户继续才send；不跨端猜账本                               |
| 所有权         | Web Locks保护同owner plan/session send，重复send拒绝；无Web Locks明确拒绝，非浏览器进程锁不冒充跨端                 |
| 多计划         | 独立会话/进展，正文关联可选；重合工件依native CAS，无全局对象串行承诺                                               |
| 子代理终态     | 已有前台工具卡与小队均按实际 completed/incomplete/failed/canceled 更新；慢存储及密集 delta 不阻塞界面终态，显示终态不冒充持久回执；旧会话迟到事件不进入新会话 |
| 停止与引擎差异 | checkpoint真实停止，暂停不因刷新解除；Mini不支持的send policy明确拒绝，Max/Mini各自验证                             |

源码测试入口：[MCP/Bridge/Core owning tests](../../../locode-www/vendor/claude-lib/test)、[Skills 测试](../../../locode-www/packages/locode-skills/test)、[文件创建测试](../../../locode-www/packages/editor-core/src/create-editor.test.ts)。公开入口变化还须 browser-safe、build/export及 Browser/外部stdio协议检查；构建skipTests不作测试证据。 本仓根 POM 默认 `skipTests=true`，Maven 真实验收须显式传 `-DskipTests=false`，并核对 Surefire 的测试数、失败数和跳过数；默认跳过的 `test` 命令即使 exit 0 也只算编译。

## 真实持续开发与故障恢复

固定实际计划、任务/模型/引擎、平台/环境、身份与授权，至少两到三批穿过两个实际相关领域。每批保存、独立读回/verify、MD同步后继续，不逐批停止或等“继续”。记录完整必需分母和未决项，不能用模型提前最终回答关闭未完成范围。

在模型等待、批间、verify后、工件保存或MD同步中刷新/中断；用户继续原session。分别注入工件响应未知、工件成功计划失败、MD CAS冲突、计划回执未知、MD已保存清pending前中断。核零额外业务POST、手工正文保护、原身份/结果/剩余工作；暂停、维护停止、transport/provider错误单独归因。

清本地存储或更换站点/用户/应用/引擎明确无完整恢复保证；重新核材料不冒充原执行恢复。关闭页面不派发新工具，原已受理操作按回执核，不推断为撤销。

## 本地受控加载核验

维护加载须先核真实主/子运行终态和原生回执，保存原会话及完整文档，确认无待授权、未知业务写、输入附件草稿和未保存编辑；正常关闭页面连接后，逐次实际写入前在同一进程复核四服务零监听与全部原字节 CAS。已知派生子代理状态队列等待必须与未知业务写分别审查，不伪造 IndexedDB 读取成功，不清存储。任何失败立即停止，保留锁、失败回执和暂存文件，依据已知结果另行评审恢复，不重跑原加载器。

PowerShell 的真实文件替换必须先在独立临时文件上验证：`[IO.File]::Replace(source, target, $null)` 在本机 PowerShell 7.6.5 会把备份参数绑定为空字符串而失败，不能只凭脚本语法检查通过；传递实际 null 值 `[System.Management.Automation.Language.NullString]::Value` 已实测替换成功。已有与新增目标分别验证原字节、替换后字节及新增碰撞拒绝；代码加载后再单独执行活动回归、重建、登录/代理及原会话/原生内容保留核验。

## 真实试点与成本

至少两个自然迭代共同观察指导与持续开发，按相近工作项或前后对比记录首个可用成果、人工提醒、跨工件遗漏/返工、MD维护、续接、冲突/unknown、质量和模型/环境费用。条件不一致只报观察；未取得真实数据不宣称净收益或长期压力通过。

采纳率、步骤完成率和Agent墙钟不能代替人工节省；修复、失败和重复测量计成本。无改善先缩提示或停止扩展，历史S0–S4预算/ROI不适用新一期。
