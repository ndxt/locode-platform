# LONGTASK-8 / CONTEXT-13：拒绝的协议响应不进入后续推理与摘要

关联 VERTICAL-PROTOCOL-001、P0-0/4、P0-5。attempt-18 的界面保留了多段无关图片工具自述和 MODEL_MALFORMED_TOOL_CALL；尚无本地图片工具执行证据，不能据此确定提供方根因。源码证实 modelTurn 在流失败后保留部分 assistant 正文及 reasoningContent，旧投影只退出失效的参数恢复指令，失败正文仍可能进入后续推理或摘要。两个真实压缩路径反例在修复前失败：模型摘要输入与本地摘要均含被协议拒绝的文本。这证明投影缺口，不证明它是现场全部循环的唯一原因。

将原 toolInputRecoveryProjection 替换为 modelRecoveryProjection，全部五处活动调用一起更新，不保留旧别名。仅在 assistant 的 partialResponseStatus=error、errorCode=MODEL_MALFORMED_TOOL_CALL 且没有已接受 toolCalls 时，将当前请求中的正文替换为简短失败说明，并删除投影副本中的内容块与推理。说明该响应未执行工具，继续当前任务并回读更早的不确定写入。原始 transcript、UI 和审计不变；成功响应、工具回执、用户需求、其他错误、中断/不完整响应和带已接受工具调用的消息保留。

实际模型请求、上下文估算、手动压缩计数以及模型/本地压缩摘要共用投影。失效参数恢复指令的既有规则仍有效。没有屏蔽工具执行错误、放宽入参校验、猜测工具身份、重放写入、添加业务/提供方特例或人为补齐评测成果。

新增 9 项投影保护回归、2 项压缩回归，并增强已有提供方协议恢复用例，覆盖原始审计保留、错误正文/推理不泄漏、后续合法调用实际只执行一次和正常轮工具选择恢复。测试夹具首次使用了不存在的 reasoning_delta 事件，修正为真实 thinking_delta 后通过；该夹具错误不当作产品失败证据。vendor 完整 77 文件 923 项通过，全部包 check、browser 检查和构建通过。没有改公开 exports。局部文本减少不宣称总体 token/成本收益；同条件真实模型与完整五域验收继续保留未完成。

09-30 同步 0859dd53d 前后独立后台快照均确认 revision1004、6份文档，flow c38161b2654f17c00a2e3b 属于原模块9608a7606877b2452a1cdc，内容摘要07d0ef77dd76a82197b57ca02e3dd3e56e6311dc7883a80df764f512b08a61be。最新回读12:10:00，所有6项成功。流程保存已获后台证据，未验证发布/运行/终态；计划仍原摘要、完整R01～R12且checks为空。队列恢复的精确现场事务载荷未采集，不把后台保存单独当作全部恢复保护现场回归通过。详见[快照](agent-evaluation/vertical-001/snapshot-after-sync-0859dd53d.json)。

服务同步遵循仓库重启流程：验证并停止原8080/3100/5173，core reactor install、backend package、pnpm frozen install成功。首次构建因本机旧centit-database SNAPSHOT缺 makeModifyColumnSqls失败；刷新声明依赖后加载20260930.034015-6并成功，未修改历史接口兼容逻辑。额外显式取消Maven skipTests，MetadataLayersH2Test/TableIndexPublishTest 24项通过；ER相关4文件27项通过。前后台登录、代理与实际加载证据另记在服务恢复记录和后续Trace，构建成功本身不证明现场行为通过。

后续回归标准：同一glm-5.3/Max会话从未知提交回读开始，确认失败片段不再进入出站请求、原始审计仍可追踪；剩余API/页面/本体/跨域映射及正反运行证据完整。若协议再次失败，保留精确参数、错误、恢复及完成轮usage，不能仅凭模型自述声称修复全部循环。
