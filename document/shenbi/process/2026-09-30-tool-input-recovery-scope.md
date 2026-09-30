# LONGTASK-7：工具参数恢复指令按轮生效

2026-09-30，关联 VERTICAL-RECOVERY-001。五域评测 attempt-16 在创建本地流程后反复调用本体草稿生成工具，尚未推进后台保存。原生 ONT-REV-702 设计评审门禁是有效拒绝，不应绕过。

metadata Trace `trace_5ef313fc-58d7-4bb6-bdc6-8bccf5e4b193` 记录四组 TOOL_INPUT_SCHEMA_INVALID 定向恢复，每组只有一次重试并随即 recovery_completed，涉及 transition_draft 两组、approval_draft 两组；错误字段和 inputHash 不同，不能称同参数重复。完整工具集在恢复后实际还原，问题并非运行时持续锁住工具集。源码 QueryEngine 仍把包含“Only the rejected tool is available / Do not switch tools”的临时 user 消息提交给后续正常轮；模型也可见这段历史限制。该泄漏事实归因高，它对现场循环的贡献有证据，不能证明所有错误调用均由它造成。

修复由通用 model-facing projection 按当前 recoveryGroupId 选择临时指令。持久化 transcript 保留原指令和诊断，正常轮与新恢复运行排除旧指令；上下文测量使用相同投影。压缩保护当前活跃指令，模型摘要和本地摘要均不继承失效指令。没有应用 ID、业务规则、审批绕过、兼容别名或人工样本成果。

验证：工具输入及压缩定向 35/35，通过修复后业务门禁仍失败但可转入其他任务工具、恢复旧会话不会重新限制工具、两种压缩摘要不继承旧指令；vendor 全量 76 个文件 912/912。core/node 编译及 browser-safe 类型检查通过。真实 glm-5.3 接续另采集，不以脚本模型或构建代替五域语义与运行验收。

10:09:28.209 检查点对应监控主动停止以诊断/加载修复，UI CLIENT_ABORTED 的“Stopped by user”标签不归为新的用户暂停或网络失败。20 个完成模型轮 input=481738、output=7031、cache_read=1465600，最后未完成轮 usage=null；缓存、累计 engine usage 和账单分别处理。10:06:23 监控展开本地流程 Write diff 后单次允许，仅该流程文件，不扩大账户或平台权限。确切 requested/resolved 区间见 attempt-16.evidence.json。

10:27:31 独立后台快照 revision1002，仍只有计划、本体、3 个 API，身份及摘要未变化；R01～R12 完整但 checks 均空。本地流程 c38161b2654f17c00a2e3b 未在后台目录确认，恢复须先核对本地文件和目标 ID，完成 validate/stage/commit 与独立后台回读，不重放已有提交。证据 snapshot-after-attempt-16.json 与 attempt-16.evidence.json；progress 文件只作中间快照，不重复累计。
