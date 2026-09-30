# VERTICAL-001：独立五域切片

这是开发环境中的合成评测需求，不替换或追加油料仓库系统业务规则。固定输入为 `prompt.md`，完整一级分母 R01～R12；子验收项需逐项保留，不以一级通过数隐藏未测边界。Agent 生成成果，监控只独立核验，不手工补齐业务实现。

首轮：Max / zhipu glm-5.3 / 中等思考 / 思考开启 / 子代理关闭。2026-09-28 20:03开始运行，实际设置以浏览器、Trace 和加载证据为准；不预填成功率或成本收益。namespace VE_20260928；新增原生 ID 将在 Agent 保存后记录。异常、监控干预与逐次接续见 `observations.md`，不计为未经辅助的一次成功。

分层判定：本地结构、后台草稿与回读、元数据/DDL/发布、跨域引用、真实 API 与页面交互、流程和业务终态。固定正反例包含合法保存、0/负数/小数/空白、身份伪造、本人/审批人/越权查询、重复提交、自审、双终态、重复办理和终态禁改。动态元数据与 MCP 消费同源单列。

独立验收器只消费 Agent 保存的实际成果，读取版本并调用隔离测试数据，不生成业务 JSON、写实现或伪造审阅。账号从仓库已有测试环境说明读取且仅在内存使用；不将凭据写入提示、Trace 采集输出或证据。结果未知先按已知主键回读；测试记录保留。

执行证据只累计 metadata Trace 的 model.turn.completed usage，缓存单列；失败/压缩/中断缺失 usage 为 null。磁盘 commit/hash 不自动证明浏览器已加载；保存实测 registry/build/输入资源证据。首轮只建立质量/效率基线，不能与此前不同任务的只读探针比较节省比例。

`inspect.mjs` 仅采目录；`snapshot.mjs <output.json>` 每批最多3项独立回读新增评测成果，保存真实ID/内容hash和需求登记分母，不保存业务正文。该快照不是语义或运行验收。`protocol-probe.mjs` 是一次55秒上限、无历史的合成工具协议诊断，永不执行返回的工具；其adapter usage与任务完成轮统计分开，不代表任务质量。

`capture.mjs <metadata.jsonl> <output.json> [其它日期的同名metadata.jsonl...]` 显式合并跨UTC日期的同一Trace，拒绝detail、不同Trace和重复路径；最终文件替代该Trace的progress快照参与统计，不把多份快照相加。

`ontology-snapshot.mjs <output.json>` 对Agent已有本体执行原生独立验证，保留真实身份、前后版本检查、元素ID与后台诊断，不写业务实现；诊断通过也不代表语义、发布或运行验收通过。

`api-snapshot.mjs <output.json>` 保留 7 个 API 完整分母，读取 canonical 元数据、静态验证、动态文档及原生发布前后摘要。只有身份/发布/摘要稳定才比较配送一致；未知语义和运行验收保持 null。`contract-verification.test.mjs` 为该判定提供 5 项边界回归。

`actor-access-snapshot.mjs <output.json>` 验证已有 A/B/U 的隔离登录，再调用 MCP 发现及原生只读列表；不通过开发工作区工具代理业务身份。`access-policy-snapshot.mjs <output.json>` 只读角色/成员数量/目标授权，不保存无关成员身份。两者均不创建账号、不改权限、不保存凭据/业务行。

2026-09-30 13:01：五域仍未通过。原生本体结构/来源诊断已通过、评审/语义另验；revision1009 确认 8 份文件，其中 5 个 API、原 ID 流程及本体。列表/详情缺少字段说明，A/B/U 对评测列表均 business403。运行权限仅挂起相应依赖，保留 R01～R12 checks 全空与所有预分配成果。详见[独立版本及权限证据](../../2026-09-30-vertical-native-api-evidence.md)。
