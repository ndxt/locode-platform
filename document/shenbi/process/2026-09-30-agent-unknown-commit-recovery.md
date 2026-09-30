# 未知提交回读保护及真实能力反例

范围遵循能力效率审查第10.8节第3项，固定 VERTICAL-001 的15目标、R01～R12不变。

## 已观察问题和通用修复

attempt-28 限定原列表、详情、审批三个页面。四个原页面均有独立原生草稿回读及静态验证，
审批页面的原 stage 提交收到 HTTP500，不能据文件存在认定该事务完成。模型随后请求再次
commit，工具描述与恢复诊断仍建议直接重试。监控维护拒绝了该单次权限请求，未发送第二次
POST；这不是人类用户暂停。模型以真实 `batch_checkpoint` 结束。

原 operation `locode-stage-muo8lcfr-6be95b3e5e3ff` 的独立 GET 回读返回 unknown、result null。
未知不是明确失败，旧 stage 保留，未重放。原生 Redis 连接重置与500仅记录实际异常，不归因
VPN、用户暂停或未经证实的网络故障。

工具现在在初次原生 POST 前持久化 `workspaceCommitPending`。再次调用及服务重建后只 GET
原 operation，要求 applicationId、operationId、transactionId 全部匹配 committed 回执才
收束。缺失、拒绝或身份不符保持未知且不 POST；明确拒绝才清除 pending。已完成 stage
仍返回本地回执。删除活动 `retry-same-stage` 合同，工具描述、诊断、必要 Skill 规则和文档
统一 `read-before-retry`。不增加旧 stage 兼容或人工业务修补。

受影响回归118/118，包含响应丢失、重建、未知/错配/403、冻结字节不变及零额外POST；MCP
类型构建通过。日志 `locode-platform-core/target/workspace-read-before-retry-{regressions,types-final}-0930.log`。
复用此前广泛验证，不重复全仓。真实500之后的修复工具模型抽验仍未进行。

## 真实模型证据

`attempt-28.evidence.json`：37完成请求 input933356、output30774、cache-read3576576；两次
不完整请求 usage=null。没有强制跨检查点续跑；干预1次是上述维护拒绝，不冒充无人干预成功。
最大上下文仍为不同内容/版本的 API 全文与计划，不能按相同工具名声称重复正文可消除。
局部投影缩减不是本批整体token收益。

## 固定业务运行反例

原7个接口发布摘要一致后，以原账号A/B/U执行原接口及只读物理表查询，新增仅两条隔离
`AI_TEST_9d2ca7da` 记录，未新增接口/权限/业务成果。20例完整保留：9通过、3失败、8未验。
零、负数、小数、缺数量、空名称、空用途均被拒绝且物理行数2→2；所有者查询与未授权
查询/创建通过。合法草稿和服务端字段案例因详情缺失三个应为null字段失败（身份和时间
未被伪造覆盖）；提交返回653、仍draft且无流程实例，后续审批/双终态未验。

实际 HTTP Fastjson 转换器两项反例均失败，不能用H2元数据或静态schema替代。修复和
现场回读另记录。原工作流保存的JSON有3节点/2边；native定义只存在 version0 草稿，无
首节点和运行节点，是尚未发布，不能把草稿节点列表为空误诊为保存丢失。

机器证据在 `agent-evaluation/vertical-001/`：`pages-after-attempt-28.json`、
`attempt-28-unknown-receipt.json`、`native-runtime-attempt-1.json` 和
`flow-after-runtime-attempt-1.json`。脚本显式输出路径、未知写入先记账、不重试，并保留
失败与未验。原业务监控保持PAUSED。固定五域和跨域语义仍未完成。
