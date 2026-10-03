# 新 Codex 会话启动提示

将下方正文复制到位于 `D:\projects\centit\locode-platform` 的新 Codex 会话。本文件是启动模板，本次编制没有执行验收。

---

请实际组织并执行 `document/shenbi/process/check-1003` 中的 ShenBi Agent 后续验收计划，先阅读 README.md、acceptance-plan.md、requirements-and-cases.md、shenbi-prompts.md 和 run-manifest.template.json，以及仓库适用的 AGENTS.md。

当前在家，默认使用已经启动的本机环境，不要求先连公司 VPN。主要目标是关闭 ShenBi 通用能力的必要验收缺口；以真正的 ShenBi Agent 生成/修正五域成果，由你独立检查，不能由 Codex 手写业务实现冒充 ShenBi 生成成功。固定 GLM-5.3、Anthropic 协议、ShenBi Max、中等思考、原生思考开启、ShenBi 子代理关闭。Codex 可并行做只读审计，不能并行操作同一 ShenBi 会话或竞争写同一成果。

允许准备计划中明确限定的独立本机验收应用、模块、持久化业务 schema 和数据服务，使用已有测试账号，并仅为这些新资源配置必要的开发者/申请人/审批人权限。不要创建账号、扩大租户或已有项目权限；UserU 保持无权。确实超出这一范围或缺少必要权限时，准备具体差异再请求我处理，同时继续独立可执行项。

2026-10-03 已观察：本机后台为 local-mysql，平台库为 127.0.0.1:3306/locotest；IDE 5173；Agent API 3100 已启动，默认 zhipu/glm-5.3/anthropic，最小真实调用已通过。账号密码与 document/model-design/process/test-ontplogy-case.md 相同，但本机租户为 Tydmpovh，原公司 TestOnt01 不存在。你须重新核对当前事实，不能把这些观察当新运行已通过。GLM 密钥在 Git 忽略的 locode-www/vendor/claude-lib/.env.local，不复制到提示、计划、报告或 Git。8890 门户若未启动，仅启动必要服务。

先只读预检和登记新运行清单，再准备独立资源。现有 TestDB/B/C、testapp 及版本发布/元数据测试数据有其他任务使用，保持不变；不向已有业务 schema 新建验收表。专用 schema 名称与资源 ID 以实际创建结果为准。现有服务就绪时复用，不无故重启。若拉取/同步/切分支或修改运行代码需要重启，执行 AGENTS.md 要求的 core/reactor install、后台强制 package、前端 frozen install，以及登录、认证代理和受影响模块检查；skipTests 构建不能计测试通过。

完整需求为 R01～R12；初始主成果分母 15（本体1、表1、API7、流程1、页面4、映射1），辅助计划和证据不算替代成果。按计划解决“合法草稿修改/终态修改与重开拒绝”的可测试合同；优先在本机保存API中明确区分创建和草稿修改，若新增修改API则审计增为16，绝不能删除 terminal-create-update 用例。所有本机证据从未验证开始，不搬公司19/20或2/7为通过。

每批只给 ShenBi 1～3 个主目标，辅助更新原计划与证据后以 TodoWrite.checkpoint 停止。检查点前不宣布全任务完成，不自行进入下一批。你可以在独立回读、验收及记录完成后发下一批；出现同类失败且一次定向修复仍失败时，停止该依赖批次并定位根因，不无限原样续跑。每次保存前使用当前工具schema/工作区CAS/冻结generation合同，未知保存只按原 operation/身份回读，不换ID、不刷新generation后重放。不要直接运行旧公司脚本或复制旧operation payload到本机。

执行到本机必要验收通过或有具体无法解除的阻碍。每批更新本包的运行清单、用例证据索引和后续接续点，保留失败与干预历史。能独立完成的项继续推进；范围外业务决策和权限才由我处理。最终报告分开列本机通过、失败、未验证、能力不可用、公司原样本未收尾及成本结论边界。
