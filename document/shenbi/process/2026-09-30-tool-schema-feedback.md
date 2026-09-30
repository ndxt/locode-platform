# 工具入参修复反馈（VERTICAL-API-003）

attempt-20于14:18:12以tool_input_invalid结束，Trace为
trace_4af151c9-85e1-4098-b021-3ecf1c988515。save_contract_metadata的两个
params.paramIn违反枚举，一次定向修复仍失败，工具未执行。未采集实际非法值，
不把生成原因、提供方转换或body误用认作已确认根因。

源码确认：Core和MCP的Ajv错误只返回“one of the allowed values”，缺少合法选择。
本批将两处反馈统一到Core浏览器安全的公共函数，移除MCP旧格式器；小枚举显示完整
合法值，大枚举/长值/复杂值只提示数量及查看schema，不回显被拒绝参数。
没有类型转换、兼容别名或扩大重试次数。非法调用仍写前拒绝，定向修复限一次。

API工具和现有Skills参考明确paramIn仅query/path/cookie/header，JSON请求体字段在
requestBody.schema.properties。保持extProps、optDesc、fakeData及动态文档的单一来源。
这是根据失败案例的小幅配方修订，不重写Skills库，不宣称真实生成质量已通过。

验证：

- 新增枚举提示/隐私/有界长度及实际QueryEngine修复用例。修前2项失败，修后18项定向通过；
  非法调用未执行，修复后的合法调用只执行一次。
- vendor全套925项通过（77文件），MCP 517项通过、1项既有跳过，含独立入参诊断与请求体边界。
- pnpm -r build、pnpm -r check、check:browser、test:exports通过，公共Core/browser出口可用。
- Skills注册10项及内容验证通过；未变更生成契约文件。
- 初次定向命令选错测试根目录、MCP筛选名无匹配，以及新用例错误选择未启用通用校验的
  内部handler，均已纠正。只记录实际执行的测试；不把无匹配exit0作为通过证据。
  统一错误文字后同步更新旧断言，不增加兼容文字。

2026-09-30用户已批准计划10.3新顺序。主分支空闲时同步origin/master的等价提交，
原评测未重复续跑。14:42起维护，core install及backend package成功（均跳过测试，
不计测试证据），pnpm install --frozen-lockfile成功。启动及真实模型回归待后续加载确认。
旧业务监控保持PAUSED；本批不写评测业务成果，不清队列或重放未知commit。

下一步扩展现有上下文测量到具体工具返回，再按真实占用精简结果。五域生成、最新版本
回读、R01～R12语义/运行、恢复组合及同条件成本/质量均仍未完成。
