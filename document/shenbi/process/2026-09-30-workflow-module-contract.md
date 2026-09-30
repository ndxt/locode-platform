# FLOW-GEN-1：流程模块字段与保存契约一致

2026-09-30，关联 VERTICAL-FLOW-001。attempt-17 在流程 validate 后多次 stage 得到“请选择流程所属业务模块”。模型把 moduleId 加到 `.flow.json` 根部，仍无法保存。编辑器 `flow-backend-format.ts`、同步 VFS 和 `FlowDocumentAttrs` 均使用 `attrs.moduleId`，但 locode-flow 技能没有指出归属字段，嵌入式工具还把根 moduleId 投影为包装字段。stage 在解析文档前先 flush，因此只暴露后台笼统提示。契约遗漏与反馈不精确归因高；不能据此解释所有模型搜索/空转行为。

通用修复：技能入口、流程编写指南和 schema 示例明确 `attrs.moduleId`，从实际业务模块目录选择并在编辑中保留；嵌入式 validate/diff/stage 只采用该规范字段，不把根 moduleId 当别名。stage 仅对流程做同步前只读检查，给出 `FLOW_MODULE_REQUIRED`、路径和修复字段；同步后重新读取内容、真实身份和版本再暂存。保留模块授权、同步冲突、版本门禁；不自动选择/改写模块，不新增工具参数、不人工改写样本。

新增 3 项回归修前全失败，修后通过：根部字段/空白/非字符串 owner 拒绝且未调用 flush/stage；规范 owner 仍须同步后重新读取并采用权威 ID/版本；同步冲突仍阻止暂存。原页面同步屏障、只读工具、流程拓扑回归继续通过，拓扑夹具补入规范 owner。MCP 全量 462 通过/1 既有跳过，类型检查和编译通过；10 Skills bundle 与参考契约检查通过。本次全量同时包含 DB-VERIFY-7，不能拆成两套全量成功相加。

真实评测 attempt-17：10:33:34 接续，10:35:02 在一次 TodoWrite 参数恢复完成后使用 ToolSearch，10:35:13 转入 artifact validate，证明 LONGTASK-7 已在真实后续工具选择中生效；不等于全部恢复/压缩验收。52 个完成模型轮 input=1769323、output=3393、cache_read=3978560，未完成轮 usage=null。154185 是最后上下文本地估算，普通工具结果82181、技能参考26697，不能当账单。

一次本地流程 Edit 的授权请求10:38:47.380、单次允许解析10:39:52.882，等待65502ms；observer 已展开根 moduleId diff，允许仅此本地文件，不证明后台保存。10:43:19 由监控主动停止以加载修复，checkpoint02:43:19.210Z，CLIENT_ABORTED，不归为新的用户暂停或网络失败。10:55 独立快照 revision1003，仍5份文档，流程未出现；计划最新hash为e6fe8154e48a638d2ab308431e77b78b7b5db0724e988ae6ca197ff0569c089c，R01～R12检查为空，模型成功标签不采纳为完成。

另只读核对数据库来源：当前唯一 ER 文档 f57f68e259323e623ad0b5e256174a1f 属于数据库模块 TestOnt01_TestOnt01:H2，原生表4_yRNFbJQGeJWUrkck-lrw 已存在；本体所属评测模块的来源范围不含该 ER 文档。metadata ID提取正确，不误判为画布 ID格式问题，不放松 ONT-SEC-502。继续由 Agent 按规范建立模块 ER 成员关系，保留已有表身份且不重建/重放 DDL；评审门禁仅阻塞依赖项。

最终证据使用 attempt-17.evidence.json；progress 是同 Trace 中间快照，不重复统计。修复后真实模型接续、流程后台回读、四页面、剩余API与正反例运行仍待完成。
