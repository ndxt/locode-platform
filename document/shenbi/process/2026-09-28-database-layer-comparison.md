# DB-VERIFY-5：数据库跨层差异和表级行为门禁

## 交付

现有 `mcp__locode_db__read_context` 增加 `compareLayers=true`，要求明确的 resourceId、metadata tableId、draftTableId。三层独立原生回读后只返回内容 SHA-256、完整字段数量、比较覆盖数和最多 100 条差异/未决项；不会重复发送三份完整结构。任一层失败保留其他层的实际证据，不写入、不重试、不使用旧接口替代。

字段联合清单防止“数量相同、字段却不同”漏检；按 JDBC 标识符规则解析列身份，歧义保留未决。默认值保留原始缺省/null/空串/表达式状态；物理 DEFAULT 的比较依据当前 DDL 实现，不能把 false、0 或未知状态伪装成缺省值。字典、校验规则、ORM 行为及表级 checkVersionField/deleteTagField 等进入内容摘要，草稿与元数据的完成门禁要求完整 `/tableProperties` 等值检查。

诊断始终 `completionEvidence:false`。metadata relations 不是物理外键；整数/日期精度的驱动映射、CHECK/触发器、运行行为和跨层原子性均保留明确限制。结构适配器当前支持范围已交付，业务插入/更新、实际约束效果继续纳入后续五域闭环，不将静态结构一致当业务完成。

## 验证

- MCP 363 通过、1 既有跳过；新增跨层 9 项覆盖身份歧义、相同数量字段替换、默认值、字典/版本摘要、单层失败、截断完整计数和取消。
- Skills 29/29、vendor 845/845、全部 package check、browser check 和工作区 build 通过。最后仅调整工具说明，MCP 定向重新构建通过。
- 19:02:41—19:03:14 独立 Max/GLM-5.3 会话单次 compareLayers 调用成功。Trace `trace_ef35f1bb-aa4e-41e0-b23b-2b67e9e0758c`；资源/目标沿用已实际读出的 TestOnt01:H2 / O0zeZz8BS32YaNwmy5Lomw，未操作原业务任务或写入数据。
- 模型摘要报告三层各 10 列、draft:metadata 比较 83 值、metadata:physical 比较 60 值、差异及未决各 0。原始 Trace 仅有元数据，工具 UI 截断，因此完整摘要值仍标记为模型报告，不能冒充独立语义审计。当前源码返回 `aligned-within-coverage`，模型写成 `aligned-with-coverage`，保留为摘要准确性反例。
- 3 个 `model.turn.completed`：input=4,750，output=765，cache_read=72,960，cache_creation=null。历史上下文不同，无同条件 token 节省结论。

## 新反例和后续

`DB-VERIFY-LIVE-001-C`：模型在第一轮输出与任务无关的“Z.ai Built-in Tool: analyze_image”及 placeholder/400 文本，并自称误操作。运行时只记录 ToolSearch 和 read_context 两次成功工具；没有该图片调用的执行事件，真实供应商服务端执行与归因保持未知。不能仅凭文本计为额外工具调用或网络故障。来源为上述 Trace 对应 UI 第一条模型回答；恢复后未再发生，后续 COST-QUALITY-EVAL 应检查无关工具文本、摘要事实及真实 usage。

`DB-VERIFY-LIVE-001-D`：模型对工具状态名称的转述不准确。完成判断必须读取确定性工具证据，不能依赖模型总结。跨域证据批次将使用已验证的目标身份和版本摘要，并保留需求与成果两种分母。

现有登录态直接访问 TestOnt01 有效；本批未重启后端、修改平台权限或VPN。调试 Trace 下载尝试超时是监控证据获取缺口，不计 Agent 失败。
