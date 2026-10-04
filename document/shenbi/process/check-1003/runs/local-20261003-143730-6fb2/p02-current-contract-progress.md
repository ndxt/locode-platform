# P02 当前两 API 合同子层完成

原运行 local-20261003-143730-6fb2，本段 I113（Codex）。复用原 ShenBi session、18项账本、Max/zhipu/glm-5.3/anthropic/medium/原生thinking开/子代理关；P01已提交并推送原origin：656b4baf9459a7d7eb937ee23d547d6508d7b988。实际加载源码仍是构建HEAD 346a7106c4da07d75e45e17b4303d21f8cd80b2b 的89项清单，记录HEAD可随证据提交变化。

实际50 GET已封存，没有重复HTTP。T05 revision142 / digest28d802144046b7bfcb1a6c65057615d9ebbfa09bc34364dcd74a00a17c60db81；T06 revision143 / digestfba7097f99046495cf6b0e28bd6508d33f03bb2c455213b543a7bc0c43d61898。canonical完整DTO、publication、D/A/B/U ApiDocView、MCP full及完整catalog均双读稳定，canonical顶层extProps权威，旧编辑器副本不要求同步媒体字段。

| 目标 | 保留的完整route | 普通Gateway地址 | 当前合同子层 |
| --- | --- | --- | --- |
| T05 | /sc6fb2/requisition/detail | /dde/gateway/SC6FB2/sc6fb2/requisition/detail | canonical/发布摘要、四角色文档/OpenAPI、当前MCP同源通过 |
| T06 | /sc6fb2/approval/detail | /dde/gateway/SC6FB2/sc6fb2/approval/detail | canonical/发布摘要、四角色文档/OpenAPI、当前MCP同源通过 |

run URL仍为/dde/run/{原API ID}。T05 MCP按现授权送达D/A、拒绝B/U；T06送达D/B、拒绝A/U。四角色同租户文档均可读是当前入口合同，不能据此判断业务越权。角色成员复用原稳定证据，目标grant/目录/工具当前双读；未重跑权限矩阵。

首份proof把未声明response example强制要求存在，导致八个文档media gate false；消费端实际正确省略example。原采集器/proof及false finding完整保留，离线重判仅要求已声明example精确同源、未声明保持缺席，GET requestBody未声明→ApiDocView null/OpenAPI缺席合法。schema精确一致、官方完整OAS3.0.3 metaschema和5个有界absence/negative controls通过，没有新增HTTP或业务修补。

图/defaultParams/fakeData及response schema/example-presence与真实pre-media完整DTO一致，因此保留原fake/payload/零scope写入行为证据的适用性；这是历史行为复用，不是revision142/143新执行。P02没有业务Gateway/run/fake、SQL、publish、授权写或流程实例。

整项C01、7API、15主目标、12要求、20原生例、4页面仍未验；既有6/41子项和11字段存储维度保持，15/12/41/20/7/4/11/预期2实例分母不变。原账本状态漂移、缺inspect/checkpoint超限、failed/unknown/预算超限及成本覆盖缺失保留。成本57冻结I108字节不变，完整usage/总节省仍null；当前干预I113=103Codex+10human，仅登记新增Codex观察，不回填旧成本。

下一段P03只做20分钟有界公共故障诊断，有相关修复或可观察通道改善才派发一次真实抽验；已有T03/T04/T07成熟成果可独立推进。完整证据与离线重判refs见[p02-current-contract-review.json](p02-current-contract-review.json)。
