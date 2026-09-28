# Pi 资源重读与旧开关清理

关联：[能力与效率实施计划](2026-09-28-agent-capability-efficiency-review.md) CONTEXT-3B / P0-5。

## 改动

删除Pi资源读取的run内Set短路。ReadSkillResource每次真实访问provider，首次失败后可以重试，同URI内容A→B→A逐次可见。distinct-resource预算、重复次数、轮数及停滞保护继续生效，不通过旧缓存标记伪装成功。

Max和Pi均已不用的dedupeResourceReads开关从协议、引擎与测试删除。resourceCacheHits无真实生产方，同步删除协议、协调器、存储类型/映射、桥接与UI类型和测试中的旧指标；不增加兼容字段、别名或旧记录转换。

Pi默认不提供外部MCP，不为潜在的自定义路径添加公开helper或无默认用途的投影入口。本批不改transcript、工具预算或Skill加载：重复Skill/ReadSkillResource正文的模型占用仍待后续治理。需要先统一调用身份（含args/版本）和当前模型可见完整性，再做去重；不能把被裁剪内容或临时continuation当作当前完整前文。

## 验证进度

- 先修改writer回归，确认旧实现provider仅调用1次、期望5次失败；修复后聚焦3/3通过。
- 新增失败后成功、A→B→A场景，核对模型请求和子会话持久文本。distinct limit=1拒绝新URI，但仍允许同URI真实重读，原第6轮停滞保护保留。
- Pi全包首次81项：80通过、1失败。失败是既有ToolSearch规模测试分母不一致：初始14个实际工具10,967字符却与仅20个领域工具14,761字符的60%比较；没有领域schema泄漏。独立同场景、严格全可见实际请求为34工具25,727字符，该问题另批修计量，不能降低阈值掩盖。
- core构建、Pi类型检查、桥接类型检查通过；桥接检查包含相关core/node/agent-runtime/Pi/MCP/web/web-ui构建。协调器26/26、桥接12/12、双引擎存储6/6通过，diff检查通过。最终广域检查由后续计量基线批次统一记录。

本批修正重读正确性并删除无效机制，不声称Pi token已下降；未启动真实模型或业务写入。
