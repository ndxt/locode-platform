# VERTICAL-001：动态接口版本及账号验收证据

截至北京时间 2026-09-30 13:01，五域评测仍在执行，未通过完整验收。本批只补独立采集器和证据，不改运行中引擎/技能、不代写样本业务、不发布或授权接口。完整需求 R01～R12、7 个接口、4 个页面及其它成果分母保持不变。

## 后台版本及接口契约

[工作区快照](agent-evaluation/vertical-001/snapshot-attempt-19-progress.json)确认 revision1009、8 份文件：原计划、本体、5 个接口和流程。原 ID 流程摘要仍为 `07d0ef77dd76a82197b57ca02e3dd3e56e6311dc7883a80df764f512b08a61be`；计划摘要 `e6fe8154e48a638d2ab308431e77b78b7b5db0724e988ae6ca197ff0569c089c`，唯一需求清单的 R01～R12 checks 仍全部为空。

新建[接口采集器](agent-evaluation/vertical-001/api-snapshot.mjs)每批最多读取 3 项，按 7 个预分配 ID 回读 canonical 参数/返回结构、原生静态验证及动态 `/dde/meta/{optApiId}`。先后读取 `/dde/info/publication-status` 的草稿/发布摘要：只有前后版本稳定、最新草稿与发布摘要相同且动态文档 ID 一致时才比较元数据。未发布、缺失或并发变化保持未知，不给一致性通过。

| 接口 | ID | 当前证据 | 字段说明缺口 |
| --- | --- | --- | --- |
| 创建草稿 | 6367092985e478d8bb1ac7 | 已发布、版本稳定、静态验证通过；params/requestBody/responses/optDesc/fakeData 与动态文档一致 | 0 |
| 我的列表 | 6ee970ec815ef310114b71 | 已发布、版本稳定、静态验证通过；已声明字段与动态文档一致，未声明 requestBody 保持 null | 14 |
| 申请详情 | d6f05a9de92ef7e83de493 | 已发布、版本稳定、静态验证通过；已声明字段与动态文档一致，未声明 requestBody 保持 null | 9 |
| 审批详情 | adba441d42e44a31fbc274 | 草稿已回读、未发布、静态验证通过，发布比较未知 | 0（此前 2 项已由 Agent 补齐） |
| 提交 | 22d3b27f0db265df9ea2ed | 草稿已回读、未发布、静态验证通过，发布比较未知 | 0 |
| 同意 | 322857e86c216686fdae36 | 采集时后台尚未确认，Agent 正在生成 | 未知 |
| 驳回 | a611b540138b4fd0e3676e | 采集时后台尚未确认 | 未知 |

数据见[接口快照](agent-evaluation/vertical-001/api-attempt-19-progress.json)。字段说明检查递归覆盖 properties/items/anyOf/oneOf/allOf；HTTP 400 以上声明单列，不能据此判断 HTTP200 内的业务错误合同。契约配送一致并不证明实现语义、fakeData 真实性、MCP 可见性或实际执行通过。MCP 工具端点按调用者权限过滤；当前观察账号访问已存在的 5 个接口均 business403/HTTP200，不能与文档正文差异混为一谈。

## 本体诊断修正

[原生本体验证](agent-evaluation/vertical-001/ontology-attempt-19-progress.json)于 12:30:49 确认文档 `e5f877d1feff1d3a29ea15351255e281`、ontologyId `veEquipmentRequest`、draft version15/base14、摘要 `0b2f36673efec988df25e209d10aae97bf58bb2159542d82826ac516f15fa322`。`diagnosticValid=true`，来源范围错误 ONT-SEC-502 未再次出现，仍有未绑定实现及 inferred 引用警告。

当前源码 `ApplicationDocumentManagerImpl.listDocumentJsons` 按应用和类型取文档，并未过滤 moduleId。因此此前“ER 文档不属于评测模块造成来源错误”的候选解释不能作为已确认根因，也不需据此新增业务 ER 副本或绕过范围。相同本体摘要在旧后台曾出现来源错误，准确版本/因果链尚待核实。结构和来源诊断通过不代表本体评审批准、发布、采用映射或语义验收；ONT-REV-702 设计评审门禁仍须遵守。

## 账号及权限阻碍

[账号采集](agent-evaluation/vertical-001/actor-access-attempt-19.json)分别使用已有 UserA/UserB/UserU 的内存隔离 token，三次登录均核对了真实 userCode。原生只读 `/dde/run/6ee970ec815ef310114b71` 三次均 business403/HTTP200，未创建测试记录；MCP 单接口发现同样被拒。

[权限快照](agent-evaluation/vertical-001/access-policy-attempt-19.json)读取原生 `/sys/power/userRole/{userCode}`、`appRole`、`roleUser` 和 `/rolePower/target/A/{optApiId}`：

- UserA：既有角色 `Rt1nu6k7tu`，仅 1 名成员；UserB：既有角色 `Rpw57xz326`，共 3 名成员；UserU 无显式角色，两角色均不含 UserU。
- 5 个现存评测 API 均无目标角色授权；另 2 个缺失目标返回 404，保持未知，不能记为零授权。
- `DoApiController.judgeUserPower` 在无角色配置时只放行应用开发人员/租户管理员。A/B 的拒绝与该机制相符；这不是账号登录失败，也不证明 UserU 越权验收通过。

当前固定输入 R01 要求保留权限，R12 明确“不创建账号或扩大系统权限”。只挂起权限依赖的真实运行/MCP/页面操作验收，继续生成及只读核验。需要先给出精确授权差异、检查角色其它成员和新接口门禁，再请求人工确认；不扩大应用开发权限、不放开匿名/全登录用户、不改原业务授权。新权限不是通用运行时修复。

初版账号采集器误把 `service.runGateway` 的开发工作区权限检查归为登录失败；已改成隔离登录及原生运行端点并重新采集。这是观测工具错误，不算 Agent 登录故障。证据不保存账号密码、token、业务行或无关角色成员身份。

## 执行与成本边界

当前 session `session_c58509ab-83b9-4dc4-8dce-7922e80c36cb`，Trace `trace_7cdb539f-9f5d-4afb-991b-1c6a179baa9c`，Max/zhipu glm-5.3/中等思考开启/子代理关闭。12:20:18 接续一次，未重放原任务；加载 build `0859dd53d335-2026-09-30T04:10:44.774Z`、registry `fnv1a-110559d0`，磁盘 HEAD e6339621e 不自动证明每个模块已加载。

12:58 metadata 快照有 25 个完成轮：input671944/output22739/cache_read2950784；失败轮 usage=null，运行结束事件仍 null。最新 progress 文件随继续执行更新，最终文件替代同 Trace progress，不能相加。12:52:15 UI 自然压缩估算 192234→127097，有减量，但不是故障注入或语义保留验收；工具参数及结果规模尚缺逐项证据，不能仅凭同名调用断言重复。真实任务首轮未完成，不能与不同任务/加载版本计算总体节省。

普通评测文件 Write/Edit 的授权均为单次，提示、文件及时间按 UI 与 metadata 请求关联留证，未选择本会话全部允许。原油料任务监控仍 PAUSED。当前后台16852/8080、Agent API34560/3100、Vite14268/5173 正常监听；未在运行中刷新、重启、热改引擎或进行 VPN 操作。

## 本批验证及下一步

`node --test document/shenbi/process/agent-evaluation/vertical-001/contract-verification.test.mjs` 5/5 通过：同源配送不冒充语义/运行成功、变更/并发失效、身份不匹配、缺失与 null、不遗漏嵌套描述。采集器均实际只读执行，未知保留 null。新增采集代码未改产品，因此无需重启或重复全量产品测试。

继续由 Agent 完成同意/驳回、4 个页面、五域映射与计划同步，核对缺失说明及业务错误合同；实际账号权限与本体评审阻碍以具体差异请求人工处理。完整 R01～R12 正反例通过后再进入恢复故障注入及同条件 Max/Pi token/质量比较，随后推进模型路由、并行和 worker。

## 14:12后续检查点

13:01权限和服务状态保留为历史。用户已明确批准最小评测授权，13:51独立写入/回读确认5项现存接口授权，B新增专属角色Rm43txdi43仅本人，U及原权限不变；同意/驳回仍等待草稿。13:54A只读列表business0、B/U拒绝，不证明所有者过滤或流程终态。说明存储预检已完成44项后端、12项静态及61项同步回归；真实无效请求为明确validation拒绝，草稿hash及revision1009未变，旧SQL请求安全恢复未通过。

完整重建/冻结安装后当前服务后台3028/8080、Agent API2572/3100、Vite15828/5173。14:00:33同session恢复attempt-20，原模型/设置不变；14:12仍未结束，无关图片工具及stage失败保留为未验根因。详情见[交付记录](2026-09-30-api-description-preflight.md)。用户本轮要求重新评估剩余工作收益，建议把工具结果归因/减量提前、限制真实评测规模、将路由/并行/完整worker改为条件投入；见[计划10.3](2026-09-28-agent-capability-efficiency-review.md#103-剩余工作的收益复审与建议调整)，建议调整尚不视为原验收项已完成。

14:18:12该轮因接口说明工具params.paramIn输入非法停止，工具未执行；14:24最终独立快照revision1013、9文档确认同意已保存未发布，6接口草稿中5已发布且配送一致，剩余驳回/4页面/映射/运行未完。同意第6项授权已按原批准范围执行并回读，1项等待草稿；不把同意保存宣称为旧队列所有保护已验。最终Trace替代progress，详见[最新恢复点](2026-09-30-api-description-preflight.md)。
