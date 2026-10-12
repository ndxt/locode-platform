# F09 正式原生验证入口与独立计划接续

日期：2026-10-13。应用 TestOnt01 / Toftxj8v，当前开发身份 UserD（Uuxbgvbt），模块 B15UserD20261010Module。MCP 仍只覆盖 ShenBi 开发能力。F09、B15 总体验收尚未完成。

## 已完成的实现与检查

公共 `mcp__locode_progress__review/verify` 复用原生读取、批量工件验证和计划 projection。review 返回选定目标、需求来源和递归依赖的完整版本基线；verify 重新独立读取，只接受服务器给出的基线，不接受客户端 proof、检查结果或正文。服务器生成的单件计划 stage 仍须显式 artifact_commit。

静态证明记录 checkedAt；提交保护为 `plan-only-cas`，不宣称所有工件闭包与计划一起原子提交。计划完整分母保持，未分配的语义要求仍未验，runtime 和 publication 不从静态结果推导。

[MCP 检查](f09-public-progress-verification-checks-20261013.json)：970 项 / 969 通过 / 1 跳过 / 0 失败；公共包 14/14、打包 stdio 2/2、bridge 21/21，MCP 类型与格式检查通过。SDK 运输方向配对使用 native IO 夹具，不能替代实际平台验收。[Skills 更新](f09-public-progress-skills-install-20261013.json)：85/85，正常 update 成功，doctor 11 current / 0 conflicts。本轮未重新发布 npm；用户已发布 4.1.0 的信息保留。

MCP 最终检查和原失败的完整日志保存在 [压缩包](f09-public-progress-check-logs-20261013.zip)，[逐件摘要](f09-public-progress-check-logs-20261013.json) 与原 TEMP 日志一致。

## Test Center 冷启动修复

首次挂载曾早于 native bootstrap，目录为空且用例恢复报“工作区初始化完成前，无法单件重载原生正文”。改为等待当前 VFS/应用自己的共享只读 readiness，再读取实际 VFS 树和正文。首次修复曾借用无应用标识的全局 in-flight Promise，A 的完成或失败会提前结束 B 的等待；新增回归复现后，已改为应用范围的 adapter 读取。

[定向检查](f09-cold-start-readiness-code-check-20261013.json)：Test Center 13/13、宿主 76/76、editor-ui 类型检查通过。Shell 类型检查仍有 148 条跨包诊断，新 verification 文件和本次 hook 无诊断；AppShell 套件 176/193，17 项失败不计通过。[完整 editor-ui 检查](f09-cold-start-editor-ui-full-check-20261013.json)：755/782，27 项失败与正式 753/780 基线逐条相同，新失败零、新增两项通过；源码摘要保持。整包仍未全绿。

六份完整原始日志保留测试失败 DOM 的空格和尾空行，未格式化或修改摘要；以 [原始日志压缩包](f09-cold-start-logs-20261013.zip) 和 [逐件摘要](f09-cold-start-logs-20261013.json) 随仓库保存，本机原 `.log` 文件仍保持。

[现场恢复](f09-cold-start-readiness-ui-20261013.json)：普通 reload 后自动恢复登录，Test Center 目录正常，LIST 原生两条历史 passed 用例可见。一次“刷新用例”的完整请求窗口只有一次目标 contents:batch，零统计 PUT。整个首次 reload 的 CDP 缓冲曾截断，不声称该完整窗口的零写入。没有重新执行用例，延迟 bootstrap 的时序由宿主回归验证。

![测试中心现场](f09-cold-start-readiness-ui-20261013.jpg)

## 独立原生需求与计划

新需求 docId `f779834f2ae34d04a2ec220ef4014069`，docType=requirement；新计划 docId `0d53504c61dc4d5fbf4488e36818b2cf`，docType=plan。两者位于 `/B15_20261010_UserD/`，名称分别为 `B15_20261013_F05_F09_acceptance_requirements` 和 `B15_20261013_F05_F09_acceptance_plan`。

原需求 REQ001–009 的完整原文保留；新来源声明 16 项，scope `B15-F05-F09-20261013` 保留五目标：来源、LIST、CREATE、列表页和表单页。首次规划只登记 pending，knownIds/rows 为空、sourceReady=false；正式 source 验证尚待载入 16 项，不能手写证明或借用旧计划。

[创建与初始化](f09-scoped-plan-create-result-v2-20261013.json)：434/434，三次初始 commit 各一次 completed、replayed=false，workspace revision 依次 1137（需求）、1138（计划）、1139（pending 初始化），零重放、零测试/模型调用。新正文、类型、模块、目录和计划生成块独立完整回读。旧需求及两旧计划、四工件完整定义/用例/lastRun、DB 三层、未选文档/树节点全部保持。

[浏览器完整读取](f09-scoped-plan-browser-read-20261013.json)：正常文件编辑器打开同一 docId，8713 字符正文与最终 native stdio source 精确相等，SHA256 `e8ecdf9e807db9f8ca5a6e41747a82ddca9c5ed005c6d634f513a17b04f8f5f8`。这是同一计划的读取，不能替代 Browser Runtime 发起的正式 verification。

## 保留的失败与下一步

- [首次预检](f09-scoped-plan-preflight-20261013.json) 误走普通文档 GET，PAT 返回403；改用正式 contents:batch 后，[v2](f09-scoped-plan-preflight-v2-20261013.json) 76/76、零写入。
- [首次创建预览](f09-scoped-plan-create-prepare-20261013.json) 误解 artifact_diff 的内层应用封装，stage/commit 前停止；[v2 预览](f09-scoped-plan-create-prepare-v2-20261013.json) 104/104、零 stage/commit 后才执行创建。
- [首次正式验证预检](f09-scoped-plan-public-api-prepare-20261013.json) 把文件树摘要当作含单件版本的响应，46 项中版本断言失败、零 stage/commit。原生 contents:batch 的单件 item 才提供 nodeRevision/contentRevision；正在修正本机接续 helper，未修改公共文件树合同或原生计划。

下一步依次执行来源/API 和页面依赖的正式 review/verify，审阅并保存单件计划 stage；随后按新鲜 acceptancePlan 分别一次执行两 API 的原四用例、提交真实结果进度并独立回读。12 项未分配语义/未来证明要求、Browser-origin、重启、普通账号和审批终态继续保留未验。
