# 新会话执行必要与高收益计划的首个提示词

将下面全文作为新 Codex 会话的第一条消息。该会话在原仓库接续已有运行，不新建 ShenBi 会话或评测资源。

```text
请在 D:\projects\centit\locode-platform 继续 Agent 效率评估，只执行必要或预期收益高的工作。

先读取根 AGENTS.md、locode-www/AGENTS.md，以及：
1. document/shenbi/process/check-1003/acceptance-priority-plan-20261004.md
2. document/shenbi/process/check-1003/runs/local-20261003-143730-6fb2/priority-plan-checkpoint-20261004.json
3. 同一运行目录的 run-manifest.json、quality-summary.json、handoff.md、normal-gateway-source-repair-review.json
按需读取原 acceptance-plan.md、requirements-and-cases.md 和该段引用的真实证据，不整批重读历史 Trace。

保持原 runId local-20261003-143730-6fb2、tenant Tydmpovh、application SC6FB2、module TUU-VzJYL-_uUWQzXXau7A、resource KIjh8CsqOwq93LPR6eux4w、business schema shenbi_check_1003_6fb2。
复用原 ShenBi session_807780bc-3751-4960-8a42-c8124ebbd9c6 和 18 项持久账本；Max/zhipu/glm-5.3/anthropic/medium/原生 thinking 开/子代理关保持不变。
所有 HTTP 访问使用 localhost，不能改用 127.0.0.1。保留当前 localhost:5173/?id=SC6FB2 标签及未保存内容，不能直接 reload/goto 重建原会话。

马上执行 P01，随后执行 P02，不在本轮编计划后再停下来询问是否继续：
Gateway 应用 ID URL 修复已提交并推送为 2ebdd5edbd5e93ee5398789bc05d47f02ec403d2；15 修复文件通过独审、后端 24 用例、applications 全包 236 用例、类型与格式检查。先核当前 HEAD、15 文件 pins 和其他任务脏文件，不重复测试或提交已交付内容。
新 89 项源码清单尚未部署，历史运行来源仍为 08b3dffef067a5e0f6640bd5e1085a097232a90e/74 项。不要把工作区源码摘要当运行加载证据。
先取原 session 的新鲜 idle、模型/工具/许可/写者无在途证据，再核实际 8080 后台 PID、JDK17、local-mysql 和原私有配置。仅停止正确后台，按仓库规定依次 core/reactor force install、后台 force package、locode-www 根 pnpm install --frozen-lockfile，全部成功后才隐藏启动。
复用原配置和原 managed key；凭据只在内存，不输出/哈希秘密配置，不改默认数据库或 app home，不启动已移除的 5180 IM。
已有 15 文件 builder、start/key-wrapper v02、8GET readiness v02、C01 v04 提案路径与 hashes 在检查点中。先读核这些文件，填当前真实 HEAD/PID/Stop 回执/新鲜 idle，再释放实际 Go；prepared-only Go 不能直接执行。优先复用，不新建采集框架。
部署后核新 JAR/嵌入 core/三个受影响 class/运行身份、登录与 IDE/门户代理、实际依赖链接及受影响文档模块。生产前端未改，不全包重建或重做八模块矩阵。8GET readiness 不调用普通业务 Gateway/run/fake，不启动流程实例。

P02 只补受影响 T05/T06 的当前 canonical、ApiDocView、消费端 OpenAPI 与 MCP 同源证据：
T05 1a8ad73070a8256a1e2db285ac8c7737 revision142、发布摘要28d802144046b7bfcb1a6c65057615d9ebbfa09bc34364dcd74a00a17c60db81；
T06 94b84e417d5f revision143、发布摘要fba7097f99046495cf6b0e28bd6508d33f03bb2c455213b543a7bc0c43d61898。
普通地址应分别为 /dde/gateway/SC6FB2/sc6fb2/requisition/detail 和 /dde/gateway/SC6FB2/sc6fb2/approval/detail；保留完整 route，run URL 合同不变。
canonical 顶层 extProps 是当前权威；不能重加旧嵌入编辑器副本强制同步媒体字段的错误断言。按每个入口当前权限合同检查，U 可读同租户文档不等于业务越权。复用未受影响的 fake/权限/DB 证据；最新 revision 漂移失效的必要层仅定向重验。

完成 P01/P02 后按 P03 有界定位真正阻止作者生成的公共故障。先读真实参数与回执，不把界面图片 400 一概当根因。诊断 20 分钟仍无明确依据就保存阻碍，不长期扩展。只修最窄、可复现的通用问题；有相关修复/合同改善才做一次 1 目标、最多15完成普通模型请求或10分钟的真实抽验。连续3次无变化 Skill/读取则提前收束。
T09/T12 已定向调整仍失败，T13/T14/T15 无变化 Skill 循环，T11 收束未完成。没有相关技术变化，不原样重新派发这些失败批次，不换模型或新 ShenBi session 绕过身份。Codex 负责通用代码、观察、夹具与只读诊断；业务本体/表/API/流程/页面/映射仍由真正 ShenBi 生成，不能手工补业务 JSON/SQL 凑通过。
已有 T03/T04/T07 若当前核对显示可独立发布/验收，可以直接推进这个有收益的小批次，不必等待所有生成问题解决。首个 max_tokens 且没有作者工具进展时停止扩展，不连续重发同一超长 JSON。T08 既有定义/节点版本绑定、agree/B 回执及错误响应缺口仍需解决，不能以 DB rollback 推断流程已回滚。

后续 P04～P06 中，只有依赖失败生成的新派发须满足相关通道改善门；已有成果的独立发布/验收不等待 P03。首次提交前必须有已发布 T14 与实际可解析的办理页/上下文；节点“不指定”合法，页面可由待办类别逻辑选定，不能强制 node.optCode 一定填 pageId。节点业务操作页参数与最终导航分别核对。首次 pending 绑定错误时保留原任务修依赖，不决定、不重提、不追加第三实例；两条正向流程同意/驳回各一次，页面和 API 共用动作证据。

保留原15目标/12要求/41子检查/20原生例/7API/4页面/11字段/预期2实例分母。当前6/41子项及11字段存储维度通过，不等于父项全通过。保留 native账本状态漂移、缺inspect/checkpoint超限、历史unknown和成本覆盖缺失。prepared、草稿、发布、fake、测试通过不能相互冒充。
若公共故障无改善，收束依赖生成，交付 P07 当前完整未完成报告，不宣称原计划完成。仅新增真实Trace时增量采成本，不重复封装57条旧成本或推算缺失usage/总节省。

每完成一段就提交明确相关文件并尝试推送原origin，推送失败不影响继续；不force push、不改远端、不无限重试。保留 document/delopAndVersion/process/task-histories.md 与 document/metadata/process/task-histories.md 两份无关修改，不读取或纳入本任务提交。
持续给简短进度，完成已经授权的可执行工作；只在确实需要新的业务决策时询问。
```
