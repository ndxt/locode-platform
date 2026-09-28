# 文件正文重复返回修复

对应 P0-0/2、VERTICAL-CONTEXT-002。真实五域评测的计划读取同时在 `source` 和 `ref.raw.docContent` 返回同一完整正文，重复占用模型上下文。JSON 文档也同时包含解析后的 `content` 与原始 `docContent`。

公共 `mcp__locode_file__read` 现在仅去掉 `ref.raw.docContent`，完整正文仍由 `source` 或 `content` 提供，身份、文档类型、版本时间及其他元数据原样保留。内部 `LocodeArtifactService.readFile` 不改动，后台身份核对、版本证据、保存预检继续使用完整内部读取。每次调用仍真实回读；无缓存跳过、截断、旧返回开关或历史兼容分支。React 源码/模块与页面/API/流程结构保持原返回。

6 项新增回归修前 5 失败、修后全部通过；连同目录投影与文档保存回读共 30/30。MCP 全量首次 400 通过、1 失败、1 跳过，失败是先前模块创建工具新增后工具清单断言漏列该工具，已同步当前断言，复验 401 通过、1 既有跳过。此处更正旧批次的全量覆盖结论：不能用当时的通过记录掩盖这次发现的清单遗漏。vendor 根测试 897/897、包类型检查及 browser 检查通过；完整构建通过。

21:50 真实后台同版本计划两次独立读取：公共工具返回 24,946→12,742 字符，减少 48.92%，完整正文与剩余元数据一致，内部读取未被修改。证据：[file-read-projection.evidence.json](agent-evaluation/vertical-001/file-read-projection.evidence.json)，可复现脚本 [file-read-projection.mjs](agent-evaluation/vertical-001/file-read-projection.mjs)。这是当前单个响应的字符规模，不是总体 token、费用或质量收益；浏览器加载与继续执行另验。

## 现场边界

21:37 的接续仍属同一个 VERTICAL-001。三次已授权 Edit 修正 R03/R08/R09，并已同步 revision 938；其后两次 TodoWrite 仅登记范围/来源，没有请求验证，`sourceReady:false` 不等于解析失败。源码解析器允许额外顶层字段；模型猜测“顶层字段导致严格 schema 失败”没有依据。21:44:34 监控停止其待授权删除字段操作，未执行该第四次 Edit，并以检查点进行本通用修复。这是监控干预，不算用户暂停或网络失败。候选后续增强为区分未发起验证与验证失败的紧凑可执行反馈，不能靠重新登记或改写要求消除未验证状态。

本体/API/页面/流程尚未保存，12 项需求检查仍为空，完整五域未通过。复测须先检查账本源目标，再显式注册检查并验证源文档，继续原有 ID 和完整范围，不手工补齐业务成果。
