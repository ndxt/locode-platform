# 通用草稿发布工具与真实执行缺口

本批关闭 VERTICAL-PUBLISH-001：后台及编辑器已有带摘要校验的接口/页面发布端点，
ShenBi 的 MCP 仅能保存草稿，导致模型反复搜索工具、重复提交而不能发布。
新增 `mcp__locode_artifact__publish`，覆盖已保存的 API、PageSchema 与移动页原生 ID。
不增加旧工具别名或兼容路径；Gateway 失败反馈旧内部实现删除，嵌入式与 stdio 共用
`executionFeedback.ts`。没有手工补写样本接口或页面。

## 行为与边界

- 默认只读：读取原生发布状态、校验保存内容、再次核对摘要及修订号。
- 明确授权后，携带预览的 `expectedDraftDigest` 确认发布；后端原子校验该摘要。
  嵌入式工具走现有权限通道，stdio 保留显式确认及 Skills 门禁。
- 单次 POST 后独立回读。失去响应但最新摘要匹配可以确认当前已发布状态，回执仍标 unknown；
  不自动重放。错误身份回执、旧摘要或未知回读均不算成功，不暴露旧状态冒充当前证据。
- 当前已发布版本相符时不再 POST。活动目标只来自实际尝试后确认匹配的原生发布状态；
  未确认成功在两种工具传输及活动记录中均标失败。发布不自动完成任务账本验收。
- 静态校验、后台草稿、发布状态和业务运行验收分别记录。流程、本体及 React 源码发布
  使用自身合同，本工具不暗示已覆盖。Swagger 继续由后台 canonical metadata 动态产生。

## 验证与现场

15 项新增回归加既有测试：MCP **536 通过、1 既有跳过**。覆盖预览无写、摘要变化、保存
内容身份、无效草稿、原生作用域头、API/page/mobile 分型、409、响应丢失、错误回执、
未知回读、权限拒绝、错误结果/活动以及编译后的公共出口。包类型/构建、浏览器边界、
10 Skills 检查及契约漂移检查通过。首批三处测试失败是路径夹具遗漏当前 `/locode2/api`
前缀，已纠正；真实只读预览又暴露 Fastjson 省略 DTO 空字段，依据当前原生合同修正解析并
新增反例，已发布摘要仍必须存在。初次调整的类型收窄错误也已修正后构建通过。

隔离全量工作区构建在 web-api 的 esbuild Windows 可选依赖处失败，隔离全局出口检查因
vendor 根依赖链接缺失失败，均不记通过；待主工作区恢复依赖后核对。上一批 e06c51787 的
主工作区全 vendor 类型检查已通过，不能用该结果代替本批加载验证。

32434666e 同步后按 AGENTS 完成 core reactor install、后台 package、58 工作区冻结安装，
本批主工作区完整 build、全 vendor check 及全局公共出口 smoke 均通过。后台 32776/8080、
Agent API 1992/3100、Vite 23820/5173；后台登录、Agent API 代理、未登录 auth 代理 JSON401
及浏览器原 URL 自动鉴权通过。包装命令跳过测试，不列为测试通过证据。

17:28:47 编译后公共 service 在真实后台只读预览审批通过原 ID：静态 valid/0 issue，
修订 1030、原生摘要 23ae8852…、未发布、writeAttempted=false。详见
[预览证据](agent-evaluation/vertical-001/publication-preview-attempt-22.json)。
这是工具服务的后台预览，不是模型实际发布或业务验收。

## 有界复测证据与恢复点

attempt-22：16:47:27 同 glm-5.3/Max/中等思考/子代理关闭接续，运行时 TodoWrite list
提示 No batch scope is registered 后注册 15 个目标；没有把模型的“账本重置”猜测记为根因。
31 个完成轮 input **1878602**、output **2853**、cache_read **2297024**，缓存独列，
中断轮缺失不补零。搜索扩展使工具 schema 4593→17013 估算 token，历史大结果仍在上下文。
未观察新的 file_tree 调用，因此旧结果的 77444 字符不能证明新分页未加载。

16:54:16 监控维护停止，CLIENT_ABORTED；检查点 08:54:16.776Z。
最终 [Trace 摘要](agent-evaluation/vertical-001/attempt-22.evidence.json) 替代同 Trace 进度，
不相加。后台 revision1029→1030、9 成果身份未增加，同意 JSON 内容摘要未变，审批驳回、
四页面及映射仍缺失，R01～R12 的 checks 全部为空。
[独立后台回读](agent-evaluation/vertical-001/snapshot-after-attempt-22.json) 不证明语义完成。

提交推送并完成规定重建/安装/服务检查后，只接续一个最多两目标批次：原 ID 发布通过
接口、原 ID 保存驳回草稿；每项独立回读和账本同步，无进展则保存准确阻碍。
有效进展守卫、五域闭环、六类恢复及同条件成本/质量评测仍未完成。

## attempt-23：真实模型发布与独立回读

17:43:45 原评测会话接续，glm-5.3/Max/中等思考/子代理关闭；Trace
`trace_6fbae366-4c27-47d3-a6a6-72db41b2c0dd`，加载 build
`32434666ea20-2026-09-30T09:40:29.218Z`，registry `fnv1a-70f4d12c`。
TodoWrite 直接 list 找回 15 目标，没有重复注册。首次确认发布被 Skills 门禁要求读取必要
技能后，模型真实预览并确认发布审批通过 ID 322857e86c216686fdae36；17:46:35 独立 native
回读 published，contentRevision1030，draft/publishedDigest 均为
`23ae88523725283be4cf22372724271dc5da989bb03a1b71ff4f503030e1348c`。
这关闭了本工具的真实模型发布缺口，业务审批终态仍 unverified。

驳回原 ID a611b540138b4fd0e3676e 保存并静态校验 0 issue，revision1032，
原生草稿摘要 `1ed80b2dde494c09af4830c489e3e236c73d02caff91912237f2ad622b5a0011`，
尚未发布。后台完整读回 10 个成果，workspace revision1035；全部 R01～R12 保留，checks
仍为空，四页面和映射尚未保存。计划的其它已保存接口仍标 pending、旧唯一性段落和时间
与现场矛盾，需要模型按当前证据修正，不能以计划自报代替后台验收。

模型17:54:01汇报两项目标结束后17:54:24自行进入下一批。17:56:18监控收束，UI17:56:24
显示 Run stopped；不是人类新暂停或网络。最后检查点09:56:23.891Z，42完成轮
input1393737/output25664/cache-read4355392。metadata 未出现终止事件，engine累计usage未知；
中断中 TodoWrite 不补成功或失败。最后本地上下文估算167761、普通工具结果108778；
压缩195749→129574另记，不能推断同条件成本已降低。
7条权限请求在0～12ms内自动解析，UI“已授权”，监控未点击授权；决策范围来源未采集。
最小评测授权最后1项仅在原ID有效草稿确认后按人类原提案实施，7/7独立回读，U/旧角色不变。

见[最终元数据](agent-evaluation/vertical-001/attempt-23.evidence.json)、
[后台完整快照](agent-evaluation/vertical-001/snapshot-after-attempt-23.json)、
[7接口版本](agent-evaluation/vertical-001/api-after-attempt-23.json)及
[账号回读](agent-evaluation/vertical-001/actor-access-after-attempt-23.json)。最终快照替代
同 Trace 进度，不相加。两采集器并行登录同一账号曾使快照全部读失败；顺序重新采集后
10项读回成功，作为观测缺口处理，不归 Agent 生成失败；今后此类采集顺序执行。

## 重复发布预览修复与 attempt-24

复合发布工具保留 external=write 及原权限通道，新增可信的逐入参 observationOnly 分类。
纯预览的五次相同入参/结果触发只读退避；确认发布及未知写入后的回读解除旧只读退避，
不把未执行返回当新证据。新鲜有效预览返回 confirm_publish 的 nextAction 和本轮摘要；
已匹配发布返回 none，失败不建议重放写入。版本检查和后端原子摘要校验保持。

复用 restart-four 日志：vendor 932、MCP 545（另1既有跳过）、Pi 126通过，完整58工作区
构建、类型、浏览器合同及公共出口检查通过。恢复误删 core 后重新补回两个修改文件，
TypeScript core/runtime 强制编译成功、预览守卫15项定向回归通过，日志为
locode-platform-core/target/recompile-preview-guard-final-0930.log。Java core/reactor install
及backend package使用JDK17成功；跳过测试的打包不计测试证据。

attempt-24 是修复前真实模型证据，不能计本修复抽验通过。Trace
trace_a421bcd9-da0b-49cd-9c66-8d538b099ebd，39完成轮input582865/output11599，
cache-read5297792单列。19:05监控维护停止，不是用户暂停或网络故障；检查点
2026-09-30T11:05:23.026Z。原ID驳回接口已独立确认published且摘要一致；创建接口
revision1036的草稿与发布摘要不同，尚待按原ID确认，计划R01～R12 checks仍全部为空。
15目标及12需求分母不变，四页面/跨域语义/业务运行未通过。最终证据与前后快照见
agent-evaluation/vertical-001/attempt-24.evidence.json 及同目录对应文件。

下一独立小批修复运行时批次边界：全局未完成不能覆盖明确检查点，局部结束不能记为
task_verified；之后将预览和边界合并做小规模真实glm-5.3抽验，不扩展样本业务。
