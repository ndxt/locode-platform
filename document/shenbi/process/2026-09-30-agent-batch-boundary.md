# 有界批次运行时边界

全局账本的自动完成提醒曾在模型汇报小批结束后继续派发下一批，attempt-23/24必须由监控维护停止。
现在根Agent可通过TodoWrite.checkpoint请求明确检查点：两引擎在该调用完成和验收反馈持久化后
返回batch_checkpoint，同一响应的后续工具逐项记录未执行。既有完整工具组保留，无悬空tool call。
账本保留checkpoint理由/时间、完整目标/需求和未知保存状态；不设置全任务settled或task_verified。
仅新用户send解除执行边界，重建runtime本身不会续跑。未指定检查点的任务继续原全局验收规则。
默认提示、渐进工作流及两引擎README同步合同；CHECKPOINT_READY文字不当作执行边界。

回归：Max定向54项通过（边界夹具更新后其边界/检查点17项复核通过），Pi17项通过。
组合夹具保留15目标/R01～R12空checks，确认同轮排队工具零执行、局部完成与全任务分离、
跨runtime重建后新send只接续指定下一项；既有批次测试同时覆盖无限定继续、未知写入回读、
需求未分配、依赖阻碍和暂停。core/runtime编译及Pi类型检查通过。日志在target/batch-boundary-*。
首个夹具缺revision及Pi非活动工具名错误均在真实模型调用前修正，不计运行时失败或模型质量。

20:57:10～20:57:52真实glm-5.3/Max/中等思考/子代理关闭抽验，Trace
trace_c14af5db-bf3e-4379-a1ab-dd34886ffdae。使用真实原生发布工具实现与隔离内存传输：
预览→确认→独立预览回读→checkpoint共4模型请求，纯预览2次、POST恰好1次；完整15/12
账本保留、全任务未settled，返回batch_checkpoint。无生产后台/样本业务写入。
completed usage input4159/output1236/cache-read10752；缓存单列，不外推整体节省。
这是通用预览/边界的真实模型抽验，不替代固定五域15目标/R01～R12业务质量、六类恢复矩阵
或同条件成本评测。来源为f5aff28ea加本批未提交源码，脚本直接加载源文件，不能用commit证明
已启动Web服务加载。证据与可复执行脚本在agent-evaluation/runtime-boundary-001/。

下一小批按attempt-24真实排名处理Read重复全文：旧diff已有减量不重复改写；本轮后台API只读
测量ref.raw为空，未发现重复原生正文，不为该假设增加代码。继续检查相同Read返回的上下文投影。
