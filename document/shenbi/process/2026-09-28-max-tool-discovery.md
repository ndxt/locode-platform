# TOOL-DISCOVERY-1：Max 领域工具按需加载

日期：2026-09-28。前置 CONTEXT-5、TOOL-BASELINE-1。

## 现场依据

用户完成登录后，在原应用中创建独立只读验收会话；不重放已完成的 TestOnt01
任务，不修改业务成果。固定提示要求加载 locode-api 和接口契约最小参考，说明
canonical 元数据与动态文档关系，最多 8 次工具调用、禁止业务写入/发布/执行。

基线会话 `session_7e0a6dda-66eb-480a-9dd4-6391d8606de0`，Trace
`trace_5cb6dacd-8319-4e4d-85b6-c46fabea6c39`，模型 `zhipu/glm-5.3`、中等思考。
2026-09-28 13:59:03–13:59:40（Asia/Shanghai），实际工具为 Skill 和
ReadMcpResource 各一次，无写入或权限等待。

UI 当前请求本地估算：system 3,252、工具定义 20,952、message 3,983、tool result
899，共 29,086；工具定义占 72.03%。五项来源为 Skill 入口 2,854、参考 860、
普通工具 39、历史 1,114、未归因 15，合计 4,882，等于 message + tool result。
这些是本地估算，不是提供方逐桶 token 或费用。

仅累计三条 model.turn.completed：input 51,323、output 1,094、cacheRead 31,104。
engine 累计值单列且不重复相加；run duration 36,365 ms。缓存口径不同，不能把
input/cache 混成账单，也不能用一个只读样本推断复杂生成任务的平均成本。

Trace 的 clientBuildId 是 `1485b318a7ae-2026-09-28T03:58:55.434Z`，它是 Vite
启动标识，不能据此断定后续 HMR 模块版本；磁盘 HEAD 当时是 27571c625。

质量未全部通过：回答将 optDesc/fakeData 的层级写得含糊，并把“正式”写成
“已发布”。源码确认 GET 文档读取正式 OptApiInfo，但不以 publishTime 筛选；
应另批修订技能表述并重新验收，不能为体现效率提升而忽略该偏差。

## 实现与边界

从 Mini 提取 ToolSearch 到公共 browser-safe core，删除原重复实现和旧 re-export。
Locode 宿主给领域 RuntimeTool 标记 deferLoading，基础文件/技能/任务工具保持可见。
Max 初始请求只发送基础 schema 与搜索入口；每次最多发现 8 项，激活保留到当前
用户任务结束，下次任务清空。工具仍在真实注册表中，不增加旧名兼容或静态目录副本。

发现只影响模型 schema；执行仍使用原有权限、Skill 就绪及写入确认。显式任务/子任务
工具集直接可用；受策略排除的工具不能通过发现或定向恢复进入执行。模型直接调用
已注册但尚未发现的工具时，先反馈准确 schema 再允许修正后的调用，不先执行。
后台成果验证使用策略内完整工具集合，避免隐去 schema 同时丢失验证器。

本批不实现跨参数语义反循环或跨域运行验收，不把工具发现当作授权。现场比较和
最终回归结果将在本批结束时补录。

## 本批验证结果

新 7 项覆盖下一请求激活、每次最多 8 项、新任务重置、刷新保留、直接调用先恢复、
显式策略隔离、隐藏后台验证器及发现后拒绝写权限仍不落盘。完整 vendor 783/783、
Mini 118/118、递归构建/check、browser check、包公共导出 smoke 通过。
首轮测试与递归 check 并行时，check 内部清理 schema/dist 导致 6 个套件加载失败；
停止交叉运行后全量串行复测通过。这是本次验证调度失误，不归因于 Agent 产品。

同模型/思考档/提示、独立空会话复测：session_c688fac0-d7b0-441a-9ed8-bf60914fa1a3，
Trace trace_2b52512c-7d36-4299-a245-367028525341，14:14:37–14:15:33。
刷新后新 hostInstanceId 为 host_159f4ded-6652-474a-8d59-a51628c5bef4；旧 Vite
clientBuildId 未变，新增 ToolSearch 的真实调用及 schema 缩减证明该行为已加载。
模型用了 5 次工具：ToolSearch 两次、Skill、context_get、ReadMcpResource。
没有业务写入/发布/测试执行；实际路径多出 context_get，不能视作同执行路径的配对实验。

| 指标 | 基线 | 按需工具复测 |
| --- | ---: | ---: |
| 最后请求本地工具定义估算 | 20,952 | 8,709 |
| 最后请求本地总估算 | 29,086 | 59,970 |
| model.turn.completed input 合计 | 51,323 | 64,047 |
| output 合计 | 1,094 | 1,358 |
| cacheRead 合计（另列） | 31,104 | 60,160 |
| UI 运行耗时 | 36 s | 56 s |

工具定义估算减少 58.43%，但额外 context_get 使普通工具结果估算达到 43,451，
所以本轮总上下文和实际 input 反而增加，不能声称总体 token、费用或时延改善。
模型还对基础 Skill/ReadMcpResource 做了多余搜索；回答仍把正式文档核对绑定到发布，
并超过 300 字目标。下一独立批次处理默认上下文投影、技能读取条件与元数据语义，
继续保留运行验收和真实生成质量未完成状态。
