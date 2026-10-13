# B07 v7 材料读取与公网门禁判读（2026-10-13）

真实本地 public CLI 完成 Word/PDF 的全部公开分页读取、全文哈希核对和来源作用域反例；最后的官方标准 URL 抓取被公网地址门禁拒绝。本记录只收口这些已观察分支，**不将 B07/B15 或 Browser/stdio 整体配对改为通过**，也不证明标准条款全文、适用性或完整业务验收。

保留原[失败终端记录](f02-b07-stdio-research-readonly-result-v7-20261013.json)，SHA-256 `f767686025b6e1fc729d6c2c047ca1bcac5830347b40a6ca40eb1ebcb304113e`。其状态为 `incomplete_stopped_no_retry`，340 个断言中 339 个为真；唯一失败为 `fetch:officialSelectedURL.notToolError`，原始 MCP 返回 `isError=true` / `Research fetch requires a public network address.`。40 次协议调用、38 次工具调用，domainWriteTools、artifactProgressDBTestBusinessModelCalls、automaticRetries 均为 0；不据此推断全部 HTTP 零写或运行时无会话内存变更。

| 材料 | 完整公开分页 | UTF16 字符数 | 完整提取文本 SHA-256 |
|---|---:|---:|---|
| Word | 1/1 | 3269 | `54ca56d76f893c60829ed67a8462aee3641a1c227d725f7e8014cc3f42dc318b` |
| PDF | 26/26 | 102534 | `3696a5fd560faa26a8c46e28ce83d29540d771df1136602cc4e82060046a9770` |

两份 `materialSources` 的 `allAdvertisedContentRead=true`，拼接内容哈希与原 receipt 一致；这是 CRLF→LF 后 UTF8 编码的提取文本哈希，区别于原文件字节哈希。未知来源、错误哈希、跨应用来源等实际反例通过。官方查询实际返回 `status=empty`、`sources=[]`，保留真实空结果，不视为搜索命中或规范建议已证实。

原[JSONL](f02-b07-stdio-research-readonly-journal-v7-20261013.jsonl)共 471 个已确认事件、1,434,072 字节，SHA-256 `338a8791823fc2dcf5c2ecead71b08638630c1688822d6721e3a873f02799684`。已有[独立回放记录](b07-stdio-v7-journal-replay-audit-20261013.json)，SHA-256 `7e5a84186ba5118bf1dde3bec054d031c8878b51a3a4c35d820b0b981b98f61d`，为 **4/6**：确认前缀、全部字节已确认、回放等于 terminal 去掉 journalReceipt、零写入/模型/重试均为真；仅 `wholeLiveReadonlyStatePassed` 和 `allOriginalAssertionsTrue` 为假。完整日志持久化与回放成功没有改变原抓取失败。

本轮主代理现场 DNS 观察：`std.samr.gov.cn` 解析为 `198.18.0.47`，指定 DNS Server `1.1.1.1` 时结果相同；本子任务未另发 DNS、网络或平台请求。现有 [isPublicResearchAddress](../../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/researchSources.ts)明确排除 `198.18/19`，[validateNetworkUrl](../../../../../locode-www/vendor/claude-lib/packages/node/src/runtime/researchSources.ts)在抓取前拒绝任何非公网解析地址。因此该错误符合当前公网门禁，是公司 DNS/fake-IP 环境分支的可解释限制。`allowedHosts` 不跳过地址校验；当前 public CLI 没有可配置的 fake-IP 例外或已验证的可信代理连接策略，不删门禁、不伪造 resolver 结果。

此前 [Browser 独立判读](b07-browser-research-after-fix-independent-analysis-20261013.md)已核对同官方详情页完整 HTTP markdown 的 35529 UTF16 字符和正文哈希，但缺少原 9 页 read 回执，不能替代 stdio 成功抓取或完整分页配对。若后续必须验证 stdio 同 URL 正向抓取，只需由公司网络配置让该域名返回真实公网地址，保持原门禁，再补一次该 URL 的 fetch/完整 read；无需重跑 Word/PDF 或扩展业务矩阵。当前材料分发、分页/哈希、来源隔离和空搜索结果处理可按专项记录，原整体现场状态仍为未全部通过。
